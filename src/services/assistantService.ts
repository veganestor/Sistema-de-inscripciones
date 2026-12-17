import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { recordAuditLog } from './schoolService';
import {
  ASSISTANT_FIELD_LIMITS,
  DEFAULT_ASSISTANT_NAME,
  type AssistantChatRequest,
  type AssistantChatResponse,
  type ExperienceLevel,
  type HelpContentItem,
  type HelpContentScope,
  type HelpContentType,
  type HelpModuleId,
  type PlatformAssistantConfig,
  type TutorialCommonError,
  type TutorialProgressRecord,
  type TutorialProgressStatus,
  type TutorialStepItem,
} from '../types/assistant';
import type { AppUser, EducationLevel, UserRole } from '../types/school';

const ASSISTANT_CONFIG_DOC_ID = 'assistant_settings';

function clampText(val: string | undefined | null, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function makeHelpDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function buildDefaultAssistantConfig(): PlatformAssistantConfig {
  return {
    id: ASSISTANT_CONFIG_DOC_ID,
    assistantName: DEFAULT_ASSISTANT_NAME,
    welcomeMessage:
      '¡Hola! Estoy aquí para acompañarte en el uso de la plataforma de gestión escolar. Consultame sobre cualquier módulo o iniciá un recorrido interactivo.',
    defaultExperienceLevel: 'intermedio',
    showFloatingButton: true,
    enableContextualHelp: true,
    updatedByUid: 'system',
    updatedByName: 'Configuración inicial',
  };
}

// ============================================================================
// SERVER-SIDE GEMINI ASSISTANT API CLIENT
// ============================================================================

export async function sendAssistantChatMessage(
  payload: AssistantChatRequest
): Promise<AssistantChatResponse> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Debés iniciar sesión para consultar al Asistente Virtual.');
  }

  const idToken = await currentUser.getIdToken();
  const response = await fetch('/api/assistant/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<AssistantChatResponse> & {
    error?: string;
  };

  if (!response.ok) {
    throw new Error(
      data.error || 'No se pudo obtener respuesta del Asistente Virtual. Intentá nuevamente.'
    );
  }

  return {
    reply: data.reply || '',
    suggestedQuestions: Array.isArray(data.suggestedQuestions) ? data.suggestedQuestions : [],
    relatedTutorials: Array.isArray(data.relatedTutorials) ? data.relatedTutorials : [],
    matchedSources: Array.isArray(data.matchedSources) ? data.matchedSources : [],
    actionCapabilityMode: 'informational_only',
  };
}

// ============================================================================
// PLATFORM ASSISTANT SETTINGS (General Admin configurable)
// ============================================================================

export async function loadPlatformAssistantConfig(): Promise<PlatformAssistantConfig> {
  const path = `platformConfig/${ASSISTANT_CONFIG_DOC_ID}`;
  try {
    const snap = await getDoc(doc(db, 'platformConfig', ASSISTANT_CONFIG_DOC_ID));
    if (!snap.exists()) {
      return buildDefaultAssistantConfig();
    }
    const raw = snap.data() as Partial<PlatformAssistantConfig>;
    return {
      ...buildDefaultAssistantConfig(),
      ...raw,
      id: snap.id,
      assistantName: raw.assistantName?.trim() || DEFAULT_ASSISTANT_NAME,
    };
  } catch (error) {
    // Fallback cleanly if permission/first-run before rules propagate
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      return buildDefaultAssistantConfig();
    }
    handleFirestoreError(error, OperationType.GET, path);
    return buildDefaultAssistantConfig();
  }
}

export async function savePlatformAssistantConfig(params: {
  assistantName: string;
  welcomeMessage: string;
  defaultExperienceLevel: ExperienceLevel;
  showFloatingButton: boolean;
  enableContextualHelp: boolean;
  actor: AppUser;
  institutionIdForAudit: string;
}): Promise<PlatformAssistantConfig> {
  const path = `platformConfig/${ASSISTANT_CONFIG_DOC_ID}`;
  const cleanName =
    clampText(params.assistantName, ASSISTANT_FIELD_LIMITS.assistantName) || DEFAULT_ASSISTANT_NAME;
  const cleanWelcome = clampText(params.welcomeMessage, ASSISTANT_FIELD_LIMITS.welcomeMessage);

  const payload = {
    assistantName: cleanName,
    welcomeMessage: cleanWelcome,
    defaultExperienceLevel: params.defaultExperienceLevel,
    showFloatingButton: Boolean(params.showFloatingButton),
    enableContextualHelp: Boolean(params.enableContextualHelp),
    updatedByUid: params.actor.uid,
    updatedByName: clampText(params.actor.fullName, 100) || 'Administrador General',
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'platformConfig', ASSISTANT_CONFIG_DOC_ID), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  await recordAuditLog({
    institutionId: params.institutionIdForAudit,
    actionType: 'GESTION_CONTENIDOS',
    entityType: 'asistente_virtual',
    entityId: ASSISTANT_CONFIG_DOC_ID,
    entityLabel: cleanName,
    summary: `Actualización de configuración general del Asistente Virtual (nombre: «${cleanName}»).`,
    actor: params.actor,
  });

  return loadPlatformAssistantConfig();
}

// ============================================================================
// KNOWLEDGE BASE & HELP CONTENT CRUD (General + Institutional Scoped)
// ============================================================================

export async function loadHelpContentItems(
  institutionId: string,
  isGeneralAdmin: boolean
): Promise<HelpContentItem[]> {
  const itemsById = new Map<string, HelpContentItem>();

  try {
    if (isGeneralAdmin) {
      const snap = await getDocs(query(collection(db, 'helpContent'), limit(200)));
      for (const d of snap.docs) {
        itemsById.set(d.id, { id: d.id, ...(d.data() as Omit<HelpContentItem, 'id'>) });
      }
    } else {
      const [generalSnap, instSnap] = await Promise.all([
        getDocs(
          query(collection(db, 'helpContent'), where('scope', '==', 'general'), limit(100))
        ),
        getDocs(
          query(
            collection(db, 'helpContent'),
            where('scope', '==', 'institucional'),
            where('institutionId', '==', institutionId),
            limit(100)
          )
        ),
      ]);
      for (const d of [...generalSnap.docs, ...instSnap.docs]) {
        itemsById.set(d.id, { id: d.id, ...(d.data() as Omit<HelpContentItem, 'id'>) });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'helpContent');
  }

  return Array.from(itemsById.values()).sort((a, b) => a.title.localeCompare(b.title, 'es'));
}

export interface HelpContentFormInput {
  scope: HelpContentScope;
  institutionId: string;
  contentType: HelpContentType;
  module: HelpModuleId;
  educationLevels: EducationLevel[];
  targetRoles: UserRole[];
  title: string;
  summary: string;
  body: string;
  objective: string;
  prerequisites: string;
  steps: TutorialStepItem[];
  expectedResult: string;
  commonErrors: TutorialCommonError[];
  keywords: string[];
  active: boolean;
  tourId?: string;
}

function sanitizeHelpContentPayload(input: HelpContentFormInput, actor: AppUser) {
  const scope: HelpContentScope =
    actor.role === 'ADMINISTRADOR_GENERAL' && input.scope === 'general'
      ? 'general'
      : 'institucional';
  const institutionId = scope === 'general' ? 'GLOBAL' : input.institutionId;

  const cleanSteps = (input.steps || [])
    .map((s) => ({
      title: clampText(s.title, ASSISTANT_FIELD_LIMITS.stepTitle),
      detail: clampText(s.detail, ASSISTANT_FIELD_LIMITS.stepDetail),
    }))
    .filter((s) => s.title.length > 0 || s.detail.length > 0)
    .slice(0, 20);

  const cleanErrors = (input.commonErrors || [])
    .map((e) => ({
      problem: clampText(e.problem, ASSISTANT_FIELD_LIMITS.errorProblem),
      solution: clampText(e.solution, ASSISTANT_FIELD_LIMITS.errorSolution),
    }))
    .filter((e) => e.problem.length > 0 && e.solution.length > 0)
    .slice(0, 15);

  const cleanKeywords = (input.keywords || [])
    .map((k) => clampText(k, ASSISTANT_FIELD_LIMITS.keyword))
    .filter((k) => k.length > 0)
    .slice(0, 20);

  const base: Record<string, unknown> = {
    scope,
    institutionId,
    contentType: input.contentType,
    module: input.module,
    educationLevels: (input.educationLevels || []).slice(0, 10),
    targetRoles: (input.targetRoles || []).slice(0, 6),
    title: clampText(input.title, ASSISTANT_FIELD_LIMITS.title) || 'Artículo de ayuda',
    summary: clampText(input.summary, ASSISTANT_FIELD_LIMITS.summary),
    body: clampText(input.body, ASSISTANT_FIELD_LIMITS.body),
    objective: clampText(input.objective, ASSISTANT_FIELD_LIMITS.objective),
    prerequisites: clampText(input.prerequisites, ASSISTANT_FIELD_LIMITS.prerequisites),
    steps: cleanSteps,
    expectedResult: clampText(input.expectedResult, ASSISTANT_FIELD_LIMITS.expectedResult),
    commonErrors: cleanErrors,
    keywords: cleanKeywords,
    active: Boolean(input.active),
    updatedByUid: actor.uid,
    updatedByName: clampText(actor.fullName, 100) || 'Administración',
  };

  if (input.tourId && input.tourId.trim()) {
    base.tourId = clampText(input.tourId, 60);
  }

  return { base, scope, institutionId };
}

export async function createHelpContentItem(params: {
  input: HelpContentFormInput;
  actor: AppUser;
  activeInstitutionId: string;
}): Promise<string> {
  const docId = makeHelpDocId('kb');
  const { base, scope } = sanitizeHelpContentPayload(params.input, params.actor);

  try {
    await setDoc(doc(db, 'helpContent', docId), {
      ...base,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `helpContent/${docId}`);
  }

  await recordAuditLog({
    institutionId: params.activeInstitutionId,
    actionType: 'GESTION_CONTENIDOS',
    entityType: 'base_conocimientos',
    entityId: docId,
    entityLabel: String(base.title),
    summary: `Creación de contenido (${base.contentType}, alcance ${scope}) para el Centro de ayuda y Asistente.`,
    actor: params.actor,
  });

  return docId;
}

export async function updateHelpContentItem(params: {
  id: string;
  input: HelpContentFormInput;
  actor: AppUser;
  activeInstitutionId: string;
}): Promise<void> {
  const { base, scope } = sanitizeHelpContentPayload(params.input, params.actor);

  try {
    await updateDoc(doc(db, 'helpContent', params.id), {
      ...base,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `helpContent/${params.id}`);
  }

  await recordAuditLog({
    institutionId: params.activeInstitutionId,
    actionType: 'GESTION_CONTENIDOS',
    entityType: 'base_conocimientos',
    entityId: params.id,
    entityLabel: String(base.title),
    summary: `Actualización de contenido (${base.contentType}, alcance ${scope}, estado: ${base.active ? 'activo' : 'inactivo'}).`,
    actor: params.actor,
  });
}

export async function deleteHelpContentItem(params: {
  item: HelpContentItem;
  actor: AppUser;
  activeInstitutionId: string;
}): Promise<void> {
  try {
    await deleteDoc(doc(db, 'helpContent', params.item.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `helpContent/${params.item.id}`);
  }

  await recordAuditLog({
    institutionId: params.activeInstitutionId,
    actionType: 'GESTION_CONTENIDOS',
    entityType: 'base_conocimientos',
    entityId: params.item.id,
    entityLabel: params.item.title,
    summary: `Eliminación de contenido personalizado (${params.item.contentType}).`,
    actor: params.actor,
  });
}

// ============================================================================
// TUTORIAL & INTERACTIVE TOUR PROGRESS (Per User)
// ============================================================================

export function buildTutorialProgressDocId(uid: string, tutorialId: string): string {
  return `${uid}_${tutorialId}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

export async function loadUserTutorialProgress(uid: string): Promise<TutorialProgressRecord[]> {
  try {
    const q = query(collection(db, 'tutorialProgress'), where('uid', '==', uid), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<TutorialProgressRecord, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'tutorialProgress');
    return [];
  }
}

export async function saveTutorialProgress(params: {
  uid: string;
  institutionId: string;
  tutorialId: string;
  status: TutorialProgressStatus;
  completedSteps: number;
  totalSteps: number;
}): Promise<void> {
  const docId = buildTutorialProgressDocId(params.uid, params.tutorialId);
  const path = `tutorialProgress/${docId}`;

  const payload: Record<string, unknown> = {
    uid: params.uid,
    institutionId: params.institutionId,
    tutorialId: params.tutorialId,
    status: params.status,
    completedSteps: Math.max(0, Math.min(100, Math.round(params.completedSteps))),
    totalSteps: Math.max(0, Math.min(100, Math.round(params.totalSteps))),
    completedAt: params.status === 'completed' ? serverTimestamp() : null,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'tutorialProgress', docId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

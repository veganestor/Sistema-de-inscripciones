import type { User as FirebaseUser } from 'firebase/auth';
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
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  buildDefaultTemplateConfig,
  buildOfferingsTemplateForLevel,
  createDefaultShiftsConfig,
  formatShiftLabel,
  getActiveInstitutionShifts,
  getDefaultPermissionsForRole,
  INITIAL_BOOTSTRAP_YEAR,
  type OfferingTemplateItem,
} from '../lib/tucumanTemplates';
import {
  createEmptyExtendedInfo,
  FIELD_LIMITS,
  REGEX_PATTERNS,
  type AcademicYear,
  type AccountStatus,
  type AppUser,
  type AuditActionType,
  type AuditLogEntry,
  type CourseOffering,
  type EducationLevel,
  type Enrollment,
  type EnrollmentFormInput,
  type Institution,
  type InstitutionShiftOption,
  type InstitutionTemplateConfig,
  type ModificationType,
  type ParentInfo,
  type SchoolShift,
  type Student,
  type StudentExtendedInfo,
  type StudentFormInput,
  type UserInvite,
  type UserPermissions,
  type UserRole,
  type YearStatus,
  type YesNoUnknown,
} from '../types/school';

export const BOOTSTRAP_ADMIN_EMAIL = 'escuelasecundarialosbulacio@gmail.com';
export const LEGACY_LOS_BULACIO_INSTITUTION_ID = 'inst_los_bulacio';

function clampString(val: string | undefined | null, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function clampInt(val: number, min: number, max: number, fallback: number): number {
  const rounded = Math.round(Number(val));
  if (!Number.isFinite(rounded)) return fallback;
  return Math.min(Math.max(rounded, min), max);
}

function clampYesNo(val: string | undefined | null): YesNoUnknown {
  if (val === 'si' || val === 'no') return val;
  return '';
}

function sanitizeDni(raw: string): string {
  const cleaned = raw.replace(/[^0-9A-Za-z.-]/g, '').slice(0, FIELD_LIMITS.dni);
  return cleaned.length >= 5 ? cleaned : '00000';
}

function sanitizeLogoDataUrl(raw: string | undefined | null): string {
  const val = (raw ?? '').trim();
  if (!val) return '';
  if (val.length > FIELD_LIMITS.logoDataUrl) return '';
  if (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(val)) return '';
  return val;
}

function sanitizePermissions(p?: Partial<UserPermissions>, fallbackRole: UserRole = 'CONSULTA'): UserPermissions {
  const base = getDefaultPermissionsForRole(fallbackRole);
  return {
    canManageInstitutions: Boolean(p?.canManageInstitutions ?? base.canManageInstitutions),
    canManageUsers: Boolean(p?.canManageUsers ?? base.canManageUsers),
    canConfigureAcademic: Boolean(p?.canConfigureAcademic ?? base.canConfigureAcademic),
    canCreateEnrollments: Boolean(p?.canCreateEnrollments ?? base.canCreateEnrollments),
    canEditEnrollments: Boolean(p?.canEditEnrollments ?? base.canEditEnrollments),
    canDeleteEnrollments: Boolean(p?.canDeleteEnrollments ?? base.canDeleteEnrollments),
    canGeneratePdf: Boolean(p?.canGeneratePdf ?? base.canGeneratePdf),
    canExportExcel: Boolean(p?.canExportExcel ?? base.canExportExcel),
    canViewAudit: Boolean(p?.canViewAudit ?? base.canViewAudit),
  };
}

function sanitizeTemplateConfig(
  tc: Partial<InstitutionTemplateConfig> | undefined,
  level: EducationLevel
): InstitutionTemplateConfig {
  const fallback = buildDefaultTemplateConfig(level, tc?.templateKey);
  const requiredDocs = Array.isArray(tc?.requiredDocs)
    ? tc.requiredDocs
        .map((d) => clampString(String(d), 80))
        .filter((d) => d.length > 0)
        .slice(0, 12)
    : fallback.requiredDocs;

  const customFields = Array.isArray(tc?.customFields)
    ? tc.customFields
        .map((f, idx) => ({
          key: clampString(f?.key || `campo_${idx + 1}`, 40).replace(/[^a-zA-Z0-9_-]/g, '_') || `campo_${idx + 1}`,
          label: clampString(f?.label, FIELD_LIMITS.customFieldLabel),
          type: (f?.type === 'yesno' ? 'yesno' : 'text') as 'text' | 'yesno',
        }))
        .filter((f) => f.label.length > 0)
        .slice(0, 10)
    : fallback.customFields;

  return {
    templateKey: tc?.templateKey ?? fallback.templateKey,
    formTitle: clampString(tc?.formTitle, 140) || fallback.formTitle,
    headerSubtitle: clampString(tc?.headerSubtitle, 180),
    showParentBlocks: typeof tc?.showParentBlocks === 'boolean' ? tc.showParentBlocks : fallback.showParentBlocks,
    showTransportBlock: typeof tc?.showTransportBlock === 'boolean' ? tc.showTransportBlock : fallback.showTransportBlock,
    showRepeaterField: typeof tc?.showRepeaterField === 'boolean' ? tc.showRepeaterField : fallback.showRepeaterField,
    requiredDocs,
    customFields,
  };
}

function sanitizeShiftsConfig(raw?: InstitutionShiftOption[]): InstitutionShiftOption[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return createDefaultShiftsConfig();
  }
  const seenNames = new Set<string>();
  const cleaned: InstitutionShiftOption[] = [];

  for (let i = 0; i < raw.length && cleaned.length < 12; i++) {
    const item = raw[i];
    const name = clampString(item?.name, FIELD_LIMITS.shift);
    if (!name) continue;
    const lower = name.toLowerCase();
    if (seenNames.has(lower)) continue;
    seenNames.add(lower);

    const rawId = (item?.id || name)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_')
      .slice(0, 40);

    cleaned.push({
      id: rawId || `turno_${i + 1}`,
      name,
      active: Boolean(item?.active),
    });
  }

  if (cleaned.length === 0) {
    return createDefaultShiftsConfig();
  }

  if (!cleaned.some((s) => s.active)) {
    cleaned[0] = { ...cleaned[0], active: true };
  }

  return cleaned;
}

function sanitizeParentInfo(p?: Partial<ParentInfo>): ParentInfo {
  return {
    fullName: clampString(p?.fullName, FIELD_LIMITS.guardianName),
    dni: clampString(p?.dni, FIELD_LIMITS.dni),
    birthDate: clampString(p?.birthDate, FIELD_LIMITS.date),
    phone: clampString(p?.phone, FIELD_LIMITS.phone),
    address: clampString(p?.address, FIELD_LIMITS.address),
    education: clampString(p?.education, FIELD_LIMITS.education),
    occupation: clampString(p?.occupation, FIELD_LIMITS.occupation),
    employmentStatus: clampString(p?.employmentStatus, FIELD_LIMITS.employmentStatus),
    socialPlan: clampYesNo(p?.socialPlan),
    socialPlanDetail: clampString(p?.socialPlanDetail, FIELD_LIMITS.socialPlanDetail),
    auh: clampYesNo(p?.auh),
  };
}

function sanitizeExtendedInfo(ext?: Partial<StudentExtendedInfo>): StudentExtendedInfo {
  const cleanCustom: Record<string, string> = {};
  if (ext?.customValues && typeof ext.customValues === 'object') {
    const entries = Object.entries(ext.customValues).slice(0, 15);
    for (const [k, v] of entries) {
      const cleanKey = k.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
      if (cleanKey) {
        cleanCustom[cleanKey] = clampString(String(v ?? ''), FIELD_LIMITS.customFieldValue);
      }
    }
  }
  return {
    birthPlace: clampString(ext?.birthPlace, FIELD_LIMITS.birthPlace),
    hasHealthInsurance: clampYesNo(ext?.hasHealthInsurance),
    distanceToSchool: clampString(ext?.distanceToSchool, FIELD_LIMITS.distanceToSchool),
    transportMode: clampString(ext?.transportMode, FIELD_LIMITS.transportMode),
    hasSiblingsInSchool: clampYesNo(ext?.hasSiblingsInSchool),
    siblingsDetail: clampString(ext?.siblingsDetail, FIELD_LIMITS.siblingsDetail),
    guardianEmail: clampString(ext?.guardianEmail, FIELD_LIMITS.email),
    mother: sanitizeParentInfo(ext?.mother),
    father: sanitizeParentInfo(ext?.father),
    customValues: cleanCustom,
  };
}

export function makeDocId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${randomPart}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, FIELD_LIMITS.id);
}

export function buildInviteDocId(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, FIELD_LIMITS.id);
}

export function buildAcademicYearDocId(institutionId: string, year: number): string {
  return `${institutionId}_${year}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, FIELD_LIMITS.id);
}

export function buildEnrollmentDocId(studentId: string, year: number): string {
  return `${studentId}_${year}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, FIELD_LIMITS.id);
}

export function formatPermanentCode(num: number): string {
  return `ALU-${String(Math.max(1, num)).padStart(4, '0')}`;
}

export function formatEnrollmentNumber(year: number, seq: number): string {
  return `INS-${year}-${String(Math.max(1, seq)).padStart(4, '0')}`;
}

function deriveShortName(officialName: string): string {
  const words = officialName
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 2 && !['del', 'los', 'las', 'por', 'para', 'con'].includes(w.toLowerCase()));
  if (words.length >= 2) {
    return words
      .slice(0, 4)
      .map((w) => w[0].toUpperCase())
      .join('');
  }
  return officialName.trim().slice(0, 10).toUpperCase() || 'INST';
}

// ============================================================================
// AUDIT TRAIL HELPER (Strict Append-Only)
// ============================================================================

export async function recordAuditLog(params: {
  institutionId: string;
  actionType: AuditActionType;
  entityType: string;
  entityId: string;
  entityLabel: string;
  summary: string;
  actor: AppUser;
}): Promise<void> {
  const logId = makeDocId('log');
  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      institutionId: params.institutionId,
      actionType: params.actionType,
      entityType: clampString(params.entityType, 40) || 'sistema',
      entityId: clampString(params.entityId, 128) || 'general',
      entityLabel: clampString(params.entityLabel, FIELD_LIMITS.auditLabel),
      summary: clampString(params.summary, FIELD_LIMITS.auditSummary),
      actorUid: params.actor.uid,
      actorName: clampString(params.actor.fullName, FIELD_LIMITS.name) || params.actor.email,
      actorEmail: clampString(params.actor.email.toLowerCase(), FIELD_LIMITS.email),
      actorRole: params.actor.role,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('No se pudo registrar evento de auditoría:', error);
  }
}

// ============================================================================
// SESSION RESOLUTION, INVITE CLAIMING & SEAMLESS LEGACY MIGRATION
// ============================================================================

export type SessionResolution =
  | { status: 'authorized'; user: AppUser }
  | { status: 'inactive'; user: AppUser }
  | { status: 'unauthorized'; email: string };

export async function resolveAuthenticatedSession(firebaseUser: FirebaseUser): Promise<SessionResolution> {
  const uid = firebaseUser.uid;
  const email = (firebaseUser.email || '').trim().toLowerCase();
  const displayName = clampString(firebaseUser.displayName, FIELD_LIMITS.name) || email.split('@')[0] || 'Usuario';
  const defaultUsername = email.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 40) || 'usuario';

  // 1. Check existing /users/{uid}
  try {
    const userSnap = await getDoc(doc(db, 'users', uid));
    if (userSnap.exists()) {
      const raw = userSnap.data() as Partial<Omit<AppUser, 'id'>>;
      const isBootstrapAdmin = email === BOOTSTRAP_ADMIN_EMAIL;
      const resolvedRole: UserRole = isBootstrapAdmin
        ? 'ADMINISTRADOR_GENERAL'
        : raw.role || 'CONSULTA';
      const resolvedStatus: AccountStatus = isBootstrapAdmin
        ? 'active'
        : raw.status || 'inactive';
      const resolvedPermissions = sanitizePermissions(raw.permissions, resolvedRole);

      const appUser: AppUser = {
        id: userSnap.id,
        uid: raw.uid || userSnap.id,
        fullName: clampString(raw.fullName, FIELD_LIMITS.name) || displayName,
        username: clampString(raw.username, FIELD_LIMITS.username) || defaultUsername,
        email: clampString(raw.email, FIELD_LIMITS.email).toLowerCase() || email,
        jobTitle: clampString(raw.jobTitle, FIELD_LIMITS.jobTitle) || (isBootstrapAdmin ? 'Administrador General del Sistema' : ''),
        institutionId: raw.institutionId || LEGACY_LOS_BULACIO_INSTITUTION_ID,
        role: resolvedRole,
        status: resolvedStatus,
        permissions: resolvedPermissions,
        createdAt: raw.createdAt ?? null,
        updatedAt: raw.updatedAt ?? null,
      };

      // Self-heal bootstrap General Admin profile if stale fields exist in Firestore
      if (
        isBootstrapAdmin &&
        (raw.role !== 'ADMINISTRADOR_GENERAL' ||
          raw.status !== 'active' ||
          raw.uid !== uid ||
          !raw.permissions?.canCreateEnrollments)
      ) {
        try {
          await updateDoc(doc(db, 'users', uid), {
            fullName: appUser.fullName,
            username: appUser.username,
            jobTitle: appUser.jobTitle,
            institutionId: appUser.institutionId,
            role: 'ADMINISTRADOR_GENERAL' as UserRole,
            status: 'active' as AccountStatus,
            permissions: getDefaultPermissionsForRole('ADMINISTRADOR_GENERAL'),
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Non-blocking: isBootstrapGeneralAdmin() in Firestore rules still grants full authority
        }
      }

      if (appUser.status !== 'active') {
        return { status: 'inactive', user: appUser };
      }
      return { status: 'authorized', user: appUser };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  // 2. Check pending invitation in /userInvites/{inviteId}
  if (email) {
    const inviteId = buildInviteDocId(email);
    try {
      const inviteSnap = await getDoc(doc(db, 'userInvites', inviteId));
      if (inviteSnap.exists()) {
        const invite = inviteSnap.data() as Omit<UserInvite, 'id'>;
        if (invite.status !== 'active') {
          return { status: 'unauthorized', email };
        }
        const newUserPayload = {
          uid,
          fullName: clampString(invite.fullName, FIELD_LIMITS.name) || displayName,
          username: clampString(invite.username, FIELD_LIMITS.username) || defaultUsername,
          email,
          jobTitle: clampString(invite.jobTitle, FIELD_LIMITS.jobTitle),
          institutionId: invite.institutionId,
          role: invite.role,
          status: 'active' as AccountStatus,
          permissions: sanitizePermissions(invite.permissions, invite.role),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(doc(db, 'users', uid), newUserPayload);
        try {
          await updateDoc(doc(db, 'userInvites', inviteId), {
            claimedByUid: uid,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Non-blocking if already claimed
        }
        const createdSnap = await getDoc(doc(db, 'users', uid));
        const appUser: AppUser = { id: createdSnap.id, ...(createdSnap.data() as Omit<AppUser, 'id'>) };
        return { status: 'authorized', user: appUser };
      }
    } catch {
      // No invite or permission denied -> fall through to bootstrap admin check
    }
  }

  // 3. Bootstrap General Administrator (first installation / system owner)
  if (email === BOOTSTRAP_ADMIN_EMAIL) {
    const bootstrapPayload = {
      uid,
      fullName: displayName,
      username: defaultUsername,
      email,
      jobTitle: 'Administrador General del Sistema',
      institutionId: LEGACY_LOS_BULACIO_INSTITUTION_ID,
      role: 'ADMINISTRADOR_GENERAL' as UserRole,
      status: 'active' as AccountStatus,
      permissions: getDefaultPermissionsForRole('ADMINISTRADOR_GENERAL'),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'users', uid), bootstrapPayload);
      const createdSnap = await getDoc(doc(db, 'users', uid));
      const appUser: AppUser = { id: createdSnap.id, ...(createdSnap.data() as Omit<AppUser, 'id'>) };
      return { status: 'authorized', user: appUser };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${uid}`);
    }
  }

  return { status: 'unauthorized', email };
}

/**
 * Transparently migrates single-institution legacy data (institutionSettings + ownerId collections)
 * into the multi-institutional architecture as Escuela Secundaria de Los Bulacio.
 */
export async function migrateLegacyLosBulacioIfNeeded(actor: AppUser): Promise<boolean> {
  if (actor.role !== 'ADMINISTRADOR_GENERAL') return false;

  try {
    const instSnap = await getDocs(query(collection(db, 'institutions'), limit(5)));
    if (!instSnap.empty) return false;

    const legacySnap = await getDoc(doc(db, 'institutionSettings', actor.uid));
    if (!legacySnap.exists()) return false;

    const legacy = legacySnap.data() as {
      schoolName?: string;
      cue?: string;
      province?: string;
      locality?: string;
      address?: string;
      defaultYear?: number;
      nextStudentNumber?: number;
    };

    const instId = LEGACY_LOS_BULACIO_INSTITUTION_ID;
    const year = clampInt(legacy.defaultYear ?? INITIAL_BOOTSTRAP_YEAR, FIELD_LIMITS.yearMin, FIELD_LIMITS.yearMax, INITIAL_BOOTSTRAP_YEAR);

    const [yearsSnap, offeringsSnap, studentsSnap, enrollmentsSnap] = await Promise.all([
      getDocs(query(collection(db, 'academicYears'), where('ownerId', '==', actor.uid), limit(100))),
      getDocs(query(collection(db, 'courseOfferings'), where('ownerId', '==', actor.uid), limit(600))),
      getDocs(query(collection(db, 'students'), where('ownerId', '==', actor.uid), limit(1000))),
      getDocs(query(collection(db, 'enrollments'), where('ownerId', '==', actor.uid), limit(2000))),
    ]);

    await setDoc(doc(db, 'institutions', instId), {
      officialName: clampString(legacy.schoolName, FIELD_LIMITS.schoolName) || 'Escuela Secundaria de Los Bulacio',
      shortName: 'ESLB',
      educationLevel: 'Educación Secundaria' as EducationLevel,
      modality: 'Educación Común',
      province: clampString(legacy.province, FIELD_LIMITS.province) || 'Tucumán',
      department: 'Cruz Alta',
      locality: clampString(legacy.locality, FIELD_LIMITS.locality) || 'Los Bulacio',
      address: clampString(legacy.address, FIELD_LIMITS.schoolAddress) || 'Ruta Provincial N.º 321 — Los Bulacio, Tucumán',
      cue: clampString(legacy.cue, FIELD_LIMITS.cue),
      phone: '',
      email: actor.email,
      directorName: '',
      viceDirectorName: '',
      logoDataUrl: '',
      currentYear: year,
      nextStudentNumber: clampInt(legacy.nextStudentNumber ?? 1, 1, 9999999, 1),
      nextEnrollmentSeq: Math.max(1, enrollmentsSnap.docs.length + 1),
      extraNotes: 'Institución migrada automáticamente conservando la plantilla de referencia de nivel secundario.',
      active: true,
      templateConfig: buildDefaultTemplateConfig('Educación Secundaria', 'los_bulacio_secundaria'),
      createdByUid: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Stamp institutionId & audit metadata onto legacy documents in safe chunks
    type PendingUpdate = { ref: ReturnType<typeof doc>; data: Record<string, unknown> };
    const updates: PendingUpdate[] = [];

    for (const d of yearsSnap.docs) {
      if (!d.data().institutionId) {
        updates.push({
          ref: doc(db, 'academicYears', d.id),
          data: { institutionId: instId, updatedAt: serverTimestamp() },
        });
      }
    }
    for (const d of offeringsSnap.docs) {
      if (!d.data().institutionId) {
        updates.push({
          ref: doc(db, 'courseOfferings', d.id),
          data: { institutionId: instId, updatedAt: serverTimestamp() },
        });
      }
    }
    for (const d of studentsSnap.docs) {
      if (!d.data().institutionId) {
        updates.push({
          ref: doc(db, 'students', d.id),
          data: {
            institutionId: instId,
            createdByUid: d.data().createdByUid || actor.uid,
            createdByName: d.data().createdByName || actor.fullName,
            updatedByUid: actor.uid,
            updatedByName: actor.fullName,
            updatedAt: serverTimestamp(),
          },
        });
      }
    }
    let enrSeq = 1;
    for (const d of enrollmentsSnap.docs) {
      const ed = d.data();
      if (!ed.institutionId) {
        updates.push({
          ref: doc(db, 'enrollments', d.id),
          data: {
            institutionId: instId,
            enrollmentNumber: ed.enrollmentNumber || formatEnrollmentNumber(Number(ed.year) || year, enrSeq++),
            createdByUid: ed.createdByUid || actor.uid,
            createdByName: ed.createdByName || actor.fullName,
            updatedByUid: actor.uid,
            updatedByName: actor.fullName,
            lastModificationType: ed.lastModificationType || 'Creación',
            updatedAt: serverTimestamp(),
          },
        });
      }
    }

    for (let i = 0; i < updates.length; i += 380) {
      const chunk = updates.slice(i, i + 380);
      const batch = writeBatch(db);
      for (const item of chunk) {
        batch.update(item.ref, item.data);
      }
      await batch.commit();
    }

    await recordAuditLog({
      institutionId: instId,
      actionType: 'GESTION_INSTITUCION',
      entityType: 'institucion',
      entityId: instId,
      entityLabel: clampString(legacy.schoolName, 120) || 'Escuela Secundaria de Los Bulacio',
      summary: 'Migración automática de datos previos a la plataforma multiinstitucional.',
      actor,
    });

    return true;
  } catch (error) {
    console.warn('Error verificando migración previa:', error);
    return false;
  }
}

// ============================================================================
// INSTITUTIONS LOADING & MANAGEMENT
// ============================================================================

export async function loadInstitutionsForUser(user: AppUser): Promise<Institution[]> {
  if (user.role === 'ADMINISTRADOR_GENERAL') {
    try {
      const snap = await getDocs(query(collection(db, 'institutions'), limit(100)));
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Institution, 'id'>) }))
        .sort((a, b) => a.officialName.localeCompare(b.officialName, 'es'));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'institutions');
    }
  }

  if (!user.institutionId) return [];
  try {
    const snap = await getDoc(doc(db, 'institutions', user.institutionId));
    if (!snap.exists()) return [];
    return [{ id: snap.id, ...(snap.data() as Omit<Institution, 'id'>) }];
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `institutions/${user.institutionId}`);
  }
}

export interface CreateInstitutionInput {
  officialName: string;
  shortName: string;
  educationLevel: EducationLevel;
  modality: string;
  province: string;
  department: string;
  locality: string;
  address: string;
  cue: string;
  phone: string;
  email: string;
  directorName: string;
  viceDirectorName: string;
  logoDataUrl: string;
  currentYear: number;
  extraNotes: string;
  templateConfig?: Partial<InstitutionTemplateConfig>;
  shiftsConfig?: InstitutionShiftOption[];
  initialOfferings?: OfferingTemplateItem[];
  orientedTrack?: string;
  updateAdminProfile?: {
    fullName: string;
    jobTitle: string;
  };
}

export async function createInstitutionWithSetup(
  input: CreateInstitutionInput,
  actor: AppUser
): Promise<Institution> {
  const instId = makeDocId('inst');
  const year = clampInt(input.currentYear, FIELD_LIMITS.yearMin, FIELD_LIMITS.yearMax, INITIAL_BOOTSTRAP_YEAR);
  const officialName = clampString(input.officialName, FIELD_LIMITS.schoolName) || 'Institución Educativa';
  const shortName = clampString(input.shortName, FIELD_LIMITS.shortName) || deriveShortName(officialName);
  const templateConfig = sanitizeTemplateConfig(input.templateConfig, input.educationLevel);
  const shiftsConfig = sanitizeShiftsConfig(input.shiftsConfig);
  const yearDocId = buildAcademicYearDocId(instId, year);

  const batch = writeBatch(db);

  const instPayload = {
    officialName,
    shortName,
    educationLevel: input.educationLevel,
    modality: clampString(input.modality, FIELD_LIMITS.modality) || 'Educación Común',
    province: clampString(input.province, FIELD_LIMITS.province) || 'Tucumán',
    department: clampString(input.department, FIELD_LIMITS.department),
    locality: clampString(input.locality, FIELD_LIMITS.locality),
    address: clampString(input.address, FIELD_LIMITS.schoolAddress),
    cue: clampString(input.cue, FIELD_LIMITS.cue),
    phone: clampString(input.phone, FIELD_LIMITS.phone),
    email: clampString(input.email, FIELD_LIMITS.email),
    directorName: clampString(input.directorName, FIELD_LIMITS.directorName),
    viceDirectorName: clampString(input.viceDirectorName, FIELD_LIMITS.directorName),
    logoDataUrl: sanitizeLogoDataUrl(input.logoDataUrl),
    currentYear: year,
    nextStudentNumber: 1,
    nextEnrollmentSeq: 1,
    extraNotes: clampString(input.extraNotes, FIELD_LIMITS.notes),
    active: true,
    templateConfig,
    shiftsConfig,
    createdByUid: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  batch.set(doc(db, 'institutions', instId), instPayload);

  batch.set(doc(db, 'academicYears', yearDocId), {
    institutionId: instId,
    ownerId: actor.uid,
    year,
    label: `Ciclo Lectivo ${year}`,
    status: 'abierto' as YearStatus,
    notes: `Ciclo lectivo inicial configurado para ${input.educationLevel}.`,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const offeringsToSeed =
    input.initialOfferings && input.initialOfferings.length > 0
      ? input.initialOfferings
      : buildOfferingsTemplateForLevel(input.educationLevel, input.orientedTrack);

  for (const item of offeringsToSeed) {
    const offeringId = makeDocId(`off_${year}_${item.courseOrder}`);
    batch.set(doc(db, 'courseOfferings', offeringId), {
      institutionId: instId,
      ownerId: actor.uid,
      academicYearDocId: yearDocId,
      year,
      courseOrder: clampInt(item.courseOrder, 1, 20, 1),
      courseName: clampString(item.courseName, FIELD_LIMITS.courseName) || 'Curso 1',
      division: clampString(item.division, FIELD_LIMITS.division) || 'A',
      cycle: clampString(item.cycle, FIELD_LIMITS.cycle) || input.educationLevel,
      orientation: clampString(item.orientation, FIELD_LIMITS.orientation) || input.modality || 'General',
      shift: item.shift || 'Mañana',
      capacity: clampInt(item.capacity, 1, 300, 30),
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  if (input.updateAdminProfile) {
    batch.update(doc(db, 'users', actor.uid), {
      fullName: clampString(input.updateAdminProfile.fullName, FIELD_LIMITS.name) || actor.fullName,
      jobTitle: clampString(input.updateAdminProfile.jobTitle, FIELD_LIMITS.jobTitle) || actor.jobTitle,
      institutionId: instId,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `institutions/${instId}`);
  }

  await recordAuditLog({
    institutionId: instId,
    actionType: 'GESTION_INSTITUCION',
    entityType: 'institucion',
    entityId: instId,
    entityLabel: officialName,
    summary: `Alta de institución (${input.educationLevel}, CUE: ${input.cue || 'sin especificar'}) y ciclo lectivo ${year}.`,
    actor,
  });

  const snap = await getDoc(doc(db, 'institutions', instId));
  return { id: snap.id, ...(snap.data() as Omit<Institution, 'id'>) };
}

export async function updateInstitution(
  institutionId: string,
  updates: {
    officialName: string;
    shortName: string;
    educationLevel: EducationLevel;
    modality: string;
    province: string;
    department: string;
    locality: string;
    address: string;
    cue: string;
    phone: string;
    email: string;
    directorName: string;
    viceDirectorName: string;
    logoDataUrl: string;
    currentYear: number;
    extraNotes: string;
    active?: boolean;
    templateConfig: InstitutionTemplateConfig;
    shiftsConfig?: InstitutionShiftOption[];
  },
  actor: AppUser
): Promise<void> {
  const path = `institutions/${institutionId}`;
  const officialName = clampString(updates.officialName, FIELD_LIMITS.schoolName) || 'Institución Educativa';
  const payload: Record<string, unknown> = {
    officialName,
    shortName: clampString(updates.shortName, FIELD_LIMITS.shortName) || deriveShortName(officialName),
    educationLevel: updates.educationLevel,
    modality: clampString(updates.modality, FIELD_LIMITS.modality) || 'Educación Común',
    province: clampString(updates.province, FIELD_LIMITS.province) || 'Tucumán',
    department: clampString(updates.department, FIELD_LIMITS.department),
    locality: clampString(updates.locality, FIELD_LIMITS.locality),
    address: clampString(updates.address, FIELD_LIMITS.schoolAddress),
    cue: clampString(updates.cue, FIELD_LIMITS.cue),
    phone: clampString(updates.phone, FIELD_LIMITS.phone),
    email: clampString(updates.email, FIELD_LIMITS.email),
    directorName: clampString(updates.directorName, FIELD_LIMITS.directorName),
    viceDirectorName: clampString(updates.viceDirectorName, FIELD_LIMITS.directorName),
    logoDataUrl: sanitizeLogoDataUrl(updates.logoDataUrl),
    currentYear: clampInt(updates.currentYear, FIELD_LIMITS.yearMin, FIELD_LIMITS.yearMax, INITIAL_BOOTSTRAP_YEAR),
    extraNotes: clampString(updates.extraNotes, FIELD_LIMITS.notes),
    templateConfig: sanitizeTemplateConfig(updates.templateConfig, updates.educationLevel),
    updatedAt: serverTimestamp(),
  };

  if (Array.isArray(updates.shiftsConfig) && updates.shiftsConfig.length > 0) {
    payload.shiftsConfig = sanitizeShiftsConfig(updates.shiftsConfig);
  }

  if (actor.role === 'ADMINISTRADOR_GENERAL' && typeof updates.active === 'boolean') {
    payload.active = updates.active;
  }

  try {
    await updateDoc(doc(db, 'institutions', institutionId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  await recordAuditLog({
    institutionId,
    actionType: 'GESTION_INSTITUCION',
    entityType: 'institucion',
    entityId: institutionId,
    entityLabel: officialName,
    summary: `Actualización de datos institucionales y plantilla (${updates.educationLevel}).`,
    actor,
  });
}

// ============================================================================
// WORKSPACE DATA LOADING (Strictly Scoped to Active Institution)
// ============================================================================

export interface WorkspaceSnapshot {
  academicYears: AcademicYear[];
  offerings: CourseOffering[];
  students: Student[];
  enrollments: Enrollment[];
  auditLogs: AuditLogEntry[];
}

export async function loadInstitutionWorkspace(
  institutionId: string,
  includeAuditLogs: boolean
): Promise<WorkspaceSnapshot> {
  let academicYears: AcademicYear[] = [];
  try {
    const q = query(
      collection(db, 'academicYears'),
      where('institutionId', '==', institutionId),
      limit(100)
    );
    const snap = await getDocs(q);
    academicYears = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AcademicYear, 'id'>) }))
      .sort((a, b) => a.year - b.year);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'academicYears');
  }

  let offerings: CourseOffering[] = [];
  try {
    const q = query(
      collection(db, 'courseOfferings'),
      where('institutionId', '==', institutionId),
      limit(600)
    );
    const snap = await getDocs(q);
    offerings = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CourseOffering, 'id'>) }))
      .sort((a, b) => {
        if (a.year !== b.year) return a.year - b.year;
        if (a.courseOrder !== b.courseOrder) return a.courseOrder - b.courseOrder;
        return a.division.localeCompare(b.division, 'es');
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'courseOfferings');
  }

  let students: Student[] = [];
  try {
    const q = query(
      collection(db, 'students'),
      where('institutionId', '==', institutionId),
      limit(1200)
    );
    const snap = await getDocs(q);
    students = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Student, 'id'>) }))
      .sort((a, b) =>
        `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, 'es')
      );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'students');
  }

  let enrollments: Enrollment[] = [];
  try {
    const q = query(
      collection(db, 'enrollments'),
      where('institutionId', '==', institutionId),
      limit(2500)
    );
    const snap = await getDocs(q);
    enrollments = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Enrollment, 'id'>) }))
      .sort((a, b) => {
        if (a.year !== b.year) return b.year - a.year;
        if (a.courseOrder !== b.courseOrder) return a.courseOrder - b.courseOrder;
        return a.division.localeCompare(b.division, 'es');
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'enrollments');
  }

  let auditLogs: AuditLogEntry[] = [];
  if (includeAuditLogs) {
    try {
      const q = query(
        collection(db, 'auditLogs'),
        where('institutionId', '==', institutionId),
        limit(500)
      );
      const snap = await getDocs(q);
      auditLogs = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLogEntry, 'id'>) }))
        .sort((a, b) => {
          const ta = a.createdAt?.toMillis?.() ?? 0;
          const tb = b.createdAt?.toMillis?.() ?? 0;
          return tb - ta;
        });
    } catch {
      auditLogs = [];
    }
  }

  return { academicYears, offerings, students, enrollments, auditLogs };
}

// ============================================================================
// ACADEMIC YEARS & COURSE OFFERINGS
// ============================================================================

export async function createAcademicYear(params: {
  institution: Institution;
  actor: AppUser;
  year: number;
  status: YearStatus;
  notes: string;
  copyFromOfferings?: CourseOffering[];
  useLevelTemplate?: boolean;
  templateOrientation?: string;
}): Promise<string> {
  const {
    institution,
    actor,
    year: rawYear,
    status,
    notes,
    copyFromOfferings,
    useLevelTemplate = false,
    templateOrientation = 'Ciencias Sociales y Humanidades',
  } = params;

  const year = clampInt(rawYear, FIELD_LIMITS.yearMin, FIELD_LIMITS.yearMax, INITIAL_BOOTSTRAP_YEAR);
  const yearDocId = buildAcademicYearDocId(institution.id, year);
  const batch = writeBatch(db);

  batch.set(doc(db, 'academicYears', yearDocId), {
    institutionId: institution.id,
    ownerId: actor.uid,
    year,
    label: `Ciclo Lectivo ${year}`,
    status,
    notes: clampString(notes, FIELD_LIMITS.notes),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const offeringsToSeed: OfferingTemplateItem[] =
    copyFromOfferings && copyFromOfferings.length > 0
      ? copyFromOfferings.map((o) => ({
          courseOrder: o.courseOrder,
          courseName: o.courseName,
          division: o.division,
          cycle: o.cycle,
          orientation: o.orientation,
          shift: o.shift,
          capacity: o.capacity,
        }))
      : useLevelTemplate
        ? buildOfferingsTemplateForLevel(institution.educationLevel, templateOrientation)
        : [];

  for (const item of offeringsToSeed) {
    const offeringId = makeDocId(`off_${year}_${item.courseOrder}`);
    batch.set(doc(db, 'courseOfferings', offeringId), {
      institutionId: institution.id,
      ownerId: actor.uid,
      academicYearDocId: yearDocId,
      year,
      courseOrder: clampInt(item.courseOrder, 1, 20, 1),
      courseName: clampString(item.courseName, FIELD_LIMITS.courseName) || 'Curso 1',
      division: clampString(item.division, FIELD_LIMITS.division) || 'A',
      cycle: clampString(item.cycle, FIELD_LIMITS.cycle) || institution.educationLevel,
      orientation: clampString(item.orientation, FIELD_LIMITS.orientation) || 'General',
      shift: item.shift || 'Mañana',
      capacity: clampInt(item.capacity, 1, 300, 30),
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `academicYears/${yearDocId}`);
  }

  await recordAuditLog({
    institutionId: institution.id,
    actionType: 'CONFIGURACION',
    entityType: 'ciclo_lectivo',
    entityId: yearDocId,
    entityLabel: `Ciclo Lectivo ${year}`,
    summary: `Creación del ciclo lectivo ${year} con ${offeringsToSeed.length} divisiones/cursos iniciales.`,
    actor,
  });

  return yearDocId;
}

export async function updateAcademicYear(
  academicYearDocId: string,
  institutionId: string,
  updates: { label: string; status: YearStatus; notes: string },
  actor: AppUser
): Promise<void> {
  const path = `academicYears/${academicYearDocId}`;
  try {
    await updateDoc(doc(db, 'academicYears', academicYearDocId), {
      label: clampString(updates.label, FIELD_LIMITS.yearLabel) || 'Ciclo Lectivo',
      status: updates.status,
      notes: clampString(updates.notes, FIELD_LIMITS.notes),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  await recordAuditLog({
    institutionId,
    actionType: 'CONFIGURACION',
    entityType: 'ciclo_lectivo',
    entityId: academicYearDocId,
    entityLabel: updates.label,
    summary: `Actualización del ciclo lectivo (${updates.status}).`,
    actor,
  });
}

export async function createCourseOffering(params: {
  institutionId: string;
  actor: AppUser;
  academicYearDocId: string;
  year: number;
  courseOrder: number;
  courseName: string;
  division: string;
  cycle: string;
  orientation: string;
  shift: SchoolShift;
  capacity: number;
}): Promise<string> {
  const offeringId = makeDocId(`off_${params.year}`);
  const path = `courseOfferings/${offeringId}`;
  const courseName = clampString(params.courseName, FIELD_LIMITS.courseName) || '1.º Año';
  const division = clampString(params.division, FIELD_LIMITS.division) || 'A';
  const cleanShift = clampString(params.shift, FIELD_LIMITS.shift);
  if (!cleanShift) {
    throw new Error('Debés indicar un turno válido para la oferta educativa.');
  }

  try {
    await setDoc(doc(db, 'courseOfferings', offeringId), {
      institutionId: params.institutionId,
      ownerId: params.actor.uid,
      academicYearDocId: params.academicYearDocId,
      year: clampInt(params.year, FIELD_LIMITS.yearMin, FIELD_LIMITS.yearMax, INITIAL_BOOTSTRAP_YEAR),
      courseOrder: clampInt(params.courseOrder, 1, 20, 1),
      courseName,
      division,
      cycle: clampString(params.cycle, FIELD_LIMITS.cycle) || 'General',
      orientation: clampString(params.orientation, FIELD_LIMITS.orientation) || 'General',
      shift: cleanShift,
      capacity: clampInt(params.capacity, 1, 300, 30),
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  await recordAuditLog({
    institutionId: params.institutionId,
    actionType: 'CONFIGURACION',
    entityType: 'oferta_educativa',
    entityId: offeringId,
    entityLabel: `${courseName} "${division}" (${params.year})`,
    summary: `Alta de oferta educativa ${courseName} "${division}" · ${params.cycle} · Turno ${cleanShift}.`,
    actor: params.actor,
  });

  return offeringId;
}

export async function updateCourseOffering(
  offeringId: string,
  institutionId: string,
  updates: {
    courseOrder: number;
    courseName: string;
    division: string;
    cycle: string;
    orientation: string;
    shift: SchoolShift;
    capacity: number;
    active: boolean;
  },
  actor: AppUser
): Promise<void> {
  const path = `courseOfferings/${offeringId}`;
  const courseName = clampString(updates.courseName, FIELD_LIMITS.courseName) || '1.º Año';
  const division = clampString(updates.division, FIELD_LIMITS.division) || 'A';
  const cleanShift = clampString(updates.shift, FIELD_LIMITS.shift);
  if (!cleanShift) {
    throw new Error('Debés seleccionar un turno válido para la oferta educativa.');
  }

  try {
    await updateDoc(doc(db, 'courseOfferings', offeringId), {
      courseOrder: clampInt(updates.courseOrder, 1, 20, 1),
      courseName,
      division,
      cycle: clampString(updates.cycle, FIELD_LIMITS.cycle) || 'General',
      orientation: clampString(updates.orientation, FIELD_LIMITS.orientation) || 'General',
      shift: cleanShift,
      capacity: clampInt(updates.capacity, 1, 300, 30),
      active: Boolean(updates.active),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  await recordAuditLog({
    institutionId,
    actionType: 'CONFIGURACION',
    entityType: 'oferta_educativa',
    entityId: offeringId,
    entityLabel: `${courseName} "${division}"`,
    summary: `Modificación de oferta educativa (Turno ${cleanShift}, cupo ${updates.capacity}, ${updates.active ? 'activa' : 'inactiva'}).`,
    actor,
  });
}

export async function deleteCourseOffering(
  offeringId: string,
  institutionId: string,
  label: string,
  actor: AppUser
): Promise<void> {
  const path = `courseOfferings/${offeringId}`;
  try {
    await deleteDoc(doc(db, 'courseOfferings', offeringId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }

  await recordAuditLog({
    institutionId,
    actionType: 'CONFIGURACION',
    entityType: 'oferta_educativa',
    entityId: offeringId,
    entityLabel: label,
    summary: `Eliminación de oferta educativa sin alumnos asociados (${label}).`,
    actor,
  });
}

export async function copyOfferingsToYear(params: {
  institutionId: string;
  actor: AppUser;
  targetYear: AcademicYear;
  sourceOfferings: CourseOffering[];
  existingTargetOfferings: CourseOffering[];
}): Promise<number> {
  const { institutionId, actor, targetYear, sourceOfferings, existingTargetOfferings } = params;
  const existingKeys = new Set(
    existingTargetOfferings.map((o) => `${o.courseOrder}|${o.courseName}|${o.division.toUpperCase()}|${o.shift}`)
  );

  const toCreate = sourceOfferings.filter(
    (o) => !existingKeys.has(`${o.courseOrder}|${o.courseName}|${o.division.toUpperCase()}|${o.shift}`)
  );

  if (toCreate.length === 0) return 0;

  const batch = writeBatch(db);
  for (const item of toCreate) {
    const offeringId = makeDocId(`off_${targetYear.year}_${item.courseOrder}`);
    batch.set(doc(db, 'courseOfferings', offeringId), {
      institutionId,
      ownerId: actor.uid,
      academicYearDocId: targetYear.id,
      year: targetYear.year,
      courseOrder: item.courseOrder,
      courseName: item.courseName,
      division: item.division,
      cycle: item.cycle,
      orientation: item.orientation,
      shift: item.shift,
      capacity: item.capacity,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'courseOfferings');
  }

  await recordAuditLog({
    institutionId,
    actionType: 'CONFIGURACION',
    entityType: 'oferta_educativa',
    entityId: targetYear.id,
    entityLabel: `Ciclo Lectivo ${targetYear.year}`,
    summary: `Se copiaron ${toCreate.length} cursos/divisiones al ciclo lectivo ${targetYear.year}.`,
    actor,
  });

  return toCreate.length;
}

// ============================================================================
// STUDENTS & ENROLLMENTS (With Mandatory Responsible User & Immutable Creator)
// ============================================================================

const VALID_ENROLLMENT_TYPES = ['Ingresante', 'Reinscripción', 'Pase', 'Repitente'] as const;
const VALID_ENROLLMENT_STATUSES = ['Confirmada', 'Pendiente', 'Baja', 'Egresado'] as const;

export function validateAndResolveEnrollmentShift(params: {
  requestedShift: string | undefined | null;
  offering: CourseOffering;
  institution?: Institution;
  allowInactiveIfUnchanged?: string | null;
}): SchoolShift {
  const requested = clampString(params.requestedShift, FIELD_LIMITS.shift);
  if (!requested) {
    throw new Error('Debés seleccionar un turno obligatorio antes de guardar la inscripción.');
  }

  const offeringShift = clampString(params.offering.shift, FIELD_LIMITS.shift);
  if (!offeringShift || offeringShift.toLowerCase() !== requested.toLowerCase()) {
    throw new Error(
      `El turno seleccionado («${requested}») no coincide con la oferta educativa configurada para ${params.offering.courseName} "${params.offering.division}" (${formatShiftLabel(offeringShift)}).`
    );
  }

  if (params.institution) {
    const activeShifts = getActiveInstitutionShifts(params.institution);
    const isEnabled = activeShifts.some((s) => s.name.trim().toLowerCase() === requested.toLowerCase());
    const unchangedLegacy =
      Boolean(params.allowInactiveIfUnchanged) &&
      params.allowInactiveIfUnchanged!.trim().toLowerCase() === requested.toLowerCase();

    if (!isEnabled && !unchangedLegacy) {
      throw new Error(
        `El turno «${requested}» no está habilitado actualmente en la configuración de la institución.`
      );
    }
  }

  return offeringShift;
}

export function sanitizeOfferingSnapshot(offering: CourseOffering, validatedShift: SchoolShift) {
  return {
    offeringId: offering.id,
    courseOrder: clampInt(offering.courseOrder, 1, 20, 1),
    courseName: clampString(offering.courseName, FIELD_LIMITS.courseName) || '1.º Año',
    division: clampString(offering.division, FIELD_LIMITS.division) || 'A',
    cycle: clampString(offering.cycle, FIELD_LIMITS.cycle) || 'General',
    orientation: clampString(offering.orientation, FIELD_LIMITS.orientation) || 'General',
    shift: validatedShift,
  };
}

export function sanitizeEnrollmentType(raw: string | undefined | null) {
  const val = (raw ?? '').trim();
  return (VALID_ENROLLMENT_TYPES as readonly string[]).includes(val)
    ? (val as (typeof VALID_ENROLLMENT_TYPES)[number])
    : 'Ingresante';
}

export function sanitizeEnrollmentStatus(raw: string | undefined | null) {
  const val = (raw ?? '').trim();
  return (VALID_ENROLLMENT_STATUSES as readonly string[]).includes(val)
    ? (val as (typeof VALID_ENROLLMENT_STATUSES)[number])
    : 'Confirmada';
}

export function getActorDisplayName(actor: AppUser): string {
  return clampString(actor.fullName, FIELD_LIMITS.name) || clampString(actor.email, FIELD_LIMITS.name) || 'Usuario';
}

export function sanitizeStudentFields(input: StudentFormInput) {
  return {
    dni: sanitizeDni(input.dni),
    lastName: clampString(input.lastName, FIELD_LIMITS.name) || 'Sin apellido',
    firstName: clampString(input.firstName, FIELD_LIMITS.name) || 'Sin nombre',
    birthDate: clampString(input.birthDate, FIELD_LIMITS.date),
    gender: clampString(input.gender, FIELD_LIMITS.gender),
    nationality: clampString(input.nationality, FIELD_LIMITS.nationality) || 'Argentina',
    address: clampString(input.address, FIELD_LIMITS.address),
    locality: clampString(input.locality, FIELD_LIMITS.locality),
    phone: clampString(input.phone, FIELD_LIMITS.phone),
    email: clampString(input.email, FIELD_LIMITS.email),
    guardianName: clampString(input.guardianName, FIELD_LIMITS.guardianName),
    guardianRelation: clampString(input.guardianRelation, FIELD_LIMITS.guardianRelation),
    guardianDni: clampString(input.guardianDni, FIELD_LIMITS.dni),
    guardianPhone: clampString(input.guardianPhone, FIELD_LIMITS.phone),
    guardianAltPhone: clampString(input.guardianAltPhone, FIELD_LIMITS.phone),
    healthInsurance: clampString(input.healthInsurance, FIELD_LIMITS.healthInsurance),
    medicalNotes: clampString(input.medicalNotes, FIELD_LIMITS.medicalNotes),
    originSchool: clampString(input.originSchool, FIELD_LIMITS.originSchool),
    extendedInfo: sanitizeExtendedInfo(input.extendedInfo),
  };
}

export async function createNewStudentAndEnrollment(params: {
  institution: Institution;
  actor: AppUser;
  academicYear: AcademicYear;
  offering: CourseOffering;
  studentInput: StudentFormInput;
  enrollmentInput: EnrollmentFormInput;
  presetStudentId?: string;
  presetPermanentCode?: string;
  presetEnrollmentNumber?: string;
  skipIfStudentExists?: boolean;
}): Promise<{ studentId: string; enrollmentId: string; permanentCode: string; enrollmentNumber: string }> {
  const {
    institution,
    actor,
    academicYear,
    offering,
    studentInput,
    enrollmentInput,
    presetStudentId,
    presetPermanentCode,
    presetEnrollmentNumber,
    skipIfStudentExists = false,
  } = params;

  if (academicYear.institutionId !== institution.id) {
    throw new Error('El ciclo lectivo seleccionado no pertenece a la institución activa.');
  }
  if (offering.institutionId !== institution.id || offering.year !== academicYear.year) {
    throw new Error('El curso/división seleccionado no corresponde a la institución o ciclo lectivo activo.');
  }
  if (!offering.active) {
    throw new Error('La oferta educativa seleccionada está desactivada. Elegí un curso, división y turno activos.');
  }

  const validatedShift = validateAndResolveEnrollmentShift({
    requestedShift: enrollmentInput.shift,
    offering,
    institution,
  });

  const actorUid = auth.currentUser?.uid || actor.uid;
  const cleanYear = clampInt(academicYear.year, FIELD_LIMITS.yearMin, FIELD_LIMITS.yearMax, INITIAL_BOOTSTRAP_YEAR);
  const studentId =
    presetStudentId && REGEX_PATTERNS.docId.test(presetStudentId)
      ? presetStudentId.slice(0, FIELD_LIMITS.id)
      : makeDocId('stu');
  const permanentCode =
    presetPermanentCode && REGEX_PATTERNS.permanentCode.test(presetPermanentCode)
      ? presetPermanentCode.slice(0, FIELD_LIMITS.permanentCode)
      : formatPermanentCode(institution.nextStudentNumber || 1);
  const enrollmentSeq = institution.nextEnrollmentSeq || 1;
  const enrollmentNumber =
    presetEnrollmentNumber && presetEnrollmentNumber.trim().length > 0
      ? clampString(presetEnrollmentNumber, FIELD_LIMITS.enrollmentNumber)
      : formatEnrollmentNumber(cleanYear, enrollmentSeq);
  const enrollmentId = buildEnrollmentDocId(studentId, cleanYear);
  const cleanStudent = sanitizeStudentFields(studentInput);
  const cleanOffering = sanitizeOfferingSnapshot(offering, validatedShift);
  const actorName = getActorDisplayName(actor);
  const cleanType = sanitizeEnrollmentType(enrollmentInput.enrollmentType);
  const cleanStatus = sanitizeEnrollmentStatus(enrollmentInput.status);

  // Step 1: Persist the permanent student record first so enrollment relational rules
  // verify an already-committed student document (no fragile cross-collection getAfter dependency).
  let createdStudentNow = false;
  if (!skipIfStudentExists) {
    try {
      await setDoc(doc(db, 'students', studentId), {
        institutionId: institution.id,
        ownerId: actorUid,
        permanentCode,
        ...cleanStudent,
        createdByUid: actorUid,
        createdByName: actorName,
        updatedByUid: actorUid,
        updatedByName: actorName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      createdStudentNow = true;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `students/${studentId}`);
    }
  }

  // Step 2: Persist the enrollment document; roll back the student document only if created in this call.
  try {
    await setDoc(doc(db, 'enrollments', enrollmentId), {
      institutionId: institution.id,
      ownerId: actorUid,
      enrollmentNumber,
      studentId,
      studentPermanentCode: permanentCode,
      academicYearDocId: academicYear.id,
      year: cleanYear,
      ...cleanOffering,
      enrollmentType: cleanType,
      status: cleanStatus,
      enrollmentDate: clampString(enrollmentInput.enrollmentDate, FIELD_LIMITS.date),
      docDni: Boolean(enrollmentInput.docDni),
      docBirthCert: Boolean(enrollmentInput.docBirthCert),
      docSchoolCert: Boolean(enrollmentInput.docSchoolCert),
      docMedical: Boolean(enrollmentInput.docMedical),
      docCuil: Boolean(enrollmentInput.docCuil),
      docPhoto: Boolean(enrollmentInput.docPhoto),
      isRepeater: Boolean(enrollmentInput.isRepeater || cleanType === 'Repitente'),
      observations: clampString(enrollmentInput.observations, FIELD_LIMITS.observations),
      studentDni: cleanStudent.dni,
      studentLastName: cleanStudent.lastName,
      studentFirstName: cleanStudent.firstName,
      snapshotAddress: cleanStudent.address,
      snapshotLocality: cleanStudent.locality,
      snapshotPhone: cleanStudent.phone,
      snapshotGuardianName: cleanStudent.guardianName,
      snapshotGuardianRelation: cleanStudent.guardianRelation,
      snapshotGuardianDni: cleanStudent.guardianDni,
      snapshotGuardianPhone: cleanStudent.guardianPhone,
      createdByUid: actorUid,
      createdByName: actorName,
      updatedByUid: actorUid,
      updatedByName: actorName,
      lastModificationType: 'Creación' as ModificationType,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (createdStudentNow) {
      await deleteDoc(doc(db, 'students', studentId)).catch(() => {});
    }
    handleFirestoreError(error, OperationType.CREATE, `enrollments/${enrollmentId}`);
  }

  // Step 3: Increment institutional sequence counters independently (non-blocking)
  try {
    await updateDoc(doc(db, 'institutions', institution.id), {
      nextStudentNumber: clampInt((institution.nextStudentNumber || 1) + 1, 1, 9999999, 2),
      nextEnrollmentSeq: clampInt(enrollmentSeq + 1, 1, 9999999, 2),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('No se pudieron actualizar los contadores secuenciales de la institución:', error);
  }

  await recordAuditLog({
    institutionId: institution.id,
    actionType: 'CREACION_INSCRIPCION',
    entityType: 'inscripcion',
    entityId: enrollmentId,
    entityLabel: `${cleanStudent.lastName}, ${cleanStudent.firstName} (${enrollmentNumber})`,
    summary: `Nueva inscripción en ${cleanOffering.courseName} "${cleanOffering.division}" · Turno ${cleanOffering.shift} (${cleanYear}) · Legajo ${permanentCode}.`,
    actor: { ...actor, uid: actorUid },
  });

  return { studentId, enrollmentId, permanentCode, enrollmentNumber };
}

export async function reenrollExistingStudent(params: {
  institution: Institution;
  actor: AppUser;
  student: Student;
  updatedStudentInput: StudentFormInput;
  academicYear: AcademicYear;
  offering: CourseOffering;
  enrollmentInput: EnrollmentFormInput;
  presetEnrollmentNumber?: string;
}): Promise<{ enrollmentId: string; enrollmentNumber: string }> {
  const {
    institution,
    actor,
    student,
    updatedStudentInput,
    academicYear,
    offering,
    enrollmentInput,
    presetEnrollmentNumber,
  } = params;

  if (student.institutionId !== institution.id) {
    throw new Error('El alumno seleccionado no pertenece a la institución activa.');
  }
  if (academicYear.institutionId !== institution.id) {
    throw new Error('El ciclo lectivo seleccionado no pertenece a la institución activa.');
  }
  if (offering.institutionId !== institution.id || offering.year !== academicYear.year) {
    throw new Error('El curso/división seleccionado no corresponde a la institución o ciclo lectivo activo.');
  }
  if (!offering.active) {
    throw new Error('La oferta educativa seleccionada está desactivada. Elegí un curso, división y turno activos.');
  }

  const validatedShift = validateAndResolveEnrollmentShift({
    requestedShift: enrollmentInput.shift,
    offering,
    institution,
  });

  const cleanYear = clampInt(academicYear.year, FIELD_LIMITS.yearMin, FIELD_LIMITS.yearMax, INITIAL_BOOTSTRAP_YEAR);
  const enrollmentId = buildEnrollmentDocId(student.id, cleanYear);

  // Prevent duplicating an active enrollment of the same student in the same cycle
  try {
    const existingSnap = await getDoc(doc(db, 'enrollments', enrollmentId));
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Partial<Enrollment>;
      if (existingData.status !== 'Baja') {
        throw new Error(
          `El alumno ya registra una inscripción activa en el ciclo lectivo ${cleanYear} (${existingData.courseName || ''} "${existingData.division || ''}", Turno ${formatShiftLabel(existingData.shift)}). Editá esa inscripción en lugar de duplicarla.`
        );
      }
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('ya registra una inscripción activa')) {
      throw error;
    }
  }

  const actorUid = auth.currentUser?.uid || actor.uid;
  const enrollmentSeq = institution.nextEnrollmentSeq || 1;
  const enrollmentNumber =
    presetEnrollmentNumber && presetEnrollmentNumber.trim().length > 0
      ? clampString(presetEnrollmentNumber, FIELD_LIMITS.enrollmentNumber)
      : formatEnrollmentNumber(cleanYear, enrollmentSeq);
  const cleanStudent = sanitizeStudentFields(updatedStudentInput);
  const cleanOffering = sanitizeOfferingSnapshot(offering, validatedShift);
  const actorName = getActorDisplayName(actor);
  const cleanType = sanitizeEnrollmentType(enrollmentInput.enrollmentType);
  const cleanStatus = sanitizeEnrollmentStatus(enrollmentInput.status);

  // Step 1: Update student profile fields
  try {
    await updateDoc(doc(db, 'students', student.id), {
      ...cleanStudent,
      updatedByUid: actorUid,
      updatedByName: actorName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `students/${student.id}`);
  }

  // Step 2: Create the new cycle enrollment document
  try {
    await setDoc(doc(db, 'enrollments', enrollmentId), {
      institutionId: institution.id,
      ownerId: actorUid,
      enrollmentNumber,
      studentId: student.id,
      studentPermanentCode: student.permanentCode,
      academicYearDocId: academicYear.id,
      year: cleanYear,
      ...cleanOffering,
      enrollmentType: cleanType,
      status: cleanStatus,
      enrollmentDate: clampString(enrollmentInput.enrollmentDate, FIELD_LIMITS.date),
      docDni: Boolean(enrollmentInput.docDni),
      docBirthCert: Boolean(enrollmentInput.docBirthCert),
      docSchoolCert: Boolean(enrollmentInput.docSchoolCert),
      docMedical: Boolean(enrollmentInput.docMedical),
      docCuil: Boolean(enrollmentInput.docCuil),
      docPhoto: Boolean(enrollmentInput.docPhoto),
      isRepeater: Boolean(enrollmentInput.isRepeater || cleanType === 'Repitente'),
      observations: clampString(enrollmentInput.observations, FIELD_LIMITS.observations),
      studentDni: cleanStudent.dni,
      studentLastName: cleanStudent.lastName,
      studentFirstName: cleanStudent.firstName,
      snapshotAddress: cleanStudent.address,
      snapshotLocality: cleanStudent.locality,
      snapshotPhone: cleanStudent.phone,
      snapshotGuardianName: cleanStudent.guardianName,
      snapshotGuardianRelation: cleanStudent.guardianRelation,
      snapshotGuardianDni: cleanStudent.guardianDni,
      snapshotGuardianPhone: cleanStudent.guardianPhone,
      createdByUid: actorUid,
      createdByName: actorName,
      updatedByUid: actorUid,
      updatedByName: actorName,
      lastModificationType: 'Creación' as ModificationType,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `enrollments/${enrollmentId}`);
  }

  // Step 3: Increment enrollment sequence counter independently (non-blocking)
  try {
    await updateDoc(doc(db, 'institutions', institution.id), {
      nextEnrollmentSeq: clampInt(enrollmentSeq + 1, 1, 9999999, 2),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('No se pudo actualizar el contador de inscripciones de la institución:', error);
  }

  await recordAuditLog({
    institutionId: institution.id,
    actionType: 'CREACION_INSCRIPCION',
    entityType: 'inscripcion',
    entityId: enrollmentId,
    entityLabel: `${cleanStudent.lastName}, ${cleanStudent.firstName} (${enrollmentNumber})`,
    summary: `Reinscripción anual en ${cleanOffering.courseName} "${cleanOffering.division}" · Turno ${cleanOffering.shift} (${cleanYear}) · Legajo ${student.permanentCode}.`,
    actor: { ...actor, uid: actorUid },
  });

  return { enrollmentId, enrollmentNumber };
}

export async function updateStudentProfile(
  studentId: string,
  institutionId: string,
  input: StudentFormInput,
  actor: AppUser
): Promise<void> {
  const path = `students/${studentId}`;
  const cleanStudent = sanitizeStudentFields(input);
  const actorName = getActorDisplayName(actor);
  try {
    await updateDoc(doc(db, 'students', studentId), {
      ...cleanStudent,
      updatedByUid: actor.uid,
      updatedByName: actorName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  await recordAuditLog({
    institutionId,
    actionType: 'MODIFICACION_INSCRIPCION',
    entityType: 'alumno',
    entityId: studentId,
    entityLabel: `${cleanStudent.lastName}, ${cleanStudent.firstName}`,
    summary: `Actualización de datos personales/familiares en el legajo del alumno.`,
    actor,
  });
}

export async function updateEnrollmentPlacement(params: {
  institution?: Institution;
  existing: Enrollment;
  offering: CourseOffering;
  enrollmentInput: EnrollmentFormInput;
  updatedStudentInput?: StudentFormInput;
  actor: AppUser;
}): Promise<void> {
  const { institution, existing, offering, enrollmentInput, updatedStudentInput, actor } = params;
  const path = `enrollments/${existing.id}`;

  const validatedShift = validateAndResolveEnrollmentShift({
    requestedShift: enrollmentInput.shift,
    offering,
    institution,
    allowInactiveIfUnchanged: existing.shift,
  });

  const cleanOffering = sanitizeOfferingSnapshot(offering, validatedShift);
  const actorName = getActorDisplayName(actor);
  const cleanType = sanitizeEnrollmentType(enrollmentInput.enrollmentType);
  const cleanStatus = sanitizeEnrollmentStatus(enrollmentInput.status);

  const courseChanged =
    existing.offeringId !== cleanOffering.offeringId ||
    (existing.shift || '').trim().toLowerCase() !== cleanOffering.shift.toLowerCase();
  const becameBaja = existing.status !== 'Baja' && cleanStatus === 'Baja';
  const statusChanged = existing.status !== cleanStatus;

  let modType: ModificationType = 'Modificación de datos';
  let auditAction: AuditActionType = 'MODIFICACION_INSCRIPCION';

  if (becameBaja) {
    modType = 'Baja lógica';
    auditAction = 'BAJA_INSCRIPCION';
  } else if (courseChanged) {
    modType = 'Cambio de curso';
    auditAction = 'CAMBIO_CURSO';
  } else if (statusChanged) {
    modType = 'Cambio de estado';
    auditAction = 'MODIFICACION_INSCRIPCION';
  }

  const updatePayload: Record<string, unknown> = {
    ...cleanOffering,
    enrollmentType: cleanType,
    status: cleanStatus,
    enrollmentDate: clampString(enrollmentInput.enrollmentDate, FIELD_LIMITS.date),
    docDni: Boolean(enrollmentInput.docDni),
    docBirthCert: Boolean(enrollmentInput.docBirthCert),
    docSchoolCert: Boolean(enrollmentInput.docSchoolCert),
    docMedical: Boolean(enrollmentInput.docMedical),
    docCuil: Boolean(enrollmentInput.docCuil),
    docPhoto: Boolean(enrollmentInput.docPhoto),
    isRepeater: Boolean(enrollmentInput.isRepeater || cleanType === 'Repitente'),
    observations: clampString(enrollmentInput.observations, FIELD_LIMITS.observations),
    updatedByUid: actor.uid,
    updatedByName: actorName,
    lastModificationType: modType,
    updatedAt: serverTimestamp(),
  };

  if (updatedStudentInput) {
    const clean = sanitizeStudentFields(updatedStudentInput);
    updatePayload.studentDni = clean.dni;
    updatePayload.studentLastName = clean.lastName;
    updatePayload.studentFirstName = clean.firstName;
    updatePayload.snapshotAddress = clean.address;
    updatePayload.snapshotLocality = clean.locality;
    updatePayload.snapshotPhone = clean.phone;
    updatePayload.snapshotGuardianName = clean.guardianName;
    updatePayload.snapshotGuardianRelation = clean.guardianRelation;
    updatePayload.snapshotGuardianDni = clean.guardianDni;
    updatePayload.snapshotGuardianPhone = clean.guardianPhone;
  }

  try {
    await updateDoc(doc(db, 'enrollments', existing.id), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  const changeDetail = courseChanged
    ? `Cambio de ubicación: ${existing.courseName} "${existing.division}" (${formatShiftLabel(existing.shift)}) → ${cleanOffering.courseName} "${cleanOffering.division}" (${cleanOffering.shift}).`
    : becameBaja
      ? `Baja lógica de inscripción (${existing.year}).`
      : statusChanged
        ? `Cambio de estado: ${existing.status} → ${cleanStatus}.`
        : `Actualización de documentación u observaciones (${existing.year}).`;

  await recordAuditLog({
    institutionId: existing.institutionId,
    actionType: auditAction,
    entityType: 'inscripcion',
    entityId: existing.id,
    entityLabel: `${existing.studentLastName}, ${existing.studentFirstName} (${existing.enrollmentNumber || existing.studentPermanentCode})`,
    summary: changeDetail,
    actor,
  });
}

/**
 * Authorized transfer of a student and enrollment to another institution (General Admin only).
 */
export async function transferEnrollmentToInstitution(params: {
  enrollment: Enrollment;
  sourceInstitution: Institution;
  targetInstitution: Institution;
  targetYear: AcademicYear;
  targetOffering: CourseOffering;
  actor: AppUser;
}): Promise<void> {
  const { enrollment, sourceInstitution, targetInstitution, targetYear, targetOffering, actor } = params;
  const validatedShift = validateAndResolveEnrollmentShift({
    requestedShift: targetOffering.shift,
    offering: targetOffering,
    institution: targetInstitution,
  });
  const cleanOffering = sanitizeOfferingSnapshot(targetOffering, validatedShift);
  const actorName = getActorDisplayName(actor);
  const batch = writeBatch(db);

  batch.update(doc(db, 'students', enrollment.studentId), {
    institutionId: targetInstitution.id,
    updatedByUid: actor.uid,
    updatedByName: actorName,
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'enrollments', enrollment.id), {
    institutionId: targetInstitution.id,
    academicYearDocId: targetYear.id,
    ...cleanOffering,
    enrollmentType: 'Pase',
    updatedByUid: actor.uid,
    updatedByName: actorName,
    lastModificationType: 'Cambio de institución' as ModificationType,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `enrollments/${enrollment.id}`);
  }

  const label = `${enrollment.studentLastName}, ${enrollment.studentFirstName} (${enrollment.enrollmentNumber || enrollment.studentPermanentCode})`;
  const summary = `Pase institucional: ${sourceInstitution.officialName} → ${targetInstitution.officialName} (${targetOffering.courseName} "${targetOffering.division}", Turno ${cleanOffering.shift}, ${targetYear.year}).`;

  await Promise.all([
    recordAuditLog({
      institutionId: sourceInstitution.id,
      actionType: 'CAMBIO_INSTITUCION',
      entityType: 'inscripcion',
      entityId: enrollment.id,
      entityLabel: label,
      summary,
      actor,
    }),
    recordAuditLog({
      institutionId: targetInstitution.id,
      actionType: 'CAMBIO_INSTITUCION',
      entityType: 'inscripcion',
      entityId: enrollment.id,
      entityLabel: label,
      summary,
      actor,
    }),
  ]);
}

export async function deleteEnrollment(enrollment: Enrollment, actor: AppUser): Promise<void> {
  const path = `enrollments/${enrollment.id}`;
  try {
    await deleteDoc(doc(db, 'enrollments', enrollment.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }

  await recordAuditLog({
    institutionId: enrollment.institutionId,
    actionType: 'BAJA_INSCRIPCION',
    entityType: 'inscripcion',
    entityId: enrollment.id,
    entityLabel: `${enrollment.studentLastName}, ${enrollment.studentFirstName} (${enrollment.enrollmentNumber || enrollment.studentPermanentCode})`,
    summary: `Eliminación definitiva de inscripción del ciclo ${enrollment.year} (${enrollment.courseName} "${enrollment.division}").`,
    actor,
  });
}

// ============================================================================
// USER & INVITE MANAGEMENT (RBAC)
// ============================================================================

export async function loadUsersAndInvites(
  actor: AppUser,
  institutionId: string
): Promise<{ users: AppUser[]; invites: UserInvite[] }> {
  const isGeneral = actor.role === 'ADMINISTRADOR_GENERAL';

  let users: AppUser[] = [];
  try {
    const q = isGeneral
      ? query(collection(db, 'users'), limit(300))
      : query(collection(db, 'users'), where('institutionId', '==', institutionId), limit(200));
    const snap = await getDocs(q);
    users = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AppUser, 'id'>) }))
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }

  let invites: UserInvite[] = [];
  try {
    const q = isGeneral
      ? query(collection(db, 'userInvites'), limit(300))
      : query(collection(db, 'userInvites'), where('institutionId', '==', institutionId), limit(200));
    const snap = await getDocs(q);
    invites = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<UserInvite, 'id'>) }))
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'userInvites');
  }

  return { users, invites };
}

export async function createOrUpdateUserInvite(params: {
  email: string;
  fullName: string;
  username: string;
  jobTitle: string;
  institutionId: string;
  role: UserRole;
  status: AccountStatus;
  permissions: UserPermissions;
  actor: AppUser;
}): Promise<string> {
  const cleanEmail = clampString(params.email.toLowerCase(), FIELD_LIMITS.email);
  const inviteId = buildInviteDocId(cleanEmail);
  const existingSnap = await getDoc(doc(db, 'userInvites', inviteId)).catch(() => null);

  const safeRole =
    params.actor.role !== 'ADMINISTRADOR_GENERAL' && params.role === 'ADMINISTRADOR_GENERAL'
      ? 'ADMINISTRADOR_INSTITUCIONAL'
      : params.role;

  const fullName = clampString(params.fullName, FIELD_LIMITS.name) || cleanEmail.split('@')[0];
  const username =
    clampString(params.username, FIELD_LIMITS.username).replace(/[^a-zA-Z0-9._-]/g, '') ||
    cleanEmail.split('@')[0].slice(0, 40);

  if (existingSnap && existingSnap.exists()) {
    try {
      await updateDoc(doc(db, 'userInvites', inviteId), {
        fullName,
        username,
        jobTitle: clampString(params.jobTitle, FIELD_LIMITS.jobTitle),
        institutionId: params.actor.role === 'ADMINISTRADOR_GENERAL' ? params.institutionId : params.actor.institutionId,
        role: safeRole,
        status: params.status,
        permissions: sanitizePermissions(params.permissions, safeRole),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `userInvites/${inviteId}`);
    }
  } else {
    try {
      await setDoc(doc(db, 'userInvites', inviteId), {
        email: cleanEmail,
        fullName,
        username,
        jobTitle: clampString(params.jobTitle, FIELD_LIMITS.jobTitle),
        institutionId: params.actor.role === 'ADMINISTRADOR_GENERAL' ? params.institutionId : params.actor.institutionId,
        role: safeRole,
        status: params.status,
        permissions: sanitizePermissions(params.permissions, safeRole),
        invitedByUid: params.actor.uid,
        invitedByName: params.actor.fullName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `userInvites/${inviteId}`);
    }
  }

  await recordAuditLog({
    institutionId: params.institutionId,
    actionType: 'GESTION_USUARIOS',
    entityType: 'invitacion_usuario',
    entityId: inviteId,
    entityLabel: `${fullName} (${cleanEmail})`,
    summary: `Habilitación/actualización de acceso para ${cleanEmail} · Rol: ${safeRole} · Estado: ${params.status}.`,
    actor: params.actor,
  });

  return inviteId;
}

export async function updateAppUser(params: {
  targetUser: AppUser;
  fullName: string;
  username: string;
  jobTitle: string;
  institutionId: string;
  role: UserRole;
  status: AccountStatus;
  permissions: UserPermissions;
  actor: AppUser;
}): Promise<void> {
  const { targetUser, actor } = params;
  const isGeneral = actor.role === 'ADMINISTRADOR_GENERAL';
  const safeRole = !isGeneral && params.role === 'ADMINISTRADOR_GENERAL' ? targetUser.role : params.role;

  const updateData: Record<string, unknown> = {
    fullName: clampString(params.fullName, FIELD_LIMITS.name) || targetUser.fullName,
    username: clampString(params.username, FIELD_LIMITS.username) || targetUser.username,
    jobTitle: clampString(params.jobTitle, FIELD_LIMITS.jobTitle),
    role: safeRole,
    status: params.status,
    permissions: sanitizePermissions(params.permissions, safeRole),
    updatedAt: serverTimestamp(),
  };

  if (isGeneral) {
    updateData.institutionId = params.institutionId;
  }

  try {
    await updateDoc(doc(db, 'users', targetUser.uid), updateData);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
  }

  await recordAuditLog({
    institutionId: isGeneral ? params.institutionId : targetUser.institutionId,
    actionType: 'GESTION_USUARIOS',
    entityType: 'usuario',
    entityId: targetUser.uid,
    entityLabel: `${params.fullName} (${targetUser.email})`,
    summary: `Actualización de cuenta de usuario · Rol: ${safeRole} · Estado: ${params.status}.`,
    actor,
  });
}

export async function deleteUserInvite(invite: UserInvite, actor: AppUser): Promise<void> {
  try {
    await deleteDoc(doc(db, 'userInvites', invite.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `userInvites/${invite.id}`);
  }

  await recordAuditLog({
    institutionId: invite.institutionId,
    actionType: 'GESTION_USUARIOS',
    entityType: 'invitacion_usuario',
    entityId: invite.id,
    entityLabel: `${invite.fullName} (${invite.email})`,
    summary: `Revocación de acceso preautorizado para ${invite.email}.`,
    actor,
  });
}

// ============================================================================
// DOCUMENT GENERATION AUDIT LOGGING (PDF & EXCEL)
// ============================================================================

export async function logDocumentActivity(params: {
  institutionId: string;
  actionType: 'GENERACION_PDF' | 'EXPORTACION_EXCEL';
  entityLabel: string;
  summary: string;
  actor: AppUser;
  entityId?: string;
}): Promise<void> {
  await recordAuditLog({
    institutionId: params.institutionId,
    actionType: params.actionType,
    entityType: params.actionType === 'GENERACION_PDF' ? 'ficha_pdf' : 'exportacion_excel',
    entityId: params.entityId || makeDocId('doc'),
    entityLabel: params.entityLabel,
    summary: params.summary,
    actor: params.actor,
  });
}

// ============================================================================
// MULTI-YEAR SAMPLE DATA (Adapted to Active Institution & Level)
// ============================================================================

export async function loadSampleMultiYearDemo(params: {
  institution: Institution;
  actor: AppUser;
  baseYear: number;
  existingYears: AcademicYear[];
  existingOfferings: CourseOffering[];
}): Promise<void> {
  const { institution, actor, baseYear, existingYears, existingOfferings } = params;
  const nextYear = baseYear + 1;
  const baseYearDocId = buildAcademicYearDocId(institution.id, baseYear);
  const nextYearDocId = buildAcademicYearDocId(institution.id, nextYear);

  const batch = writeBatch(db);

  if (!existingYears.some((y) => y.year === baseYear)) {
    batch.set(doc(db, 'academicYears', baseYearDocId), {
      institutionId: institution.id,
      ownerId: actor.uid,
      year: baseYear,
      label: `Ciclo Lectivo ${baseYear}`,
      status: 'abierto' as YearStatus,
      notes: `Ciclo lectivo base (${institution.educationLevel}).`,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  if (!existingYears.some((y) => y.year === nextYear)) {
    batch.set(doc(db, 'academicYears', nextYearDocId), {
      institutionId: institution.id,
      ownerId: actor.uid,
      year: nextYear,
      label: `Ciclo Lectivo ${nextYear}`,
      status: 'planificacion' as YearStatus,
      notes: `Ciclo lectivo ${nextYear} con proyección de matrícula.`,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const levelTemplate = buildOfferingsTemplateForLevel(institution.educationLevel);
  const firstUnit = levelTemplate[0];
  const secondUnit = levelTemplate[1] || levelTemplate[0];
  const thirdUnit = levelTemplate[Math.min(2, levelTemplate.length - 1)];

  const findOff = (yr: number, name: string, div: string) =>
    existingOfferings.find((o) => o.year === yr && o.courseName === name && o.division === div);

  const ensureOffering = (
    yr: number,
    yrDocId: string,
    tpl: OfferingTemplateItem,
    divOverride?: string,
    shiftOverride?: SchoolShift
  ): CourseOffering => {
    const div = divOverride || tpl.division;
    const found = findOff(yr, tpl.courseName, div);
    if (found) return found;
    const id = makeDocId(`demo_off_${yr}_${tpl.courseOrder}`);
    const off: CourseOffering = {
      id,
      institutionId: institution.id,
      ownerId: actor.uid,
      academicYearDocId: yrDocId,
      year: yr,
      courseOrder: tpl.courseOrder,
      courseName: tpl.courseName,
      division: div,
      cycle: tpl.cycle,
      orientation: tpl.orientation,
      shift: shiftOverride || tpl.shift,
      capacity: tpl.capacity,
      active: true,
    };
    batch.set(doc(db, 'courseOfferings', id), {
      institutionId: institution.id,
      ownerId: actor.uid,
      academicYearDocId: yrDocId,
      year: yr,
      courseOrder: tpl.courseOrder,
      courseName: tpl.courseName,
      division: div,
      cycle: tpl.cycle,
      orientation: tpl.orientation,
      shift: shiftOverride || tpl.shift,
      capacity: tpl.capacity,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return off;
  };

  const offBase1 = ensureOffering(baseYear, baseYearDocId, firstUnit, 'A');
  const offBase2 = ensureOffering(baseYear, baseYearDocId, secondUnit, 'A');
  const offNext1B = ensureOffering(nextYear, nextYearDocId, firstUnit, 'B', 'Tarde');
  const offNext2 = ensureOffering(nextYear, nextYearDocId, secondUnit, 'A');
  const offNext3 = ensureOffering(nextYear, nextYearDocId, thirdUnit, 'A');

  const locality = institution.locality || 'San Miguel de Tucumán';

  const sampleStudents = [
    {
      dni: '50142890',
      lastName: 'Paz',
      firstName: 'Valentina',
      birthDate: '2014-05-12',
      gender: 'Femenino',
      address: 'Ruta Prov. 321 Km 8',
      locality,
      phone: '381-5401122',
      guardianName: 'María Elena Paz',
      guardianRelation: 'Madre',
      guardianDni: '31456789',
      guardianPhone: '381-5401122',
      originSchool: 'Establecimiento de procedencia N.º 142',
      firstOff: offBase1,
      secondOff: offNext2,
      secondAddress: 'B.º San Cayetano Mza C Casa 4',
      extendedInfo: {
        ...createEmptyExtendedInfo(),
        birthPlace: 'San Miguel de Tucumán, Tucumán',
        hasHealthInsurance: 'si' as YesNoUnknown,
        distanceToSchool: '1 a 3 km',
        transportMode: 'Colectivo',
        hasSiblingsInSchool: 'si' as YesNoUnknown,
        siblingsDetail: 'Santiago Paz',
        guardianEmail: 'maria.paz@ejemplo.com',
        mother: {
          fullName: 'María Elena Paz',
          dni: '31456789',
          birthDate: '1985-08-14',
          phone: '381-5401122',
          address: `B.º San Cayetano Mza C Casa 4, ${locality}`,
          education: 'Secundaria completa',
          occupation: 'Empleada de comercio',
          employmentStatus: 'En relación de dependencia',
          socialPlan: 'no' as YesNoUnknown,
          socialPlanDetail: '',
          auh: 'si' as YesNoUnknown,
        },
        father: {
          fullName: 'José Luis Paz',
          dni: '30112233',
          birthDate: '1983-02-20',
          phone: '381-5408899',
          address: `B.º San Cayetano Mza C Casa 4, ${locality}`,
          education: 'Secundaria incompleta',
          occupation: 'Trabajador rural',
          employmentStatus: 'Cuenta propia',
          socialPlan: 'no' as YesNoUnknown,
          socialPlanDetail: '',
          auh: 'no' as YesNoUnknown,
        },
      },
    },
    {
      dni: '49883120',
      lastName: 'Romano',
      firstName: 'Thiago Nicolás',
      birthDate: '2011-09-23',
      gender: 'Masculino',
      address: 'Calle Principal s/n',
      locality,
      phone: '381-6123344',
      guardianName: 'Carlos Alberto Romano',
      guardianRelation: 'Padre',
      guardianDni: '29341200',
      guardianPhone: '381-6123344',
      originSchool: institution.officialName,
      firstOff: offBase2,
      secondOff: offNext3,
      secondAddress: 'Calle Principal s/n',
      extendedInfo: {
        ...createEmptyExtendedInfo(),
        birthPlace: 'Banda del Río Salí, Tucumán',
        hasHealthInsurance: 'si' as YesNoUnknown,
        distanceToSchool: 'Menos de 1 km',
        transportMode: 'A pie',
        hasSiblingsInSchool: 'no' as YesNoUnknown,
        siblingsDetail: '',
        guardianEmail: 'carlos.romano@ejemplo.com',
        mother: {
          fullName: 'Silvia Beatriz Juárez',
          dni: '30998877',
          birthDate: '1984-11-03',
          phone: '381-6123345',
          address: `Calle Principal s/n, ${locality}`,
          education: 'Terciario / Universitario',
          occupation: 'Docente',
          employmentStatus: 'En relación de dependencia',
          socialPlan: 'no' as YesNoUnknown,
          socialPlanDetail: '',
          auh: 'no' as YesNoUnknown,
        },
        father: {
          fullName: 'Carlos Alberto Romano',
          dni: '29341200',
          birthDate: '1982-04-17',
          phone: '381-6123344',
          address: `Calle Principal s/n, ${locality}`,
          education: 'Secundaria completa',
          occupation: 'Electricista',
          employmentStatus: 'Cuenta propia',
          socialPlan: 'no' as YesNoUnknown,
          socialPlanDetail: '',
          auh: 'no' as YesNoUnknown,
        },
      },
    },
    {
      dni: '51204511',
      lastName: 'Díaz',
      firstName: 'Mateo Benjamín',
      birthDate: '2015-03-19',
      gender: 'Masculino',
      address: 'Camino Vecinal Norte',
      locality,
      phone: '381-5890011',
      guardianName: 'Laura Verónica Díaz',
      guardianRelation: 'Madre',
      guardianDni: '33987654',
      guardianPhone: '381-5890011',
      originSchool: 'Establecimiento previo',
      firstOff: null,
      secondOff: offNext1B,
      secondAddress: 'Camino Vecinal Norte',
      extendedInfo: {
        ...createEmptyExtendedInfo(),
        birthPlace: 'San Miguel de Tucumán, Tucumán',
        hasHealthInsurance: 'no' as YesNoUnknown,
        distanceToSchool: '3 a 5 km',
        transportMode: 'Bicicleta',
        hasSiblingsInSchool: 'no' as YesNoUnknown,
        siblingsDetail: '',
        guardianEmail: '',
        mother: {
          fullName: 'Laura Verónica Díaz',
          dni: '33987654',
          birthDate: '1989-07-28',
          phone: '381-5890011',
          address: `Camino Vecinal Norte, ${locality}`,
          education: 'Primaria completa',
          occupation: 'Ama de casa',
          employmentStatus: 'Ama de casa',
          socialPlan: 'si' as YesNoUnknown,
          socialPlanDetail: 'Tarjeta Alimentar',
          auh: 'si' as YesNoUnknown,
        },
        father: {
          fullName: 'Roberto Fabián Díaz',
          dni: '32445566',
          birthDate: '1987-01-10',
          phone: '381-5890099',
          address: `Camino Vecinal Norte, ${locality}`,
          education: 'Primaria completa',
          occupation: 'Albañil',
          employmentStatus: 'Informal / Changas',
          socialPlan: 'no' as YesNoUnknown,
          socialPlanDetail: '',
          auh: 'no' as YesNoUnknown,
        },
      },
    },
  ];

  const actorUid = auth.currentUser?.uid || actor.uid;
  const actorName = getActorDisplayName(actor);

  // Commit Phase 1 (academicYears + courseOfferings) before students/enrollments
  // so Firestore's 20-lookup per-batch limit is never exceeded.
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'courseOfferings');
  }

  let stuSeq = institution.nextStudentNumber || 1;
  let enrSeq = institution.nextEnrollmentSeq || 1;
  const studentsBatch = writeBatch(db);
  const enrollmentEntries: Array<{ id: string; payload: Record<string, unknown> }> = [];

  for (const s of sampleStudents) {
    const stuId = makeDocId('stu');
    const code = formatPermanentCode(stuSeq++);

    studentsBatch.set(doc(db, 'students', stuId), {
      institutionId: institution.id,
      ownerId: actorUid,
      permanentCode: code,
      dni: s.dni,
      lastName: s.lastName,
      firstName: s.firstName,
      birthDate: s.birthDate,
      gender: s.gender,
      nationality: 'Argentina',
      address: s.secondAddress,
      locality: s.locality,
      phone: s.phone,
      email: s.extendedInfo.guardianEmail,
      guardianName: s.guardianName,
      guardianRelation: s.guardianRelation,
      guardianDni: s.guardianDni,
      guardianPhone: s.guardianPhone,
      guardianAltPhone: '',
      healthInsurance: s.extendedInfo.hasHealthInsurance === 'si' ? 'Subsidio de Salud' : '',
      medicalNotes: '',
      originSchool: s.originSchool,
      extendedInfo: s.extendedInfo,
      createdByUid: actorUid,
      createdByName: actorName,
      updatedByUid: actorUid,
      updatedByName: actorName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (s.firstOff) {
      const enrId1 = buildEnrollmentDocId(stuId, baseYear);
      enrollmentEntries.push({
        id: enrId1,
        payload: {
          institutionId: institution.id,
          ownerId: actorUid,
          enrollmentNumber: formatEnrollmentNumber(baseYear, enrSeq++),
          studentId: stuId,
          studentPermanentCode: code,
          academicYearDocId: baseYearDocId,
          year: baseYear,
          offeringId: s.firstOff.id,
          courseOrder: s.firstOff.courseOrder,
          courseName: s.firstOff.courseName,
          division: s.firstOff.division,
          cycle: s.firstOff.cycle,
          orientation: s.firstOff.orientation,
          shift: s.firstOff.shift,
          enrollmentType: 'Ingresante',
          status: 'Confirmada',
          enrollmentDate: `${baseYear}-02-18`,
          docDni: true,
          docBirthCert: true,
          docSchoolCert: true,
          docMedical: true,
          docCuil: true,
          docPhoto: true,
          isRepeater: false,
          observations: 'Registro histórico de ejemplo.',
          studentDni: s.dni,
          studentLastName: s.lastName,
          studentFirstName: s.firstName,
          snapshotAddress: s.address,
          snapshotLocality: s.locality,
          snapshotPhone: s.phone,
          snapshotGuardianName: s.guardianName,
          snapshotGuardianRelation: s.guardianRelation,
          snapshotGuardianDni: s.guardianDni,
          snapshotGuardianPhone: s.guardianPhone,
          createdByUid: actorUid,
          createdByName: actorName,
          updatedByUid: actorUid,
          updatedByName: actorName,
          lastModificationType: 'Creación' as ModificationType,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
    }

    const enrId2 = buildEnrollmentDocId(stuId, nextYear);
    enrollmentEntries.push({
      id: enrId2,
      payload: {
        institutionId: institution.id,
        ownerId: actorUid,
        enrollmentNumber: formatEnrollmentNumber(nextYear, enrSeq++),
        studentId: stuId,
        studentPermanentCode: code,
        academicYearDocId: nextYearDocId,
        year: nextYear,
        offeringId: s.secondOff.id,
        courseOrder: s.secondOff.courseOrder,
        courseName: s.secondOff.courseName,
        division: s.secondOff.division,
        cycle: s.secondOff.cycle,
        orientation: s.secondOff.orientation,
        shift: s.secondOff.shift,
        enrollmentType: s.firstOff ? 'Reinscripción' : 'Ingresante',
        status: s.firstOff ? 'Confirmada' : 'Pendiente',
        enrollmentDate: `${nextYear}-02-15`,
        docDni: true,
        docBirthCert: true,
        docSchoolCert: Boolean(s.firstOff),
        docMedical: Boolean(s.firstOff),
        docCuil: true,
        docPhoto: Boolean(s.firstOff),
        isRepeater: false,
        observations: s.firstOff
          ? 'Reinscripción anual con datos actualizados.'
          : 'Ingresante en nueva división.',
        studentDni: s.dni,
        studentLastName: s.lastName,
        studentFirstName: s.firstName,
        snapshotAddress: s.secondAddress,
        snapshotLocality: s.locality,
        snapshotPhone: s.phone,
        snapshotGuardianName: s.guardianName,
        snapshotGuardianRelation: s.guardianRelation,
        snapshotGuardianDni: s.guardianDni,
        snapshotGuardianPhone: s.guardianPhone,
        createdByUid: actorUid,
        createdByName: actorName,
        updatedByUid: actorUid,
        updatedByName: actorName,
        lastModificationType: 'Creación' as ModificationType,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    });
  }

  // Commit Phase 2: students
  try {
    await studentsBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'students');
  }

  // Commit Phase 3: enrollments in small batches (<= 3 per batch, well under 20-lookup ceiling)
  for (let i = 0; i < enrollmentEntries.length; i += 3) {
    const chunk = enrollmentEntries.slice(i, i + 3);
    const enrBatch = writeBatch(db);
    for (const item of chunk) {
      enrBatch.set(doc(db, 'enrollments', item.id), item.payload);
    }
    try {
      await enrBatch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `enrollments/${chunk[0].id}`);
    }
  }

  // Commit Phase 4: update institutional counters
  try {
    await updateDoc(doc(db, 'institutions', institution.id), {
      nextStudentNumber: clampInt(stuSeq, 1, 9999999, 2),
      nextEnrollmentSeq: clampInt(enrSeq, 1, 9999999, 2),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('No se pudieron actualizar los contadores tras la carga de ejemplo:', error);
  }

  await recordAuditLog({
    institutionId: institution.id,
    actionType: 'CREACION_INSCRIPCION',
    entityType: 'lote_ejemplo',
    entityId: `${baseYear}_${nextYear}`,
    entityLabel: `Datos de ejemplo ${baseYear}–${nextYear}`,
    summary: `Carga de 3 legajos y 5 inscripciones multianuales de demostración para ${institution.officialName}.`,
    actor: { ...actor, uid: actorUid },
  });
}

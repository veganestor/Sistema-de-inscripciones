import type { User as FirebaseUser } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import {
  buildSyncMetaKey,
  extractTimestampMs,
  getCachedInstitutions,
  getCachedUserProfile,
  hydrateFromIndexedDB,
  makeOfflineTimestamp,
  offlineDb,
  saveCachedInstitutions,
  saveCachedUserProfile,
  serializeForIndexedDB,
  type TucumanSchoolOfflineDB,
} from '../lib/offlineDb';
import {
  buildEnrollmentDocId,
  createNewStudentAndEnrollment,
  deleteEnrollment,
  formatEnrollmentNumber,
  formatPermanentCode,
  getActorDisplayName,
  loadInstitutionsForUser,
  loadInstitutionWorkspace,
  makeDocId,
  reenrollExistingStudent,
  resolveAuthenticatedSession,
  sanitizeEnrollmentStatus,
  sanitizeEnrollmentType,
  sanitizeOfferingSnapshot,
  sanitizeStudentFields,
  updateEnrollmentPlacement,
  updateStudentProfile,
  validateAndResolveEnrollmentShift,
  type SessionResolution,
  type WorkspaceSnapshot,
} from './schoolService';
import {
  createEmptyExtendedInfo,
  type AcademicYear,
  type AppUser,
  type CourseOffering,
  type Enrollment,
  type EnrollmentFormInput,
  type Institution,
  type Student,
  type StudentFormInput,
} from '../types/school';
import type {
  ConflictData,
  ConflictDiffField,
  CreateStudentAndEnrollmentQueuePayload,
  DeleteEnrollmentQueuePayload,
  HybridMutationOutcome,
  RecordSyncStatus,
  ReenrollStudentQueuePayload,
  SyncBatchResult,
  SyncQueueItem,
  SyncSummary,
  UpdateEnrollmentQueuePayload,
  UpdateStudentQueuePayload,
} from '../types/offline';

// ============================================================================
// CONNECTIVITY & ERROR CLASSIFICATION (NEVER MASK PERMISSION DENIALS)
// ============================================================================

export function isBrowserOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

export function extractRawErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') return code;
  }
  const msg = error instanceof Error ? error.message : String(error ?? '');
  if (/permission[-_]denied|Missing or insufficient permissions/i.test(msg)) {
    return 'permission-denied';
  }
  if (/unavailable|offline|Failed to fetch|NetworkError|network-request-failed/i.test(msg)) {
    return 'unavailable';
  }
  return 'unknown';
}

export function isPermissionDeniedError(error: unknown): boolean {
  const code = extractRawErrorCode(error).toLowerCase();
  if (code.includes('permission-denied') || code.includes('permission_denied')) {
    return true;
  }
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return /permission[-_\s]denied|Missing or insufficient permissions/i.test(msg);
}

export function isNetworkOrOfflineError(error: unknown, onlineOverride?: boolean): boolean {
  // CRITICAL: Never classify a Firestore Security Rules rejection as a network/offline error!
  if (isPermissionDeniedError(error)) return false;
  if (onlineOverride === false) return true;
  if (onlineOverride === undefined && !isBrowserOnline()) return true;

  const code = extractRawErrorCode(error).toLowerCase();
  if (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'network-request-failed' ||
    code === 'auth/network-request-failed'
  ) {
    return true;
  }

  const msg = error instanceof Error ? error.message : String(error ?? '');
  return /client is offline|offline|failed to fetch|networkerror|network request failed|could not reach cloud firestore|unavailable/i.test(
    msg
  );
}

export function formatSyncErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? 'Error desconocido');
  // Parse structured JSON thrown by handleFirestoreError so the UI shows the exact cause cleanly
  if (raw.trim().startsWith('{') && raw.trim().endsWith('}')) {
    try {
      const parsed = JSON.parse(raw) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (parsed.error) {
        const location = parsed.path ? ` (${parsed.operationType || 'write'} en ${parsed.path})` : '';
        return `${parsed.error}${location}`;
      }
    } catch {
      // Fall through to raw message
    }
  }
  return raw;
}

// ============================================================================
// REMOTE FIRESTORE ADAPTER (REAL FIREBASE BY DEFAULT; INJECTABLE FOR TESTS)
// ============================================================================

export interface RemoteSyncAdapter {
  isOnline: () => boolean;
  getAuthenticatedUid: () => string | null;
  getStudent: (studentId: string) => Promise<Student | null>;
  getEnrollment: (enrollmentId: string) => Promise<Enrollment | null>;
  createStudentAndEnrollment: (params: {
    institution: Institution;
    actor: AppUser;
    academicYear: AcademicYear;
    offering: CourseOffering;
    studentInput: StudentFormInput;
    enrollmentInput: EnrollmentFormInput;
    presetStudentId: string;
    presetPermanentCode: string;
    presetEnrollmentNumber: string;
    skipIfStudentExists?: boolean;
  }) => Promise<{ studentId: string; enrollmentId: string; permanentCode: string; enrollmentNumber: string }>;
  reenrollStudent: (params: {
    institution: Institution;
    actor: AppUser;
    student: Student;
    updatedStudentInput: StudentFormInput;
    academicYear: AcademicYear;
    offering: CourseOffering;
    enrollmentInput: EnrollmentFormInput;
    presetEnrollmentNumber: string;
  }) => Promise<{ enrollmentId: string; enrollmentNumber: string }>;
  updateStudentProfile: (
    studentId: string,
    institutionId: string,
    input: StudentFormInput,
    actor: AppUser
  ) => Promise<void>;
  updateEnrollmentPlacement: (params: {
    institution?: Institution;
    existing: Enrollment;
    offering: CourseOffering;
    enrollmentInput: EnrollmentFormInput;
    updatedStudentInput?: StudentFormInput;
    actor: AppUser;
  }) => Promise<void>;
  deleteEnrollment: (enrollment: Enrollment, actor: AppUser) => Promise<void>;
}

export const defaultRemoteSyncAdapter: RemoteSyncAdapter = {
  isOnline: isBrowserOnline,
  getAuthenticatedUid: () => auth.currentUser?.uid ?? null,
  getStudent: async (studentId: string) => {
    const snap = await getDoc(doc(db, 'students', studentId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<Student, 'id'>) };
  },
  getEnrollment: async (enrollmentId: string) => {
    const snap = await getDoc(doc(db, 'enrollments', enrollmentId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<Enrollment, 'id'>) };
  },
  createStudentAndEnrollment: async (params) => createNewStudentAndEnrollment(params),
  reenrollStudent: async (params) => reenrollExistingStudent(params),
  updateStudentProfile: async (studentId, institutionId, input, actor) =>
    updateStudentProfile(studentId, institutionId, input, actor),
  updateEnrollmentPlacement: async (params) => updateEnrollmentPlacement(params),
  deleteEnrollment: async (enrollment, actor) => deleteEnrollment(enrollment, actor),
};

// ============================================================================
// RBAC AUTHORIZATION ENFORCEMENT (OFFLINE & ONLINE)
// ============================================================================

type MutationAction = 'create' | 'edit' | 'delete';

export function assertAuthorizedForMutation(
  actor: AppUser,
  institutionId: string,
  action: MutationAction
): void {
  if (!actor || actor.status !== 'active') {
    throw new Error('Tu cuenta no está activa para realizar modificaciones.');
  }

  const isGeneral = actor.role === 'ADMINISTRADOR_GENERAL';
  if (!isGeneral && actor.institutionId !== institutionId) {
    throw new Error('No tenés autorización sobre la institución seleccionada.');
  }

  if (isGeneral) return;

  if (action === 'create' && !actor.permissions.canCreateEnrollments) {
    throw new Error('Tu rol no posee permisos para registrar nuevas inscripciones.');
  }
  if (action === 'edit' && !actor.permissions.canEditEnrollments) {
    throw new Error('Tu rol solo permite consulta; no puede modificar inscripciones ni legajos.');
  }
  if (action === 'delete' && !actor.permissions.canDeleteEnrollments) {
    throw new Error('Tu rol no posee permisos para eliminar inscripciones.');
  }
}

// ============================================================================
// HYBRID SESSION, INSTITUTIONS & WORKSPACE LOADING
// ============================================================================

export async function resolveSessionHybrid(
  firebaseUser: FirebaseUser,
  dbInstance: TucumanSchoolOfflineDB = offlineDb
): Promise<{ resolution: SessionResolution; fromOfflineCache: boolean }> {
  if (isBrowserOnline()) {
    try {
      const res = await resolveAuthenticatedSession(firebaseUser);
      if (res.status === 'authorized') {
        await saveCachedUserProfile(res.user, dbInstance);
      }
      return { resolution: res, fromOfflineCache: false };
    } catch (error) {
      if (!isNetworkOrOfflineError(error)) {
        throw error;
      }
    }
  }

  // Offline fallback: load non-sensitive cached RBAC profile for this exact UID
  const cached = await getCachedUserProfile(firebaseUser.uid, dbInstance);
  if (!cached) {
    throw new Error(
      'Sin conexión a Internet y no existen credenciales institucionales sincronizadas previamente en este dispositivo. Conectate una vez para habilitar el modo offline.'
    );
  }
  if (cached.status !== 'active') {
    return { resolution: { status: 'inactive', user: cached }, fromOfflineCache: true };
  }
  return { resolution: { status: 'authorized', user: cached }, fromOfflineCache: true };
}

export async function loadInstitutionsHybrid(
  user: AppUser,
  dbInstance: TucumanSchoolOfflineDB = offlineDb
): Promise<{ institutions: Institution[]; fromOfflineCache: boolean }> {
  if (isBrowserOnline()) {
    try {
      const list = await loadInstitutionsForUser(user);
      await saveCachedInstitutions(user.uid, list, dbInstance);
      return { institutions: list, fromOfflineCache: false };
    } catch (error) {
      if (!isNetworkOrOfflineError(error)) {
        throw error;
      }
    }
  }

  const cached = await getCachedInstitutions(user.uid, dbInstance);
  return { institutions: cached, fromOfflineCache: true };
}

/**
 * Merges fresh cloud snapshot into IndexedDB WITHOUT ever overwriting or discarding
 * local records that have unsynced/pending/conflicted/error operations in `syncQueue`.
 */
export async function syncCloudSnapshotToLocalDb(
  ownerUid: string,
  institutionId: string,
  cloudSnapshot: WorkspaceSnapshot,
  dbInstance: TucumanSchoolOfflineDB = offlineDb
): Promise<void> {
  const nowIso = new Date().toISOString();

  await dbInstance.transaction(
    'rw',
    [
      dbInstance.academicYears,
      dbInstance.courseOfferings,
      dbInstance.students,
      dbInstance.enrollments,
      dbInstance.auditLogs,
      dbInstance.syncQueue,
      dbInstance.syncMeta,
    ],
    async () => {
      const unsyncedOps = (
        await dbInstance.syncQueue
          .where('[ownerUid+institutionId]')
          .equals([ownerUid, institutionId])
          .toArray()
      ).filter((op) => op.status !== 'synced');

      const protectedStudentIds = new Set<string>();
      const protectedEnrollmentIds = new Set<string>();

      for (const op of unsyncedOps) {
        if (op.studentId) protectedStudentIds.add(op.studentId);
        if (op.operationType !== 'UPDATE_STUDENT') {
          protectedEnrollmentIds.add(op.recordId);
        }
      }

      // Academic years & course offerings: replace cleanly for this (ownerUid, institutionId)
      await dbInstance.academicYears
        .where('[ownerUid+institutionId]')
        .equals([ownerUid, institutionId])
        .delete();
      if (cloudSnapshot.academicYears.length > 0) {
        await dbInstance.academicYears.bulkPut(
          cloudSnapshot.academicYears.map((ay) => ({
            ownerUid,
            id: ay.id,
            institutionId,
            year: ay.year,
            data: serializeForIndexedDB(ay),
          }))
        );
      }

      await dbInstance.courseOfferings
        .where('[ownerUid+institutionId]')
        .equals([ownerUid, institutionId])
        .delete();
      if (cloudSnapshot.offerings.length > 0) {
        await dbInstance.courseOfferings.bulkPut(
          cloudSnapshot.offerings.map((off) => ({
            ownerUid,
            id: off.id,
            institutionId,
            year: off.year,
            data: serializeForIndexedDB(off),
          }))
        );
      }

      // Students: keep protected local records untouched; sync all others from cloud
      const existingStudents = await dbInstance.students
        .where('[ownerUid+institutionId]')
        .equals([ownerUid, institutionId])
        .toArray();
      const cloudStudentIds = new Set(cloudSnapshot.students.map((s) => s.id));

      const studentKeysToDelete = existingStudents
        .filter((row) => !protectedStudentIds.has(row.id) && !cloudStudentIds.has(row.id))
        .map((row) => [row.ownerUid, row.id] as [string, string]);
      if (studentKeysToDelete.length > 0) {
        await dbInstance.students.bulkDelete(studentKeysToDelete);
      }

      const studentsToPut = cloudSnapshot.students
        .filter((s) => !protectedStudentIds.has(s.id))
        .map((s) => {
          const clean: Student = {
            ...s,
            syncStatus: 'synced',
            syncError: undefined,
            pendingOperationId: undefined,
          };
          return {
            ownerUid,
            id: s.id,
            institutionId,
            syncStatus: 'synced' as RecordSyncStatus,
            updatedAtMs: extractTimestampMs(s.updatedAt),
            data: serializeForIndexedDB(clean),
          };
        });
      if (studentsToPut.length > 0) {
        await dbInstance.students.bulkPut(studentsToPut);
      }

      // Enrollments: keep protected local records untouched; sync all others from cloud
      const existingEnrollments = await dbInstance.enrollments
        .where('[ownerUid+institutionId]')
        .equals([ownerUid, institutionId])
        .toArray();
      const cloudEnrollmentIds = new Set(cloudSnapshot.enrollments.map((e) => e.id));

      const enrollmentKeysToDelete = existingEnrollments
        .filter((row) => !protectedEnrollmentIds.has(row.id) && !cloudEnrollmentIds.has(row.id))
        .map((row) => [row.ownerUid, row.id] as [string, string]);
      if (enrollmentKeysToDelete.length > 0) {
        await dbInstance.enrollments.bulkDelete(enrollmentKeysToDelete);
      }

      const enrollmentsToPut = cloudSnapshot.enrollments
        .filter((e) => !protectedEnrollmentIds.has(e.id))
        .map((e) => {
          const clean: Enrollment = {
            ...e,
            syncStatus: 'synced',
            syncError: undefined,
            pendingOperationId: undefined,
          };
          return {
            ownerUid,
            id: e.id,
            institutionId,
            studentId: e.studentId,
            year: e.year,
            syncStatus: 'synced' as RecordSyncStatus,
            updatedAtMs: extractTimestampMs(e.updatedAt),
            data: serializeForIndexedDB(clean),
          };
        });
      if (enrollmentsToPut.length > 0) {
        await dbInstance.enrollments.bulkPut(enrollmentsToPut);
      }

      // Audit logs
      await dbInstance.auditLogs
        .where('[ownerUid+institutionId]')
        .equals([ownerUid, institutionId])
        .delete();
      if (cloudSnapshot.auditLogs.length > 0) {
        await dbInstance.auditLogs.bulkPut(
          cloudSnapshot.auditLogs.map((log) => ({
            ownerUid,
            id: log.id,
            institutionId,
            createdAtMs: extractTimestampMs(log.createdAt),
            data: serializeForIndexedDB(log),
          }))
        );
      }

      const metaKey = buildSyncMetaKey(ownerUid, institutionId);
      const existingMeta = await dbInstance.syncMeta.get(metaKey);
      await dbInstance.syncMeta.put({
        key: metaKey,
        ownerUid,
        institutionId,
        lastSyncAt: existingMeta?.lastSyncAt ?? nowIso,
        lastCloudRefreshAt: nowIso,
      });
    }
  );
}

/**
 * Reads the complete workspace for (ownerUid, institutionId) directly from IndexedDB,
 * annotating every Student and Enrollment with its live syncStatus & error/conflict metadata.
 */
export async function readLocalWorkspace(
  ownerUid: string,
  institutionId: string,
  dbInstance: TucumanSchoolOfflineDB = offlineDb
): Promise<WorkspaceSnapshot> {
  const [yearRows, offRows, studentRows, enrollmentRows, auditRows, queueItems] = await Promise.all([
    dbInstance.academicYears
      .where('[ownerUid+institutionId]')
      .equals([ownerUid, institutionId])
      .toArray(),
    dbInstance.courseOfferings
      .where('[ownerUid+institutionId]')
      .equals([ownerUid, institutionId])
      .toArray(),
    dbInstance.students
      .where('[ownerUid+institutionId]')
      .equals([ownerUid, institutionId])
      .toArray(),
    dbInstance.enrollments
      .where('[ownerUid+institutionId]')
      .equals([ownerUid, institutionId])
      .toArray(),
    dbInstance.auditLogs
      .where('[ownerUid+institutionId]')
      .equals([ownerUid, institutionId])
      .toArray(),
    dbInstance.syncQueue
      .where('[ownerUid+institutionId]')
      .equals([ownerUid, institutionId])
      .toArray(),
  ]);

  const unsyncedOps = queueItems.filter((op) => op.status !== 'synced');
  const pendingDeleteEnrollmentIds = new Set(
    unsyncedOps
      .filter((op) => op.operationType === 'DELETE_ENROLLMENT')
      .map((op) => op.recordId)
  );

  const opByEnrollmentId = new Map<string, SyncQueueItem>();
  const opByStudentId = new Map<string, SyncQueueItem>();
  for (const op of unsyncedOps) {
    if (op.operationType !== 'UPDATE_STUDENT') {
      opByEnrollmentId.set(op.recordId, op);
    }
    if (op.studentId) {
      opByStudentId.set(op.studentId, op);
    }
  }

  const academicYears = yearRows
    .map((r) => hydrateFromIndexedDB(r.data))
    .sort((a, b) => a.year - b.year);

  const offerings = offRows
    .map((r) => hydrateFromIndexedDB(r.data))
    .sort((a, b) => {
      if (a.year !== b.year) return a.year - b.year;
      if (a.courseOrder !== b.courseOrder) return a.courseOrder - b.courseOrder;
      return a.division.localeCompare(b.division, 'es');
    });

  const mapOpToRecordStatus = (
    op: SyncQueueItem | undefined,
    fallback: RecordSyncStatus
  ): RecordSyncStatus => {
    if (!op) return fallback;
    if (op.status === 'permission_denied') return 'permission_denied';
    if (op.status === 'conflict') return 'conflict';
    if (op.status === 'error') return 'error';
    if (op.status === 'syncing') return 'syncing';
    if (
      op.operationType === 'CREATE_STUDENT_AND_ENROLLMENT' ||
      op.operationType === 'REENROLL_STUDENT'
    ) {
      return 'local_only';
    }
    return 'pending_update';
  };

  const students = studentRows
    .map((row) => {
      const stu = hydrateFromIndexedDB(row.data);
      const op = opByStudentId.get(stu.id);
      const resolvedStatus = mapOpToRecordStatus(op, row.syncStatus || 'synced');
      return {
        ...stu,
        syncStatus: resolvedStatus,
        syncError: op?.lastError || stu.syncError || undefined,
        pendingOperationId: op?.operationId,
      };
    })
    .sort((a, b) =>
      `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, 'es')
    );

  const enrollments = enrollmentRows
    .filter((row) => !pendingDeleteEnrollmentIds.has(row.id))
    .map((row) => {
      const enr = hydrateFromIndexedDB(row.data);
      const op = opByEnrollmentId.get(enr.id);
      const resolvedStatus = mapOpToRecordStatus(op, row.syncStatus || 'synced');
      return {
        ...enr,
        syncStatus: resolvedStatus,
        syncError: op?.lastError || enr.syncError || undefined,
        pendingOperationId: op?.operationId,
      };
    })
    .sort((a, b) => {
      if (a.year !== b.year) return b.year - a.year;
      if (a.courseOrder !== b.courseOrder) return a.courseOrder - b.courseOrder;
      return a.division.localeCompare(b.division, 'es');
    });

  const auditLogs = auditRows
    .map((r) => hydrateFromIndexedDB(r.data))
    .sort((a, b) => extractTimestampMs(b.createdAt) - extractTimestampMs(a.createdAt));

  return { academicYears, offerings, students, enrollments, auditLogs };
}

export async function loadWorkspaceHybrid(
  ownerUid: string,
  institutionId: string,
  includeAuditLogs: boolean,
  dbInstance: TucumanSchoolOfflineDB = offlineDb
): Promise<{ snapshot: WorkspaceSnapshot; fromOfflineCache: boolean }> {
  let fromOfflineCache = !isBrowserOnline();

  if (isBrowserOnline()) {
    try {
      const cloudSnap = await loadInstitutionWorkspace(institutionId, includeAuditLogs);
      await syncCloudSnapshotToLocalDb(ownerUid, institutionId, cloudSnap, dbInstance);
      fromOfflineCache = false;
    } catch (error) {
      if (!isNetworkOrOfflineError(error)) {
        throw error;
      }
      fromOfflineCache = true;
    }
  }

  const mergedSnapshot = await readLocalWorkspace(ownerUid, institutionId, dbInstance);
  return { snapshot: mergedSnapshot, fromOfflineCache };
}

// ============================================================================
// CONFLICT DETECTION & FIELD DIFFING
// ============================================================================

function formatValForDiff(val: unknown): string {
  if (val === true) return 'Sí';
  if (val === false) return 'No';
  if (val === null || val === undefined || val === '') return '—';
  return String(val);
}

const ENROLLMENT_DIFF_FIELDS: Array<{ key: keyof Enrollment; label: string }> = [
  { key: 'courseName', label: 'Curso / Año' },
  { key: 'division', label: 'División' },
  { key: 'shift', label: 'Turno' },
  { key: 'enrollmentType', label: 'Condición' },
  { key: 'status', label: 'Estado de inscripción' },
  { key: 'enrollmentDate', label: 'Fecha de inscripción' },
  { key: 'docDni', label: 'Documentación: DNI' },
  { key: 'docBirthCert', label: 'Documentación: Partida de nac.' },
  { key: 'docSchoolCert', label: 'Documentación: Cert. escolar' },
  { key: 'docMedical', label: 'Documentación: Ficha médica' },
  { key: 'docCuil', label: 'Documentación: CUIL' },
  { key: 'docPhoto', label: 'Documentación: Foto 4x4' },
  { key: 'isRepeater', label: 'Condición de repitente' },
  { key: 'observations', label: 'Observaciones' },
];

const STUDENT_DIFF_FIELDS: Array<{ key: keyof Student; label: string }> = [
  { key: 'dni', label: 'DNI del alumno' },
  { key: 'lastName', label: 'Apellido' },
  { key: 'firstName', label: 'Nombre' },
  { key: 'birthDate', label: 'Fecha de nacimiento' },
  { key: 'address', label: 'Domicilio' },
  { key: 'locality', label: 'Localidad' },
  { key: 'phone', label: 'Teléfono alumno' },
  { key: 'email', label: 'Correo electrónico' },
  { key: 'guardianName', label: 'Tutor / Responsable' },
  { key: 'guardianPhone', label: 'Teléfono del tutor' },
  { key: 'healthInsurance', label: 'Obra social' },
  { key: 'originSchool', label: 'Escuela de procedencia' },
];

export function computeConflictDiffs(params: {
  localEnrollment?: Partial<Enrollment>;
  remoteEnrollment?: Partial<Enrollment>;
  localStudent?: Partial<Student>;
  remoteStudent?: Partial<Student>;
}): ConflictDiffField[] {
  const diffs: ConflictDiffField[] = [];

  if (params.localEnrollment && params.remoteEnrollment) {
    for (const def of ENROLLMENT_DIFF_FIELDS) {
      const lv = params.localEnrollment[def.key];
      const rv = params.remoteEnrollment[def.key];
      if (formatValForDiff(lv) !== formatValForDiff(rv)) {
        diffs.push({
          field: String(def.key),
          section: 'enrollment',
          label: def.label,
          localValue: formatValForDiff(lv),
          remoteValue: formatValForDiff(rv),
          rawLocalValue: lv,
          rawRemoteValue: rv,
        });
      }
    }
  }

  if (params.localStudent && params.remoteStudent) {
    for (const def of STUDENT_DIFF_FIELDS) {
      const lv = params.localStudent[def.key];
      const rv = params.remoteStudent[def.key];
      if (formatValForDiff(lv) !== formatValForDiff(rv)) {
        diffs.push({
          field: String(def.key),
          section: 'student',
          label: def.label,
          localValue: formatValForDiff(lv),
          remoteValue: formatValForDiff(rv),
          rawLocalValue: lv,
          rawRemoteValue: rv,
        });
      }
    }
  }

  return diffs;
}

function studentToFormInput(stu: Student): StudentFormInput {
  const baseExt = createEmptyExtendedInfo();
  const ext = stu.extendedInfo;
  return {
    dni: stu.dni,
    lastName: stu.lastName,
    firstName: stu.firstName,
    birthDate: stu.birthDate,
    gender: stu.gender,
    nationality: stu.nationality,
    address: stu.address,
    locality: stu.locality,
    phone: stu.phone,
    email: stu.email,
    guardianName: stu.guardianName,
    guardianRelation: stu.guardianRelation,
    guardianDni: stu.guardianDni,
    guardianPhone: stu.guardianPhone,
    guardianAltPhone: stu.guardianAltPhone,
    healthInsurance: stu.healthInsurance,
    medicalNotes: stu.medicalNotes,
    originSchool: stu.originSchool,
    extendedInfo: ext
      ? {
          ...baseExt,
          ...ext,
          mother: { ...baseExt.mother, ...(ext.mother || {}) },
          father: { ...baseExt.father, ...(ext.father || {}) },
          customValues: { ...(ext.customValues || {}) },
        }
      : baseExt,
  };
}

// ============================================================================
// LOCAL SEQUENCE NUMBER HELPER (AVOIDS COLLISIONS WHEN CREATING OFFLINE)
// ============================================================================

async function allocateLocalSequenceCodes(
  ownerUid: string,
  institution: Institution,
  year: number,
  dbInstance: TucumanSchoolOfflineDB
): Promise<{ permanentCode: string; enrollmentNumber: string }> {
  const [students, enrollments] = await Promise.all([
    dbInstance.students
      .where('[ownerUid+institutionId]')
      .equals([ownerUid, institution.id])
      .toArray(),
    dbInstance.enrollments
      .where('[ownerUid+institutionId]')
      .equals([ownerUid, institution.id])
      .toArray(),
  ]);

  let maxStuNum = Math.max(0, (institution.nextStudentNumber || 1) - 1);
  for (const s of students) {
    const match = /^ALU-(\d+)$/i.exec(s.data.permanentCode || '');
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxStuNum) maxStuNum = n;
    }
  }

  let maxEnrSeq = Math.max(0, (institution.nextEnrollmentSeq || 1) - 1);
  for (const e of enrollments) {
    const match = /^INS-\d{4}-(\d+)$/i.exec(e.data.enrollmentNumber || '');
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxEnrSeq) maxEnrSeq = n;
    }
  }

  return {
    permanentCode: formatPermanentCode(maxStuNum + 1),
    enrollmentNumber: formatEnrollmentNumber(year, maxEnrSeq + 1),
  };
}

// ============================================================================
// HYBRID OFFLINE-CAPABLE MUTATIONS
// ============================================================================

export async function createStudentAndEnrollmentHybrid(
  params: {
    institution: Institution;
    actor: AppUser;
    academicYear: AcademicYear;
    offering: CourseOffering;
    studentInput: StudentFormInput;
    enrollmentInput: EnrollmentFormInput;
  },
  options?: {
    db?: TucumanSchoolOfflineDB;
    remote?: RemoteSyncAdapter;
  }
): Promise<
  HybridMutationOutcome<{
    studentId: string;
    enrollmentId: string;
    permanentCode: string;
    enrollmentNumber: string;
  }>
> {
  const dbInstance = options?.db ?? offlineDb;
  const remote = options?.remote ?? defaultRemoteSyncAdapter;
  const { institution, actor, academicYear, offering, studentInput, enrollmentInput } = params;

  assertAuthorizedForMutation(actor, institution.id, 'create');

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

  const ownerUid = actor.uid;
  const studentId = makeDocId('stu');
  const enrollmentId = buildEnrollmentDocId(studentId, academicYear.year);
  const { permanentCode, enrollmentNumber } = await allocateLocalSequenceCodes(
    ownerUid,
    institution,
    academicYear.year,
    dbInstance
  );

  const cleanStudent = sanitizeStudentFields(studentInput);
  const cleanOffering = sanitizeOfferingSnapshot(offering, validatedShift);
  const cleanType = sanitizeEnrollmentType(enrollmentInput.enrollmentType);
  const cleanStatus = sanitizeEnrollmentStatus(enrollmentInput.status);
  const actorName = getActorDisplayName(actor);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const nowTs = makeOfflineTimestamp(nowMs);
  const operationId = makeDocId('op');

  const localStudent: Student = {
    id: studentId,
    institutionId: institution.id,
    ownerId: ownerUid,
    permanentCode,
    ...cleanStudent,
    createdByUid: ownerUid,
    createdByName: actorName,
    updatedByUid: ownerUid,
    updatedByName: actorName,
    createdAt: nowTs,
    updatedAt: nowTs,
    syncStatus: 'local_only',
    pendingOperationId: operationId,
  };

  const localEnrollment: Enrollment = {
    id: enrollmentId,
    institutionId: institution.id,
    ownerId: ownerUid,
    enrollmentNumber,
    studentId,
    studentPermanentCode: permanentCode,
    academicYearDocId: academicYear.id,
    year: academicYear.year,
    ...cleanOffering,
    enrollmentType: cleanType,
    status: cleanStatus,
    enrollmentDate: (enrollmentInput.enrollmentDate || '').trim().slice(0, 20),
    docDni: Boolean(enrollmentInput.docDni),
    docBirthCert: Boolean(enrollmentInput.docBirthCert),
    docSchoolCert: Boolean(enrollmentInput.docSchoolCert),
    docMedical: Boolean(enrollmentInput.docMedical),
    docCuil: Boolean(enrollmentInput.docCuil),
    docPhoto: Boolean(enrollmentInput.docPhoto),
    isRepeater: Boolean(enrollmentInput.isRepeater || cleanType === 'Repitente'),
    observations: (enrollmentInput.observations || '').trim().slice(0, 500),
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
    createdByUid: ownerUid,
    createdByName: actorName,
    updatedByUid: ownerUid,
    updatedByName: actorName,
    lastModificationType: 'Creación',
    createdAt: nowTs,
    updatedAt: nowTs,
    syncStatus: 'local_only',
    pendingOperationId: operationId,
  };

  const queuePayload: CreateStudentAndEnrollmentQueuePayload = {
    presetStudentId: studentId,
    presetEnrollmentId: enrollmentId,
    presetPermanentCode: permanentCode,
    presetEnrollmentNumber: enrollmentNumber,
    academicYear: serializeForIndexedDB(academicYear),
    offering: serializeForIndexedDB(offering),
    studentInput: serializeForIndexedDB(studentInput),
    enrollmentInput: serializeForIndexedDB({ ...enrollmentInput, shift: validatedShift }),
  };

  const queueItem: SyncQueueItem = {
    operationId,
    recordId: enrollmentId,
    studentId,
    institutionId: institution.id,
    institutionName: institution.officialName,
    ownerUid,
    responsibleUid: actor.uid,
    responsibleName: actorName,
    responsibleEmail: actor.email,
    operationType: 'CREATE_STUDENT_AND_ENROLLMENT',
    recordLabel: `${cleanStudent.lastName}, ${cleanStudent.firstName} · ${cleanOffering.courseName} "${cleanOffering.division}" (${academicYear.year})`,
    status: 'pending',
    attempts: 0,
    lastError: '',
    lastErrorCode: '',
    createdAt: nowIso,
    updatedAt: nowIso,
    baseVersionMs: 0,
    payload: queuePayload,
  };

  // Persist atomically to IndexedDB first (offline-first durability)
  await dbInstance.transaction(
    'rw',
    [dbInstance.students, dbInstance.enrollments, dbInstance.syncQueue],
    async () => {
      await dbInstance.students.put({
        ownerUid,
        id: studentId,
        institutionId: institution.id,
        syncStatus: 'local_only',
        updatedAtMs: nowMs,
        data: serializeForIndexedDB(localStudent),
      });
      await dbInstance.enrollments.put({
        ownerUid,
        id: enrollmentId,
        institutionId: institution.id,
        studentId,
        year: academicYear.year,
        syncStatus: 'local_only',
        updatedAtMs: nowMs,
        data: serializeForIndexedDB(localEnrollment),
      });
      await dbInstance.syncQueue.put(queueItem);
    }
  );

  const resultData = { studentId, enrollmentId, permanentCode, enrollmentNumber };

  // If online and authenticated, immediately push to Firebase through the real sync engine
  if (remote.isOnline() && remote.getAuthenticatedUid() === ownerUid) {
    const syncedOp = await syncSingleOperation({
      operationId,
      actor,
      institutionsById: new Map([[institution.id, institution]]),
      db: dbInstance,
      remote,
    });
    if (syncedOp?.status === 'synced') {
      return { data: resultData, syncStatus: 'synced', operationId };
    }
    if (syncedOp?.status === 'permission_denied') {
      return {
        data: resultData,
        syncStatus: 'permission_denied',
        operationId,
        errorMessage: syncedOp.lastError,
      };
    }
    if (syncedOp?.status === 'error') {
      return {
        data: resultData,
        syncStatus: 'error',
        operationId,
        errorMessage: syncedOp.lastError,
      };
    }
  }

  return { data: resultData, syncStatus: 'local_only', operationId };
}

export async function reenrollStudentHybrid(
  params: {
    institution: Institution;
    actor: AppUser;
    student: Student;
    updatedStudentInput: StudentFormInput;
    academicYear: AcademicYear;
    offering: CourseOffering;
    enrollmentInput: EnrollmentFormInput;
  },
  options?: {
    db?: TucumanSchoolOfflineDB;
    remote?: RemoteSyncAdapter;
  }
): Promise<HybridMutationOutcome<{ enrollmentId: string; enrollmentNumber: string }>> {
  const dbInstance = options?.db ?? offlineDb;
  const remote = options?.remote ?? defaultRemoteSyncAdapter;
  const { institution, actor, student, updatedStudentInput, academicYear, offering, enrollmentInput } =
    params;

  assertAuthorizedForMutation(actor, institution.id, 'create');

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
    throw new Error('La oferta educativa seleccionada está desactivada.');
  }

  const validatedShift = validateAndResolveEnrollmentShift({
    requestedShift: enrollmentInput.shift,
    offering,
    institution,
  });

  const ownerUid = actor.uid;
  const enrollmentId = buildEnrollmentDocId(student.id, academicYear.year);

  // Prevent duplicate active enrollment locally too
  const existingLocal = await dbInstance.enrollments.get([ownerUid, enrollmentId]);
  if (existingLocal && existingLocal.data.status !== 'Baja') {
    throw new Error(
      `El alumno ya registra una inscripción activa en el ciclo lectivo ${academicYear.year} (${existingLocal.data.courseName} "${existingLocal.data.division}"). Editá esa inscripción en lugar de duplicarla.`
    );
  }

  const { enrollmentNumber } = await allocateLocalSequenceCodes(
    ownerUid,
    institution,
    academicYear.year,
    dbInstance
  );

  const cleanStudent = sanitizeStudentFields(updatedStudentInput);
  const cleanOffering = sanitizeOfferingSnapshot(offering, validatedShift);
  const cleanType = sanitizeEnrollmentType(enrollmentInput.enrollmentType);
  const cleanStatus = sanitizeEnrollmentStatus(enrollmentInput.status);
  const actorName = getActorDisplayName(actor);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const nowTs = makeOfflineTimestamp(nowMs);
  const operationId = makeDocId('op');

  const updatedStudent: Student = {
    ...student,
    ...cleanStudent,
    updatedByUid: ownerUid,
    updatedByName: actorName,
    updatedAt: nowTs,
    syncStatus: student.syncStatus === 'local_only' ? 'local_only' : 'pending_update',
    pendingOperationId: operationId,
  };

  const localEnrollment: Enrollment = {
    id: enrollmentId,
    institutionId: institution.id,
    ownerId: ownerUid,
    enrollmentNumber,
    studentId: student.id,
    studentPermanentCode: student.permanentCode,
    academicYearDocId: academicYear.id,
    year: academicYear.year,
    ...cleanOffering,
    enrollmentType: cleanType,
    status: cleanStatus,
    enrollmentDate: (enrollmentInput.enrollmentDate || '').trim().slice(0, 20),
    docDni: Boolean(enrollmentInput.docDni),
    docBirthCert: Boolean(enrollmentInput.docBirthCert),
    docSchoolCert: Boolean(enrollmentInput.docSchoolCert),
    docMedical: Boolean(enrollmentInput.docMedical),
    docCuil: Boolean(enrollmentInput.docCuil),
    docPhoto: Boolean(enrollmentInput.docPhoto),
    isRepeater: Boolean(enrollmentInput.isRepeater || cleanType === 'Repitente'),
    observations: (enrollmentInput.observations || '').trim().slice(0, 500),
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
    createdByUid: ownerUid,
    createdByName: actorName,
    updatedByUid: ownerUid,
    updatedByName: actorName,
    lastModificationType: 'Creación',
    createdAt: nowTs,
    updatedAt: nowTs,
    syncStatus: 'local_only',
    pendingOperationId: operationId,
  };

  const payload: ReenrollStudentQueuePayload = {
    presetEnrollmentId: enrollmentId,
    presetEnrollmentNumber: enrollmentNumber,
    studentSnapshot: serializeForIndexedDB(student),
    updatedStudentInput: serializeForIndexedDB(updatedStudentInput),
    academicYear: serializeForIndexedDB(academicYear),
    offering: serializeForIndexedDB(offering),
    enrollmentInput: serializeForIndexedDB({ ...enrollmentInput, shift: validatedShift }),
  };

  const queueItem: SyncQueueItem = {
    operationId,
    recordId: enrollmentId,
    studentId: student.id,
    institutionId: institution.id,
    institutionName: institution.officialName,
    ownerUid,
    responsibleUid: actor.uid,
    responsibleName: actorName,
    responsibleEmail: actor.email,
    operationType: 'REENROLL_STUDENT',
    recordLabel: `Reinscripción ${cleanStudent.lastName}, ${cleanStudent.firstName} · ${cleanOffering.courseName} "${cleanOffering.division}" (${academicYear.year})`,
    status: 'pending',
    attempts: 0,
    lastError: '',
    lastErrorCode: '',
    createdAt: nowIso,
    updatedAt: nowIso,
    baseVersionMs: extractTimestampMs(student.updatedAt),
    payload,
  };

  await dbInstance.transaction(
    'rw',
    [dbInstance.students, dbInstance.enrollments, dbInstance.syncQueue],
    async () => {
      await dbInstance.students.put({
        ownerUid,
        id: student.id,
        institutionId: institution.id,
        syncStatus: updatedStudent.syncStatus || 'pending_update',
        updatedAtMs: nowMs,
        data: serializeForIndexedDB(updatedStudent),
      });
      await dbInstance.enrollments.put({
        ownerUid,
        id: enrollmentId,
        institutionId: institution.id,
        studentId: student.id,
        year: academicYear.year,
        syncStatus: 'local_only',
        updatedAtMs: nowMs,
        data: serializeForIndexedDB(localEnrollment),
      });
      await dbInstance.syncQueue.put(queueItem);
    }
  );

  const resultData = { enrollmentId, enrollmentNumber };

  if (remote.isOnline() && remote.getAuthenticatedUid() === ownerUid) {
    const syncedOp = await syncSingleOperation({
      operationId,
      actor,
      institutionsById: new Map([[institution.id, institution]]),
      db: dbInstance,
      remote,
    });
    if (syncedOp?.status === 'synced') {
      return { data: resultData, syncStatus: 'synced', operationId };
    }
    if (syncedOp?.status === 'permission_denied') {
      return {
        data: resultData,
        syncStatus: 'permission_denied',
        operationId,
        errorMessage: syncedOp.lastError,
      };
    }
    if (syncedOp?.status === 'error') {
      return {
        data: resultData,
        syncStatus: 'error',
        operationId,
        errorMessage: syncedOp.lastError,
      };
    }
  }

  return { data: resultData, syncStatus: 'local_only', operationId };
}

export async function updateEnrollmentAndStudentHybrid(
  params: {
    institution: Institution;
    actor: AppUser;
    existing: Enrollment;
    existingStudent?: Student | null;
    offering: CourseOffering;
    studentInput: StudentFormInput;
    enrollmentInput: EnrollmentFormInput;
  },
  options?: {
    db?: TucumanSchoolOfflineDB;
    remote?: RemoteSyncAdapter;
  }
): Promise<HybridMutationOutcome<{ enrollmentId: string }>> {
  const dbInstance = options?.db ?? offlineDb;
  const remote = options?.remote ?? defaultRemoteSyncAdapter;
  const { institution, actor, existing, existingStudent, offering, studentInput, enrollmentInput } =
    params;

  assertAuthorizedForMutation(actor, institution.id, 'edit');

  const validatedShift = validateAndResolveEnrollmentShift({
    requestedShift: enrollmentInput.shift,
    offering,
    institution,
    allowInactiveIfUnchanged: existing.shift,
  });

  const ownerUid = actor.uid;
  const cleanStudent = sanitizeStudentFields(studentInput);
  const cleanOffering = sanitizeOfferingSnapshot(offering, validatedShift);
  const cleanType = sanitizeEnrollmentType(enrollmentInput.enrollmentType);
  const cleanStatus = sanitizeEnrollmentStatus(enrollmentInput.status);
  const actorName = getActorDisplayName(actor);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const nowTs = makeOfflineTimestamp(nowMs);

  let targetOperationId = makeDocId('op');
  let nextSyncStatus: RecordSyncStatus = 'pending_update';

  await dbInstance.transaction(
    'rw',
    [dbInstance.students, dbInstance.enrollments, dbInstance.syncQueue],
    async () => {
      const existingOps = await dbInstance.syncQueue
        .where('[ownerUid+institutionId]')
        .equals([ownerUid, institution.id])
        .filter((op) => op.recordId === existing.id && op.status !== 'synced')
        .toArray();

      const pendingCreateOp = existingOps.find(
        (op) => op.operationType === 'CREATE_STUDENT_AND_ENROLLMENT'
      );
      const pendingUpdateOp = existingOps.find(
        (op) => op.operationType === 'UPDATE_ENROLLMENT'
      );

      // Coalesce offline edits into an unsent CREATE operation so syncing sends one clean document
      if (pendingCreateOp) {
        targetOperationId = pendingCreateOp.operationId;
        nextSyncStatus = 'local_only';
        const prevPayload = pendingCreateOp.payload as CreateStudentAndEnrollmentQueuePayload;
        const updatedPayload: CreateStudentAndEnrollmentQueuePayload = {
          ...prevPayload,
          offering: serializeForIndexedDB(offering),
          studentInput: serializeForIndexedDB(studentInput),
          enrollmentInput: serializeForIndexedDB({ ...enrollmentInput, shift: validatedShift }),
        };
        await dbInstance.syncQueue.put({
          ...pendingCreateOp,
          recordLabel: `${cleanStudent.lastName}, ${cleanStudent.firstName} · ${cleanOffering.courseName} "${cleanOffering.division}" (${existing.year})`,
          status: 'pending',
          lastError: '',
          lastErrorCode: '',
          updatedAt: nowIso,
          payload: updatedPayload,
        });
      } else {
        // Preserve original baseVersionMs from the synced cloud state for accurate conflict detection!
        const baseVersionMs = pendingUpdateOp
          ? pendingUpdateOp.baseVersionMs
          : Math.max(
              extractTimestampMs(existing.updatedAt),
              extractTimestampMs(existingStudent?.updatedAt)
            );
        if (pendingUpdateOp) {
          targetOperationId = pendingUpdateOp.operationId;
        }
        const updatePayload: UpdateEnrollmentQueuePayload = {
          existingEnrollment: serializeForIndexedDB(existing),
          offering: serializeForIndexedDB(offering),
          enrollmentInput: serializeForIndexedDB({ ...enrollmentInput, shift: validatedShift }),
          updatedStudentInput: serializeForIndexedDB(studentInput),
        };
        await dbInstance.syncQueue.put({
          operationId: targetOperationId,
          recordId: existing.id,
          studentId: existing.studentId,
          institutionId: institution.id,
          institutionName: institution.officialName,
          ownerUid,
          responsibleUid: actor.uid,
          responsibleName: actorName,
          responsibleEmail: actor.email,
          operationType: 'UPDATE_ENROLLMENT',
          recordLabel: `${cleanStudent.lastName}, ${cleanStudent.firstName} · ${cleanOffering.courseName} "${cleanOffering.division}" (${existing.year})`,
          status: 'pending',
          attempts: pendingUpdateOp?.attempts ?? 0,
          lastError: '',
          lastErrorCode: '',
          createdAt: pendingUpdateOp?.createdAt ?? nowIso,
          updatedAt: nowIso,
          baseVersionMs,
          payload: updatePayload,
        });
      }

      // Update local IndexedDB Student & Enrollment records immediately
      const storedStudent = await dbInstance.students.get([ownerUid, existing.studentId]);
      const baseStudent = storedStudent
        ? hydrateFromIndexedDB(storedStudent.data)
        : existingStudent || null;

      if (baseStudent) {
        const nextStudent: Student = {
          ...baseStudent,
          ...cleanStudent,
          updatedByUid: ownerUid,
          updatedByName: actorName,
          updatedAt: nowTs,
          syncStatus: nextSyncStatus,
          syncError: undefined,
          pendingOperationId: targetOperationId,
        };
        await dbInstance.students.put({
          ownerUid,
          id: existing.studentId,
          institutionId: institution.id,
          syncStatus: nextSyncStatus,
          updatedAtMs: nowMs,
          data: serializeForIndexedDB(nextStudent),
        });
      }

      const nextEnrollment: Enrollment = {
        ...existing,
        ...cleanOffering,
        enrollmentType: cleanType,
        status: cleanStatus,
        enrollmentDate: (enrollmentInput.enrollmentDate || '').trim().slice(0, 20),
        docDni: Boolean(enrollmentInput.docDni),
        docBirthCert: Boolean(enrollmentInput.docBirthCert),
        docSchoolCert: Boolean(enrollmentInput.docSchoolCert),
        docMedical: Boolean(enrollmentInput.docMedical),
        docCuil: Boolean(enrollmentInput.docCuil),
        docPhoto: Boolean(enrollmentInput.docPhoto),
        isRepeater: Boolean(enrollmentInput.isRepeater || cleanType === 'Repitente'),
        observations: (enrollmentInput.observations || '').trim().slice(0, 500),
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
        updatedByUid: ownerUid,
        updatedByName: actorName,
        updatedAt: nowTs,
        syncStatus: nextSyncStatus,
        syncError: undefined,
        pendingOperationId: targetOperationId,
      };

      await dbInstance.enrollments.put({
        ownerUid,
        id: existing.id,
        institutionId: institution.id,
        studentId: existing.studentId,
        year: existing.year,
        syncStatus: nextSyncStatus,
        updatedAtMs: nowMs,
        data: serializeForIndexedDB(nextEnrollment),
      });
    }
  );

  if (remote.isOnline() && remote.getAuthenticatedUid() === ownerUid) {
    const syncedOp = await syncSingleOperation({
      operationId: targetOperationId,
      actor,
      institutionsById: new Map([[institution.id, institution]]),
      db: dbInstance,
      remote,
    });
    if (syncedOp?.status === 'synced') {
      return { data: { enrollmentId: existing.id }, syncStatus: 'synced', operationId: targetOperationId };
    }
    if (syncedOp?.status === 'conflict') {
      return {
        data: { enrollmentId: existing.id },
        syncStatus: 'conflict',
        operationId: targetOperationId,
        errorMessage: syncedOp.lastError,
      };
    }
    if (syncedOp?.status === 'permission_denied') {
      return {
        data: { enrollmentId: existing.id },
        syncStatus: 'permission_denied',
        operationId: targetOperationId,
        errorMessage: syncedOp.lastError,
      };
    }
    if (syncedOp?.status === 'error') {
      return {
        data: { enrollmentId: existing.id },
        syncStatus: 'error',
        operationId: targetOperationId,
        errorMessage: syncedOp.lastError,
      };
    }
  }

  return { data: { enrollmentId: existing.id }, syncStatus: nextSyncStatus, operationId: targetOperationId };
}

export async function updateStudentProfileHybrid(
  params: {
    institution: Institution;
    actor: AppUser;
    student: Student;
    input: StudentFormInput;
  },
  options?: {
    db?: TucumanSchoolOfflineDB;
    remote?: RemoteSyncAdapter;
  }
): Promise<HybridMutationOutcome<{ studentId: string }>> {
  const dbInstance = options?.db ?? offlineDb;
  const remote = options?.remote ?? defaultRemoteSyncAdapter;
  const { institution, actor, student, input } = params;

  assertAuthorizedForMutation(actor, institution.id, 'edit');

  const ownerUid = actor.uid;
  const cleanStudent = sanitizeStudentFields(input);
  const actorName = getActorDisplayName(actor);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const nowTs = makeOfflineTimestamp(nowMs);
  let targetOperationId = makeDocId('op');
  let nextSyncStatus: RecordSyncStatus = 'pending_update';

  await dbInstance.transaction('rw', [dbInstance.students, dbInstance.syncQueue], async () => {
    const existingOps = await dbInstance.syncQueue
      .where('[ownerUid+institutionId]')
      .equals([ownerUid, institution.id])
      .filter((op) => op.studentId === student.id && op.status !== 'synced')
      .toArray();

    const pendingCreateOp = existingOps.find(
      (op) => op.operationType === 'CREATE_STUDENT_AND_ENROLLMENT'
    );
    const pendingStudentOp = existingOps.find((op) => op.operationType === 'UPDATE_STUDENT');

    if (pendingCreateOp) {
      targetOperationId = pendingCreateOp.operationId;
      nextSyncStatus = 'local_only';
      const prevPayload = pendingCreateOp.payload as CreateStudentAndEnrollmentQueuePayload;
      await dbInstance.syncQueue.put({
        ...pendingCreateOp,
        status: 'pending',
        updatedAt: nowIso,
        payload: {
          ...prevPayload,
          studentInput: serializeForIndexedDB(input),
        },
      });
    } else {
      const baseVersionMs = pendingStudentOp
        ? pendingStudentOp.baseVersionMs
        : extractTimestampMs(student.updatedAt);
      if (pendingStudentOp) targetOperationId = pendingStudentOp.operationId;

      const payload: UpdateStudentQueuePayload = {
        studentId: student.id,
        studentInput: serializeForIndexedDB(input),
      };

      await dbInstance.syncQueue.put({
        operationId: targetOperationId,
        recordId: student.id,
        studentId: student.id,
        institutionId: institution.id,
        institutionName: institution.officialName,
        ownerUid,
        responsibleUid: actor.uid,
        responsibleName: actorName,
        responsibleEmail: actor.email,
        operationType: 'UPDATE_STUDENT',
        recordLabel: `Legajo ${student.permanentCode} · ${cleanStudent.lastName}, ${cleanStudent.firstName}`,
        status: 'pending',
        attempts: pendingStudentOp?.attempts ?? 0,
        lastError: '',
        lastErrorCode: '',
        createdAt: pendingStudentOp?.createdAt ?? nowIso,
        updatedAt: nowIso,
        baseVersionMs,
        payload,
      });
    }

    const updatedStudent: Student = {
      ...student,
      ...cleanStudent,
      updatedByUid: ownerUid,
      updatedByName: actorName,
      updatedAt: nowTs,
      syncStatus: nextSyncStatus,
      syncError: undefined,
      pendingOperationId: targetOperationId,
    };

    await dbInstance.students.put({
      ownerUid,
      id: student.id,
      institutionId: institution.id,
      syncStatus: nextSyncStatus,
      updatedAtMs: nowMs,
      data: serializeForIndexedDB(updatedStudent),
    });
  });

  if (remote.isOnline() && remote.getAuthenticatedUid() === ownerUid) {
    const syncedOp = await syncSingleOperation({
      operationId: targetOperationId,
      actor,
      institutionsById: new Map([[institution.id, institution]]),
      db: dbInstance,
      remote,
    });
    if (syncedOp?.status === 'synced') {
      return { data: { studentId: student.id }, syncStatus: 'synced', operationId: targetOperationId };
    }
    if (syncedOp?.status === 'conflict') {
      return {
        data: { studentId: student.id },
        syncStatus: 'conflict',
        operationId: targetOperationId,
        errorMessage: syncedOp.lastError,
      };
    }
    if (syncedOp?.status === 'permission_denied') {
      return {
        data: { studentId: student.id },
        syncStatus: 'permission_denied',
        operationId: targetOperationId,
        errorMessage: syncedOp.lastError,
      };
    }
  }

  return { data: { studentId: student.id }, syncStatus: nextSyncStatus, operationId: targetOperationId };
}

export async function deleteEnrollmentHybrid(
  params: {
    institution: Institution;
    actor: AppUser;
    enrollment: Enrollment;
  },
  options?: {
    db?: TucumanSchoolOfflineDB;
    remote?: RemoteSyncAdapter;
  }
): Promise<HybridMutationOutcome<{ enrollmentId: string }>> {
  const dbInstance = options?.db ?? offlineDb;
  const remote = options?.remote ?? defaultRemoteSyncAdapter;
  const { institution, actor, enrollment } = params;

  assertAuthorizedForMutation(actor, institution.id, 'delete');

  const ownerUid = actor.uid;
  const actorName = getActorDisplayName(actor);
  const nowIso = new Date().toISOString();
  const operationId = makeDocId('op');
  let wasPureLocalOnly = false;

  await dbInstance.transaction(
    'rw',
    [dbInstance.students, dbInstance.enrollments, dbInstance.syncQueue],
    async () => {
      const unsyncedForEnrollment = await dbInstance.syncQueue
        .where('[ownerUid+institutionId]')
        .equals([ownerUid, institution.id])
        .filter((op) => op.recordId === enrollment.id && op.status !== 'synced')
        .toArray();

      const unsentCreate = unsyncedForEnrollment.find(
        (op) =>
          op.operationType === 'CREATE_STUDENT_AND_ENROLLMENT' ||
          op.operationType === 'REENROLL_STUDENT'
      );

      // If this enrollment was NEVER pushed to Firestore, deleting it locally removes the unsent queue item cleanly
      if (unsentCreate && enrollment.syncStatus === 'local_only') {
        wasPureLocalOnly = true;
        await dbInstance.enrollments.delete([ownerUid, enrollment.id]);
        if (unsentCreate.operationType === 'CREATE_STUDENT_AND_ENROLLMENT') {
          await dbInstance.students.delete([ownerUid, enrollment.studentId]);
        }
        for (const op of unsyncedForEnrollment) {
          await dbInstance.syncQueue.delete(op.operationId);
        }
        return;
      }

      // Cancel pending updates for the same enrollment before enqueuing delete
      for (const op of unsyncedForEnrollment) {
        if (op.operationType === 'UPDATE_ENROLLMENT') {
          await dbInstance.syncQueue.delete(op.operationId);
        }
      }

      const payload: DeleteEnrollmentQueuePayload = {
        enrollment: serializeForIndexedDB(enrollment),
      };

      await dbInstance.syncQueue.put({
        operationId,
        recordId: enrollment.id,
        studentId: enrollment.studentId,
        institutionId: institution.id,
        institutionName: institution.officialName,
        ownerUid,
        responsibleUid: actor.uid,
        responsibleName: actorName,
        responsibleEmail: actor.email,
        operationType: 'DELETE_ENROLLMENT',
        recordLabel: `Eliminar ${enrollment.studentLastName}, ${enrollment.studentFirstName} (${enrollment.year})`,
        status: 'pending',
        attempts: 0,
        lastError: '',
        lastErrorCode: '',
        createdAt: nowIso,
        updatedAt: nowIso,
        baseVersionMs: extractTimestampMs(enrollment.updatedAt),
        payload,
      });
    }
  );

  if (wasPureLocalOnly) {
    return { data: { enrollmentId: enrollment.id }, syncStatus: 'synced' };
  }

  if (remote.isOnline() && remote.getAuthenticatedUid() === ownerUid) {
    const syncedOp = await syncSingleOperation({
      operationId,
      actor,
      institutionsById: new Map([[institution.id, institution]]),
      db: dbInstance,
      remote,
    });
    if (syncedOp?.status === 'synced') {
      return { data: { enrollmentId: enrollment.id }, syncStatus: 'synced', operationId };
    }
    if (syncedOp?.status === 'permission_denied') {
      return {
        data: { enrollmentId: enrollment.id },
        syncStatus: 'permission_denied',
        operationId,
        errorMessage: syncedOp.lastError,
      };
    }
  }

  return { data: { enrollmentId: enrollment.id }, syncStatus: 'pending_update', operationId };
}

// ============================================================================
// IDEMPOTENT SYNC PROCESSOR + CONFLICT DETECTION
// ============================================================================

const activeSyncLocks = new Map<string, Promise<SyncBatchResult>>();

async function markLocalRecordsSyncState(params: {
  db: TucumanSchoolOfflineDB;
  ownerUid: string;
  studentId?: string;
  enrollmentId?: string;
  syncStatus: RecordSyncStatus;
  syncError?: string;
  pendingOperationId?: string;
  deleteEnrollmentLocally?: boolean;
  newUpdatedAtMs?: number;
}): Promise<void> {
  const {
    db: dbInstance,
    ownerUid,
    studentId,
    enrollmentId,
    syncStatus,
    syncError,
    pendingOperationId,
    deleteEnrollmentLocally,
    newUpdatedAtMs,
  } = params;

  await dbInstance.transaction('rw', [dbInstance.students, dbInstance.enrollments], async () => {
    if (studentId) {
      const stuRow = await dbInstance.students.get([ownerUid, studentId]);
      if (stuRow) {
        const updatedAtMs = newUpdatedAtMs ?? stuRow.updatedAtMs;
        const hydrated = hydrateFromIndexedDB(stuRow.data);
        const nextStu: Student = {
          ...hydrated,
          updatedAt: newUpdatedAtMs ? makeOfflineTimestamp(newUpdatedAtMs) : hydrated.updatedAt,
          syncStatus,
          syncError: syncError || undefined,
          pendingOperationId: syncStatus === 'synced' ? undefined : pendingOperationId,
        };
        await dbInstance.students.put({
          ...stuRow,
          syncStatus,
          updatedAtMs,
          data: serializeForIndexedDB(nextStu),
        });
      }
    }

    if (enrollmentId) {
      if (deleteEnrollmentLocally) {
        await dbInstance.enrollments.delete([ownerUid, enrollmentId]);
      } else {
        const enrRow = await dbInstance.enrollments.get([ownerUid, enrollmentId]);
        if (enrRow) {
          const updatedAtMs = newUpdatedAtMs ?? enrRow.updatedAtMs;
          const hydrated = hydrateFromIndexedDB(enrRow.data);
          const nextEnr: Enrollment = {
            ...hydrated,
            updatedAt: newUpdatedAtMs ? makeOfflineTimestamp(newUpdatedAtMs) : hydrated.updatedAt,
            syncStatus,
            syncError: syncError || undefined,
            pendingOperationId: syncStatus === 'synced' ? undefined : pendingOperationId,
          };
          await dbInstance.enrollments.put({
            ...enrRow,
            syncStatus,
            updatedAtMs,
            data: serializeForIndexedDB(nextEnr),
          });
        }
      }
    }
  });
}

async function touchSyncMeta(
  dbInstance: TucumanSchoolOfflineDB,
  ownerUid: string,
  institutionId: string,
  isoNow: string
): Promise<void> {
  const key = buildSyncMetaKey(ownerUid, institutionId);
  const existing = await dbInstance.syncMeta.get(key);
  await dbInstance.syncMeta.put({
    key,
    ownerUid,
    institutionId,
    lastSyncAt: isoNow,
    lastCloudRefreshAt: existing?.lastCloudRefreshAt ?? null,
  });
}

export async function syncSingleOperation(params: {
  operationId: string;
  actor: AppUser;
  institutionsById: Map<string, Institution>;
  db?: TucumanSchoolOfflineDB;
  remote?: RemoteSyncAdapter;
  forceOverwriteConflict?: boolean;
}): Promise<SyncQueueItem | null> {
  const dbInstance = params.db ?? offlineDb;
  const remote = params.remote ?? defaultRemoteSyncAdapter;
  const { operationId, actor, institutionsById, forceOverwriteConflict = false } = params;

  const op = await dbInstance.syncQueue.get(operationId);
  if (!op || op.ownerUid !== actor.uid) return null;
  if (op.status === 'synced') return op;

  // Guard: require connectivity & authenticated Firebase session matching ownerUid
  if (!remote.isOnline()) return op;
  const authUid = remote.getAuthenticatedUid();
  if (!authUid || authUid !== actor.uid) {
    return op;
  }

  // Enforce RBAC locally before even attempting remote push
  try {
    const action: MutationAction =
      op.operationType === 'DELETE_ENROLLMENT'
        ? 'delete'
        : op.operationType === 'CREATE_STUDENT_AND_ENROLLMENT' ||
            op.operationType === 'REENROLL_STUDENT'
          ? 'create'
          : 'edit';
    assertAuthorizedForMutation(actor, op.institutionId, action);
  } catch (rbacErr) {
    const msg = formatSyncErrorMessage(rbacErr);
    const updated: SyncQueueItem = {
      ...op,
      status: 'permission_denied',
      attempts: op.attempts + 1,
      lastError: msg,
      lastErrorCode: 'permission-denied',
      updatedAt: new Date().toISOString(),
    };
    await dbInstance.syncQueue.put(updated);
    await markLocalRecordsSyncState({
      db: dbInstance,
      ownerUid: actor.uid,
      studentId: op.studentId,
      enrollmentId: op.operationType !== 'UPDATE_STUDENT' ? op.recordId : undefined,
      syncStatus: 'permission_denied',
      syncError: msg,
      pendingOperationId: op.operationId,
    });
    return updated;
  }

  const institution = institutionsById.get(op.institutionId);
  const startedIso = new Date().toISOString();

  // Transition to syncing
  await dbInstance.syncQueue.put({
    ...op,
    status: 'syncing',
    attempts: op.attempts + 1,
    updatedAt: startedIso,
  });

  try {
    if (op.operationType === 'CREATE_STUDENT_AND_ENROLLMENT') {
      if (!institution) {
        throw new Error('No se encontró la institución activa para sincronizar esta inscripción.');
      }
      const payload = op.payload as CreateStudentAndEnrollmentQueuePayload;

      // IDEMPOTENCY CHECK: Check if enrollment already exists in Firestore (e.g., retry after drop)
      let existingRemoteEnrollment: Enrollment | null = null;
      let existingRemoteStudent: Student | null = null;
      try {
        [existingRemoteEnrollment, existingRemoteStudent] = await Promise.all([
          remote.getEnrollment(payload.presetEnrollmentId),
          remote.getStudent(payload.presetStudentId),
        ]);
      } catch (checkErr) {
        // If read itself fails with permission-denied, let the write surface the real rule error
        if (isNetworkOrOfflineError(checkErr, remote.isOnline())) {
          throw checkErr;
        }
      }

      if (!existingRemoteEnrollment) {
        await remote.createStudentAndEnrollment({
          institution,
          actor,
          academicYear: hydrateFromIndexedDB(payload.academicYear),
          offering: hydrateFromIndexedDB(payload.offering),
          studentInput: hydrateFromIndexedDB(payload.studentInput),
          enrollmentInput: hydrateFromIndexedDB(payload.enrollmentInput),
          presetStudentId: payload.presetStudentId,
          presetPermanentCode: payload.presetPermanentCode,
          presetEnrollmentNumber: payload.presetEnrollmentNumber,
          skipIfStudentExists: Boolean(existingRemoteStudent),
        });
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const syncedItem: SyncQueueItem = {
        ...op,
        status: 'synced',
        attempts: op.attempts + 1,
        lastError: '',
        lastErrorCode: '',
        conflictData: undefined,
        updatedAt: nowIso,
      };
      await dbInstance.syncQueue.put(syncedItem);
      await markLocalRecordsSyncState({
        db: dbInstance,
        ownerUid: actor.uid,
        studentId: payload.presetStudentId,
        enrollmentId: payload.presetEnrollmentId,
        syncStatus: 'synced',
        newUpdatedAtMs: nowMs,
      });
      await touchSyncMeta(dbInstance, actor.uid, op.institutionId, nowIso);
      return syncedItem;
    }

    if (op.operationType === 'REENROLL_STUDENT') {
      if (!institution) {
        throw new Error('No se encontró la institución activa para sincronizar la reinscripción.');
      }
      const payload = op.payload as ReenrollStudentQueuePayload;

      let existingRemoteEnrollment: Enrollment | null = null;
      try {
        existingRemoteEnrollment = await remote.getEnrollment(payload.presetEnrollmentId);
      } catch (checkErr) {
        if (isNetworkOrOfflineError(checkErr, remote.isOnline())) throw checkErr;
      }

      if (!existingRemoteEnrollment || existingRemoteEnrollment.status === 'Baja') {
        await remote.reenrollStudent({
          institution,
          actor,
          student: hydrateFromIndexedDB(payload.studentSnapshot),
          updatedStudentInput: hydrateFromIndexedDB(payload.updatedStudentInput),
          academicYear: hydrateFromIndexedDB(payload.academicYear),
          offering: hydrateFromIndexedDB(payload.offering),
          enrollmentInput: hydrateFromIndexedDB(payload.enrollmentInput),
          presetEnrollmentNumber: payload.presetEnrollmentNumber,
        });
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const syncedItem: SyncQueueItem = {
        ...op,
        status: 'synced',
        attempts: op.attempts + 1,
        lastError: '',
        lastErrorCode: '',
        conflictData: undefined,
        updatedAt: nowIso,
      };
      await dbInstance.syncQueue.put(syncedItem);
      await markLocalRecordsSyncState({
        db: dbInstance,
        ownerUid: actor.uid,
        studentId: op.studentId,
        enrollmentId: payload.presetEnrollmentId,
        syncStatus: 'synced',
        newUpdatedAtMs: nowMs,
      });
      await touchSyncMeta(dbInstance, actor.uid, op.institutionId, nowIso);
      return syncedItem;
    }

    if (op.operationType === 'UPDATE_ENROLLMENT') {
      const payload = op.payload as UpdateEnrollmentQueuePayload;
      const existingEnrollment = hydrateFromIndexedDB(payload.existingEnrollment);
      const offering = hydrateFromIndexedDB(payload.offering);
      const enrollmentInput = hydrateFromIndexedDB(payload.enrollmentInput);
      const updatedStudentInput = payload.updatedStudentInput
        ? hydrateFromIndexedDB(payload.updatedStudentInput)
        : undefined;

      // CONFLICT DETECTION before remote overwrite
      if (!forceOverwriteConflict && op.baseVersionMs > 0) {
        const [remoteEnr, remoteStu] = await Promise.all([
          remote.getEnrollment(existingEnrollment.id),
          remote.getStudent(existingEnrollment.studentId),
        ]);

        const remoteEnrUpdatedMs = extractTimestampMs(remoteEnr?.updatedAt);
        const remoteStuUpdatedMs = extractTimestampMs(remoteStu?.updatedAt);
        const latestRemoteMs = Math.max(remoteEnrUpdatedMs, remoteStuUpdatedMs);

        if (remoteEnr && latestRemoteMs > op.baseVersionMs) {
          const localEnrRow = await dbInstance.enrollments.get([actor.uid, existingEnrollment.id]);
          const localStuRow = await dbInstance.students.get([actor.uid, existingEnrollment.studentId]);
          const localEnr = localEnrRow
            ? hydrateFromIndexedDB(localEnrRow.data)
            : existingEnrollment;
          const localStu = localStuRow ? hydrateFromIndexedDB(localStuRow.data) : undefined;

          const diffFields = computeConflictDiffs({
            localEnrollment: localEnr,
            remoteEnrollment: remoteEnr,
            localStudent: localStu,
            remoteStudent: remoteStu || undefined,
          });

          if (diffFields.length > 0) {
            const conflictData: ConflictData = {
              detectedAt: new Date().toISOString(),
              remoteUpdatedAtMs: latestRemoteMs,
              remoteUpdatedByName:
                remoteEnr.updatedByName || remoteStu?.updatedByName || 'Otro usuario',
              baseVersionMs: op.baseVersionMs,
              localStudent: localStu ? serializeForIndexedDB(localStu) : undefined,
              remoteStudent: remoteStu ? serializeForIndexedDB(remoteStu) : undefined,
              localEnrollment: serializeForIndexedDB(localEnr),
              remoteEnrollment: serializeForIndexedDB(remoteEnr),
              diffFields,
            };

            const conflictMsg = `Conflicto detectado: el registro fue modificado en la nube por ${conflictData.remoteUpdatedByName} (${diffFields.length} campo(s) en disputa).`;
            const conflictOp: SyncQueueItem = {
              ...op,
              status: 'conflict',
              attempts: op.attempts + 1,
              lastError: conflictMsg,
              lastErrorCode: 'conflict',
              conflictData,
              updatedAt: new Date().toISOString(),
            };
            await dbInstance.syncQueue.put(conflictOp);
            await markLocalRecordsSyncState({
              db: dbInstance,
              ownerUid: actor.uid,
              studentId: existingEnrollment.studentId,
              enrollmentId: existingEnrollment.id,
              syncStatus: 'conflict',
              syncError: conflictMsg,
              pendingOperationId: op.operationId,
            });
            return conflictOp;
          }
        }
      }

      if (updatedStudentInput) {
        await remote.updateStudentProfile(
          existingEnrollment.studentId,
          existingEnrollment.institutionId,
          updatedStudentInput,
          actor
        );
      }

      await remote.updateEnrollmentPlacement({
        institution,
        existing: existingEnrollment,
        offering,
        enrollmentInput,
        updatedStudentInput,
        actor,
      });

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const syncedItem: SyncQueueItem = {
        ...op,
        status: 'synced',
        attempts: op.attempts + 1,
        lastError: '',
        lastErrorCode: '',
        conflictData: undefined,
        updatedAt: nowIso,
      };
      await dbInstance.syncQueue.put(syncedItem);
      await markLocalRecordsSyncState({
        db: dbInstance,
        ownerUid: actor.uid,
        studentId: existingEnrollment.studentId,
        enrollmentId: existingEnrollment.id,
        syncStatus: 'synced',
        newUpdatedAtMs: nowMs,
      });
      await touchSyncMeta(dbInstance, actor.uid, op.institutionId, nowIso);
      return syncedItem;
    }

    if (op.operationType === 'UPDATE_STUDENT') {
      const payload = op.payload as UpdateStudentQueuePayload;
      const studentInput = hydrateFromIndexedDB(payload.studentInput);

      if (!forceOverwriteConflict && op.baseVersionMs > 0) {
        const remoteStu = await remote.getStudent(payload.studentId);
        const remoteUpdatedMs = extractTimestampMs(remoteStu?.updatedAt);
        if (remoteStu && remoteUpdatedMs > op.baseVersionMs) {
          const localStuRow = await dbInstance.students.get([actor.uid, payload.studentId]);
          const localStu = localStuRow ? hydrateFromIndexedDB(localStuRow.data) : undefined;
          const diffFields = computeConflictDiffs({
            localStudent: localStu,
            remoteStudent: remoteStu,
          });
          if (diffFields.length > 0) {
            const conflictData: ConflictData = {
              detectedAt: new Date().toISOString(),
              remoteUpdatedAtMs: remoteUpdatedMs,
              remoteUpdatedByName: remoteStu.updatedByName || 'Otro usuario',
              baseVersionMs: op.baseVersionMs,
              localStudent: localStu ? serializeForIndexedDB(localStu) : undefined,
              remoteStudent: serializeForIndexedDB(remoteStu),
              diffFields,
            };
            const conflictMsg = `Conflicto detectado en el legajo: modificado en la nube por ${conflictData.remoteUpdatedByName} (${diffFields.length} campo(s) en disputa).`;
            const conflictOp: SyncQueueItem = {
              ...op,
              status: 'conflict',
              attempts: op.attempts + 1,
              lastError: conflictMsg,
              lastErrorCode: 'conflict',
              conflictData,
              updatedAt: new Date().toISOString(),
            };
            await dbInstance.syncQueue.put(conflictOp);
            await markLocalRecordsSyncState({
              db: dbInstance,
              ownerUid: actor.uid,
              studentId: payload.studentId,
              syncStatus: 'conflict',
              syncError: conflictMsg,
              pendingOperationId: op.operationId,
            });
            return conflictOp;
          }
        }
      }

      await remote.updateStudentProfile(payload.studentId, op.institutionId, studentInput, actor);

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const syncedItem: SyncQueueItem = {
        ...op,
        status: 'synced',
        attempts: op.attempts + 1,
        lastError: '',
        lastErrorCode: '',
        conflictData: undefined,
        updatedAt: nowIso,
      };
      await dbInstance.syncQueue.put(syncedItem);
      await markLocalRecordsSyncState({
        db: dbInstance,
        ownerUid: actor.uid,
        studentId: payload.studentId,
        syncStatus: 'synced',
        newUpdatedAtMs: nowMs,
      });
      await touchSyncMeta(dbInstance, actor.uid, op.institutionId, nowIso);
      return syncedItem;
    }

    if (op.operationType === 'DELETE_ENROLLMENT') {
      const payload = op.payload as DeleteEnrollmentQueuePayload;
      const enrollment = hydrateFromIndexedDB(payload.enrollment);

      // Idempotent delete: check if already deleted remotely
      let stillExists = true;
      try {
        const remoteEnr = await remote.getEnrollment(enrollment.id);
        stillExists = Boolean(remoteEnr);
      } catch (checkErr) {
        if (isNetworkOrOfflineError(checkErr, remote.isOnline())) throw checkErr;
      }

      if (stillExists) {
        await remote.deleteEnrollment(enrollment, actor);
      }

      const nowIso = new Date().toISOString();
      const syncedItem: SyncQueueItem = {
        ...op,
        status: 'synced',
        attempts: op.attempts + 1,
        lastError: '',
        lastErrorCode: '',
        updatedAt: nowIso,
      };
      await dbInstance.syncQueue.put(syncedItem);
      await markLocalRecordsSyncState({
        db: dbInstance,
        ownerUid: actor.uid,
        enrollmentId: enrollment.id,
        syncStatus: 'synced',
        deleteEnrollmentLocally: true,
      });
      await touchSyncMeta(dbInstance, actor.uid, op.institutionId, nowIso);
      return syncedItem;
    }

    return op;
  } catch (error) {
    const errorCode = extractRawErrorCode(error);
    const errorMessage = formatSyncErrorMessage(error);
    const nowIso = new Date().toISOString();

    if (isPermissionDeniedError(error)) {
      // CRITICAL: Preserve local record, mark explicit permission_denied, NEVER discard or hide!
      const deniedOp: SyncQueueItem = {
        ...op,
        status: 'permission_denied',
        attempts: op.attempts + 1,
        lastError: errorMessage,
        lastErrorCode: 'permission-denied',
        updatedAt: nowIso,
      };
      await dbInstance.syncQueue.put(deniedOp);
      await markLocalRecordsSyncState({
        db: dbInstance,
        ownerUid: actor.uid,
        studentId: op.studentId,
        enrollmentId: op.operationType !== 'UPDATE_STUDENT' ? op.recordId : undefined,
        syncStatus: 'permission_denied',
        syncError: errorMessage,
        pendingOperationId: op.operationId,
      });
      return deniedOp;
    }

    if (isNetworkOrOfflineError(error, remote.isOnline())) {
      // Connection dropped mid-sync: revert cleanly to pending (preserving local data)
      const pendingStatus: RecordSyncStatus =
        op.operationType === 'CREATE_STUDENT_AND_ENROLLMENT' ||
        op.operationType === 'REENROLL_STUDENT'
          ? 'local_only'
          : 'pending_update';
      const pendingOp: SyncQueueItem = {
        ...op,
        status: 'pending',
        attempts: op.attempts + 1,
        lastError: 'Sin conexión a Internet. Se reintentará automáticamente al reconectar.',
        lastErrorCode: 'unavailable',
        updatedAt: nowIso,
      };
      await dbInstance.syncQueue.put(pendingOp);
      await markLocalRecordsSyncState({
        db: dbInstance,
        ownerUid: actor.uid,
        studentId: op.studentId,
        enrollmentId: op.operationType !== 'UPDATE_STUDENT' ? op.recordId : undefined,
        syncStatus: pendingStatus,
        pendingOperationId: op.operationId,
      });
      return pendingOp;
    }

    // Other validation / unexpected error: preserve local record & expose exact error
    const erroredOp: SyncQueueItem = {
      ...op,
      status: 'error',
      attempts: op.attempts + 1,
      lastError: errorMessage,
      lastErrorCode: errorCode,
      updatedAt: nowIso,
    };
    await dbInstance.syncQueue.put(erroredOp);
    await markLocalRecordsSyncState({
      db: dbInstance,
      ownerUid: actor.uid,
      studentId: op.studentId,
      enrollmentId: op.operationType !== 'UPDATE_STUDENT' ? op.recordId : undefined,
      syncStatus: 'error',
      syncError: errorMessage,
      pendingOperationId: op.operationId,
    });
    return erroredOp;
  }
}

export async function synchronizePendingQueue(params: {
  actor: AppUser;
  institutions: Institution[];
  institutionIdFilter?: string;
  includePermissionDenied?: boolean;
  db?: TucumanSchoolOfflineDB;
  remote?: RemoteSyncAdapter;
}): Promise<SyncBatchResult> {
  const dbInstance = params.db ?? offlineDb;
  const remote = params.remote ?? defaultRemoteSyncAdapter;
  const { actor, institutions, institutionIdFilter, includePermissionDenied = false } = params;

  const lockKey = `${actor.uid}::${institutionIdFilter || 'ALL'}`;
  const existingLock = activeSyncLocks.get(lockKey);
  if (existingLock) {
    return existingLock;
  }

  const run = (async (): Promise<SyncBatchResult> => {
    if (!remote.isOnline() || remote.getAuthenticatedUid() !== actor.uid) {
      return {
        processed: 0,
        synced: 0,
        permissionDenied: 0,
        conflicts: 0,
        errors: 0,
        skippedOffline: true,
        lastSyncAt: null,
      };
    }

    const institutionsById = new Map(institutions.map((i) => [i.id, i]));
    const rawItems = institutionIdFilter
      ? await dbInstance.syncQueue
          .where('[ownerUid+institutionId]')
          .equals([actor.uid, institutionIdFilter])
          .toArray()
      : await dbInstance.syncQueue.where('ownerUid').equals(actor.uid).toArray();

    const eligible = rawItems
      .filter((item) => {
        if (item.status === 'pending' || item.status === 'error') return true;
        if (includePermissionDenied && item.status === 'permission_denied') return true;
        return false;
      })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    let processed = 0;
    let synced = 0;
    let permissionDenied = 0;
    let conflicts = 0;
    let errors = 0;

    for (const item of eligible) {
      if (!remote.isOnline()) break;
      const result = await syncSingleOperation({
        operationId: item.operationId,
        actor,
        institutionsById,
        db: dbInstance,
        remote,
      });
      if (!result) continue;
      processed += 1;
      if (result.status === 'synced') synced += 1;
      else if (result.status === 'permission_denied') permissionDenied += 1;
      else if (result.status === 'conflict') conflicts += 1;
      else if (result.status === 'error') errors += 1;
    }

    const lastSyncAt = synced > 0 ? new Date().toISOString() : null;
    return {
      processed,
      synced,
      permissionDenied,
      conflicts,
      errors,
      skippedOffline: false,
      lastSyncAt,
    };
  })();

  activeSyncLocks.set(lockKey, run);
  try {
    return await run;
  } finally {
    activeSyncLocks.delete(lockKey);
  }
}

// ============================================================================
// CONFLICT RESOLUTION ACTIONS
// ============================================================================

export async function resolveConflictKeepLocal(params: {
  operationId: string;
  actor: AppUser;
  institutions: Institution[];
  db?: TucumanSchoolOfflineDB;
  remote?: RemoteSyncAdapter;
}): Promise<SyncQueueItem | null> {
  const dbInstance = params.db ?? offlineDb;
  const remote = params.remote ?? defaultRemoteSyncAdapter;
  const institutionsById = new Map(params.institutions.map((i) => [i.id, i]));
  return syncSingleOperation({
    operationId: params.operationId,
    actor: params.actor,
    institutionsById,
    db: dbInstance,
    remote,
    forceOverwriteConflict: true,
  });
}

export async function resolveConflictAcceptRemote(params: {
  operationId: string;
  actor: AppUser;
  db?: TucumanSchoolOfflineDB;
}): Promise<void> {
  const dbInstance = params.db ?? offlineDb;
  const op = await dbInstance.syncQueue.get(params.operationId);
  if (!op || op.ownerUid !== params.actor.uid || !op.conflictData) return;

  const nowIso = new Date().toISOString();
  const remoteStudent = op.conflictData.remoteStudent
    ? hydrateFromIndexedDB(op.conflictData.remoteStudent)
    : undefined;
  const remoteEnrollment = op.conflictData.remoteEnrollment
    ? hydrateFromIndexedDB(op.conflictData.remoteEnrollment)
    : undefined;

  await dbInstance.transaction(
    'rw',
    [dbInstance.students, dbInstance.enrollments, dbInstance.syncQueue, dbInstance.syncMeta],
    async () => {
      if (remoteStudent) {
        const cleanStu: Student = {
          ...remoteStudent,
          syncStatus: 'synced',
          syncError: undefined,
          pendingOperationId: undefined,
        };
        await dbInstance.students.put({
          ownerUid: params.actor.uid,
          id: remoteStudent.id,
          institutionId: remoteStudent.institutionId,
          syncStatus: 'synced',
          updatedAtMs: extractTimestampMs(remoteStudent.updatedAt),
          data: serializeForIndexedDB(cleanStu),
        });
      }

      if (remoteEnrollment) {
        const cleanEnr: Enrollment = {
          ...remoteEnrollment,
          syncStatus: 'synced',
          syncError: undefined,
          pendingOperationId: undefined,
        };
        await dbInstance.enrollments.put({
          ownerUid: params.actor.uid,
          id: remoteEnrollment.id,
          institutionId: remoteEnrollment.institutionId,
          studentId: remoteEnrollment.studentId,
          year: remoteEnrollment.year,
          syncStatus: 'synced',
          updatedAtMs: extractTimestampMs(remoteEnrollment.updatedAt),
          data: serializeForIndexedDB(cleanEnr),
        });
      }

      await dbInstance.syncQueue.put({
        ...op,
        status: 'synced',
        lastError: '',
        lastErrorCode: '',
        conflictData: undefined,
        updatedAt: nowIso,
      });

      await touchSyncMeta(dbInstance, params.actor.uid, op.institutionId, nowIso);
    }
  );
}

export async function resolveConflictMerged(params: {
  operationId: string;
  choices: Record<string, 'local' | 'remote'>;
  actor: AppUser;
  institutions: Institution[];
  db?: TucumanSchoolOfflineDB;
  remote?: RemoteSyncAdapter;
}): Promise<SyncQueueItem | null> {
  const dbInstance = params.db ?? offlineDb;
  const remote = params.remote ?? defaultRemoteSyncAdapter;
  const op = await dbInstance.syncQueue.get(params.operationId);
  if (!op || op.ownerUid !== params.actor.uid || !op.conflictData) return null;

  const conflict = op.conflictData;

  if (op.operationType === 'UPDATE_ENROLLMENT') {
    const payload = op.payload as UpdateEnrollmentQueuePayload;
    const remoteEnr = conflict.remoteEnrollment
      ? hydrateFromIndexedDB(conflict.remoteEnrollment)
      : hydrateFromIndexedDB(payload.existingEnrollment);
    const remoteStu = conflict.remoteStudent
      ? hydrateFromIndexedDB(conflict.remoteStudent)
      : undefined;

    const mergedEnrollmentInput: EnrollmentFormInput = {
      ...hydrateFromIndexedDB(payload.enrollmentInput),
    };
    let mergedOffering: CourseOffering = hydrateFromIndexedDB(payload.offering);
    const mergedStudentInput: StudentFormInput | undefined = payload.updatedStudentInput
      ? { ...hydrateFromIndexedDB(payload.updatedStudentInput) }
      : remoteStu
        ? studentToFormInput(remoteStu)
        : undefined;

    for (const diff of conflict.diffFields) {
      const choice = params.choices[`${diff.section}:${diff.field}`] ?? 'local';
      if (choice !== 'remote') continue;

      if (diff.section === 'enrollment') {
        if (diff.field === 'courseName' || diff.field === 'division' || diff.field === 'shift') {
          mergedEnrollmentInput.offeringId = remoteEnr.offeringId;
          mergedEnrollmentInput.shift = remoteEnr.shift;
          mergedOffering = {
            ...mergedOffering,
            id: remoteEnr.offeringId,
            courseOrder: remoteEnr.courseOrder,
            courseName: remoteEnr.courseName,
            division: remoteEnr.division,
            cycle: remoteEnr.cycle,
            orientation: remoteEnr.orientation,
            shift: remoteEnr.shift,
          };
        } else {
          (mergedEnrollmentInput as unknown as Record<string, unknown>)[diff.field] =
            diff.rawRemoteValue;
        }
      } else if (diff.section === 'student' && mergedStudentInput) {
        (mergedStudentInput as unknown as Record<string, unknown>)[diff.field] =
          diff.rawRemoteValue;
      }
    }

    const updatedPayload: UpdateEnrollmentQueuePayload = {
      existingEnrollment: serializeForIndexedDB(remoteEnr),
      offering: serializeForIndexedDB(mergedOffering),
      enrollmentInput: serializeForIndexedDB(mergedEnrollmentInput),
      updatedStudentInput: mergedStudentInput
        ? serializeForIndexedDB(mergedStudentInput)
        : undefined,
    };

    await dbInstance.syncQueue.put({
      ...op,
      payload: updatedPayload,
      updatedAt: new Date().toISOString(),
    });
  } else if (op.operationType === 'UPDATE_STUDENT') {
    const payload = op.payload as UpdateStudentQueuePayload;
    const mergedStudentInput: StudentFormInput = {
      ...hydrateFromIndexedDB(payload.studentInput),
    };
    for (const diff of conflict.diffFields) {
      const choice = params.choices[`${diff.section}:${diff.field}`] ?? 'local';
      if (choice === 'remote' && diff.section === 'student') {
        (mergedStudentInput as unknown as Record<string, unknown>)[diff.field] =
          diff.rawRemoteValue;
      }
    }
    await dbInstance.syncQueue.put({
      ...op,
      payload: {
        ...payload,
        studentInput: serializeForIndexedDB(mergedStudentInput),
      },
      updatedAt: new Date().toISOString(),
    });
  }

  const institutionsById = new Map(params.institutions.map((i) => [i.id, i]));
  return syncSingleOperation({
    operationId: params.operationId,
    actor: params.actor,
    institutionsById,
    db: dbInstance,
    remote,
    forceOverwriteConflict: true,
  });
}

export async function discardQueuedOperation(params: {
  operationId: string;
  ownerUid: string;
  db?: TucumanSchoolOfflineDB;
}): Promise<void> {
  const dbInstance = params.db ?? offlineDb;
  const op = await dbInstance.syncQueue.get(params.operationId);
  if (!op || op.ownerUid !== params.ownerUid) return;

  await dbInstance.transaction(
    'rw',
    [dbInstance.students, dbInstance.enrollments, dbInstance.syncQueue],
    async () => {
      if (op.operationType === 'CREATE_STUDENT_AND_ENROLLMENT') {
        await dbInstance.enrollments.delete([params.ownerUid, op.recordId]);
        await dbInstance.students.delete([params.ownerUid, op.studentId]);
      } else if (op.operationType === 'REENROLL_STUDENT') {
        await dbInstance.enrollments.delete([params.ownerUid, op.recordId]);
      } else {
        // Restore previous synced status flags so next cloud refresh reconciles
        await markLocalRecordsSyncState({
          db: dbInstance,
          ownerUid: params.ownerUid,
          studentId: op.studentId,
          enrollmentId: op.operationType !== 'UPDATE_STUDENT' ? op.recordId : undefined,
          syncStatus: 'synced',
        });
      }
      await dbInstance.syncQueue.delete(op.operationId);
    }
  );
}

// ============================================================================
// SYNC QUEUE INSPECTION & SUMMARY TELEMETRY
// ============================================================================

export async function getSyncQueueForInstitution(
  ownerUid: string,
  institutionId: string,
  dbInstance: TucumanSchoolOfflineDB = offlineDb
): Promise<SyncQueueItem[]> {
  const rows = await dbInstance.syncQueue
    .where('[ownerUid+institutionId]')
    .equals([ownerUid, institutionId])
    .toArray();
  return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getSyncSummary(params: {
  ownerUid: string;
  institutionId: string;
  isOnline: boolean;
  isSyncing: boolean;
  db?: TucumanSchoolOfflineDB;
}): Promise<SyncSummary> {
  const dbInstance = params.db ?? offlineDb;
  const { ownerUid, institutionId, isOnline, isSyncing } = params;

  const [enrollments, queueItems, meta] = await Promise.all([
    dbInstance.enrollments
      .where('[ownerUid+institutionId]')
      .equals([ownerUid, institutionId])
      .toArray(),
    dbInstance.syncQueue
      .where('[ownerUid+institutionId]')
      .equals([ownerUid, institutionId])
      .toArray(),
    dbInstance.syncMeta.get(buildSyncMetaKey(ownerUid, institutionId)),
  ]);

  let pendingCount = 0;
  let errorCount = 0;
  let permissionDeniedCount = 0;
  let conflictCount = 0;

  for (const op of queueItems) {
    if (op.status === 'pending' || op.status === 'syncing') pendingCount += 1;
    else if (op.status === 'permission_denied') permissionDeniedCount += 1;
    else if (op.status === 'conflict') conflictCount += 1;
    else if (op.status === 'error') errorCount += 1;
  }

  const syncedCount = enrollments.filter((e) => e.syncStatus === 'synced').length;

  return {
    isOnline,
    isSyncing,
    localRecordsCount: enrollments.length,
    pendingCount,
    syncedCount,
    errorCount,
    permissionDeniedCount,
    conflictCount,
    lastSyncAt: meta?.lastSyncAt ?? null,
  };
}

import type {
  AcademicYear,
  CourseOffering,
  Enrollment,
  EnrollmentFormInput,
  Student,
  StudentFormInput,
} from './school';

/**
 * Local-only synchronization status attached to Student and Enrollment records
 * in IndexedDB and in-memory UI state. NEVER written to Firestore documents.
 */
export type RecordSyncStatus =
  | 'synced'
  | 'local_only'
  | 'pending_update'
  | 'syncing'
  | 'permission_denied'
  | 'conflict'
  | 'error';

export type SyncOperationType =
  | 'CREATE_STUDENT_AND_ENROLLMENT'
  | 'REENROLL_STUDENT'
  | 'UPDATE_ENROLLMENT'
  | 'UPDATE_STUDENT'
  | 'DELETE_ENROLLMENT';

export type SyncOperationStatus =
  | 'pending'
  | 'syncing'
  | 'synced'
  | 'permission_denied'
  | 'conflict'
  | 'error';

export interface ConflictDiffField {
  field: string;
  section: 'student' | 'enrollment';
  label: string;
  localValue: string;
  remoteValue: string;
  rawLocalValue: unknown;
  rawRemoteValue: unknown;
}

export interface ConflictData {
  detectedAt: string;
  remoteUpdatedAtMs: number;
  remoteUpdatedByName: string;
  baseVersionMs: number;
  localStudent?: Student;
  remoteStudent?: Student;
  localEnrollment?: Enrollment;
  remoteEnrollment?: Enrollment;
  diffFields: ConflictDiffField[];
}

export interface CreateStudentAndEnrollmentQueuePayload {
  presetStudentId: string;
  presetEnrollmentId: string;
  presetPermanentCode: string;
  presetEnrollmentNumber: string;
  academicYear: AcademicYear;
  offering: CourseOffering;
  studentInput: StudentFormInput;
  enrollmentInput: EnrollmentFormInput;
}

export interface ReenrollStudentQueuePayload {
  presetEnrollmentId: string;
  presetEnrollmentNumber: string;
  studentSnapshot: Student;
  updatedStudentInput: StudentFormInput;
  academicYear: AcademicYear;
  offering: CourseOffering;
  enrollmentInput: EnrollmentFormInput;
}

export interface UpdateEnrollmentQueuePayload {
  existingEnrollment: Enrollment;
  offering: CourseOffering;
  enrollmentInput: EnrollmentFormInput;
  updatedStudentInput?: StudentFormInput;
}

export interface UpdateStudentQueuePayload {
  studentId: string;
  studentInput: StudentFormInput;
}

export interface DeleteEnrollmentQueuePayload {
  enrollment: Enrollment;
}

export type SyncQueuePayload =
  | CreateStudentAndEnrollmentQueuePayload
  | ReenrollStudentQueuePayload
  | UpdateEnrollmentQueuePayload
  | UpdateStudentQueuePayload
  | DeleteEnrollmentQueuePayload;

export interface SyncQueueItem {
  operationId: string;
  recordId: string;
  studentId: string;
  institutionId: string;
  institutionName: string;
  ownerUid: string;
  responsibleUid: string;
  responsibleName: string;
  responsibleEmail: string;
  operationType: SyncOperationType;
  recordLabel: string;
  status: SyncOperationStatus;
  attempts: number;
  lastError: string;
  lastErrorCode: string;
  createdAt: string;
  updatedAt: string;
  baseVersionMs: number;
  payload: SyncQueuePayload;
  conflictData?: ConflictData;
}

export interface SyncSummary {
  isOnline: boolean;
  isSyncing: boolean;
  localRecordsCount: number;
  pendingCount: number;
  syncedCount: number;
  errorCount: number;
  permissionDeniedCount: number;
  conflictCount: number;
  lastSyncAt: string | null;
}

export interface HybridMutationOutcome<T> {
  data: T;
  syncStatus: RecordSyncStatus;
  operationId?: string;
  errorMessage?: string;
}

export interface SyncBatchResult {
  processed: number;
  synced: number;
  permissionDenied: number;
  conflicts: number;
  errors: number;
  skippedOffline: boolean;
  lastSyncAt: string | null;
}

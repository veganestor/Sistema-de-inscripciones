import Dexie, { type Table } from 'dexie';
import type { Timestamp } from 'firebase/firestore';
import type {
  AcademicYear,
  AppUser,
  AuditLogEntry,
  CourseOffering,
  Enrollment,
  Institution,
  Student,
} from '../types/school';
import type { RecordSyncStatus, SyncQueueItem } from '../types/offline';

/**
 * Non-sensitive offline user profile snapshot.
 * SECURITY GUARANTEE: NEVER stores passwords, OAuth tokens, refresh tokens, or API keys.
 */
export interface CachedUserProfile {
  uid: string;
  id: string;
  fullName: string;
  username: string;
  email: string;
  jobTitle: string;
  institutionId: string;
  role: AppUser['role'];
  status: AppUser['status'];
  permissions: AppUser['permissions'];
  cachedAt: string;
}

export interface StoredInstitution {
  ownerUid: string;
  id: string;
  data: Institution;
  cachedAt: string;
}

export interface StoredAcademicYear {
  ownerUid: string;
  id: string;
  institutionId: string;
  year: number;
  data: AcademicYear;
}

export interface StoredCourseOffering {
  ownerUid: string;
  id: string;
  institutionId: string;
  year: number;
  data: CourseOffering;
}

export interface StoredStudent {
  ownerUid: string;
  id: string;
  institutionId: string;
  syncStatus: RecordSyncStatus;
  updatedAtMs: number;
  data: Student;
}

export interface StoredEnrollment {
  ownerUid: string;
  id: string;
  institutionId: string;
  studentId: string;
  year: number;
  syncStatus: RecordSyncStatus;
  updatedAtMs: number;
  data: Enrollment;
}

export interface StoredAuditLog {
  ownerUid: string;
  id: string;
  institutionId: string;
  createdAtMs: number;
  data: AuditLogEntry;
}

export interface SyncMetaRecord {
  key: string;
  ownerUid: string;
  institutionId: string;
  lastSyncAt: string | null;
  lastCloudRefreshAt: string | null;
}

// ============================================================================
// SAFE FIRESTORE TIMESTAMP SERIALIZATION FOR INDEXEDDB
// ============================================================================

interface SerializedOfflineTimestamp {
  __offlineTsMs: number;
}

function isTimestampLike(value: unknown): value is { toMillis: () => number } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'toMillis' in value &&
    typeof (value as { toMillis?: unknown }).toMillis === 'function'
  );
}

function isRawSecondsTimestamp(
  value: unknown
): value is { seconds: number; nanoseconds?: number } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'seconds' in value &&
    typeof (value as { seconds?: unknown }).seconds === 'number' &&
    Object.keys(value).length <= 3
  );
}

export function makeOfflineTimestamp(ms: number): Timestamp {
  const safeMs = Number.isFinite(ms) ? ms : Date.now();
  const seconds = Math.floor(safeMs / 1000);
  const nanoseconds = Math.floor((safeMs % 1000) * 1_000_000);
  return {
    seconds,
    nanoseconds,
    toMillis: () => safeMs,
    toDate: () => new Date(safeMs),
    isEqual: (other: Timestamp) =>
      typeof other?.toMillis === 'function' && other.toMillis() === safeMs,
    valueOf: () => String(safeMs),
    toJSON: () => ({ seconds, nanoseconds }),
  } as unknown as Timestamp;
}

export function extractTimestampMs(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (isTimestampLike(ts)) {
    try {
      return ts.toMillis();
    } catch {
      return 0;
    }
  }
  if (typeof ts === 'object' && ts !== null && '__offlineTsMs' in ts) {
    const v = (ts as SerializedOfflineTimestamp).__offlineTsMs;
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
  }
  if (isRawSecondsTimestamp(ts)) {
    return ts.seconds * 1000 + Math.floor((ts.nanoseconds || 0) / 1_000_000);
  }
  return 0;
}

export function serializeForIndexedDB<T>(input: T): T {
  if (input === null || input === undefined) return input;
  if (typeof input !== 'object') return input;

  if (isTimestampLike(input)) {
    return { __offlineTsMs: input.toMillis() } as unknown as T;
  }
  if (input instanceof Date) {
    return { __offlineTsMs: input.getTime() } as unknown as T;
  }
  if (Array.isArray(input)) {
    return input.map((item) => serializeForIndexedDB(item)) as unknown as T;
  }
  if (isRawSecondsTimestamp(input) && !('id' in input)) {
    return {
      __offlineTsMs: input.seconds * 1000 + Math.floor((input.nanoseconds || 0) / 1_000_000),
    } as unknown as T;
  }

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (typeof v === 'function' || v === undefined) continue;
    out[k] = serializeForIndexedDB(v);
  }
  return out as T;
}

export function hydrateFromIndexedDB<T>(input: T): T {
  if (input === null || input === undefined) return input;
  if (typeof input !== 'object') return input;

  if ('__offlineTsMs' in (input as Record<string, unknown>)) {
    const ms = (input as unknown as SerializedOfflineTimestamp).__offlineTsMs;
    return makeOfflineTimestamp(ms) as unknown as T;
  }
  if (Array.isArray(input)) {
    return input.map((item) => hydrateFromIndexedDB(item)) as unknown as T;
  }

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    out[k] = hydrateFromIndexedDB(v);
  }
  return out as T;
}

// ============================================================================
// DEXIE PERSISTENT DATABASE (STRICT MULTI-ACCOUNT & MULTI-INSTITUTION SCOPING)
// ============================================================================

export const DEFAULT_OFFLINE_DB_NAME = 'TucumanSchoolOfflineDB';

export class TucumanSchoolOfflineDB extends Dexie {
  userProfiles!: Table<CachedUserProfile, string>;
  institutions!: Table<StoredInstitution, [string, string]>;
  academicYears!: Table<StoredAcademicYear, [string, string]>;
  courseOfferings!: Table<StoredCourseOffering, [string, string]>;
  students!: Table<StoredStudent, [string, string]>;
  enrollments!: Table<StoredEnrollment, [string, string]>;
  auditLogs!: Table<StoredAuditLog, [string, string]>;
  syncQueue!: Table<SyncQueueItem, string>;
  syncMeta!: Table<SyncMetaRecord, string>;

  constructor(dbName: string = DEFAULT_OFFLINE_DB_NAME) {
    super(dbName);
    this.version(1).stores({
      userProfiles: '&uid, email, institutionId, cachedAt',
      institutions: '&[ownerUid+id], ownerUid, id',
      academicYears: '&[ownerUid+id], ownerUid, institutionId, [ownerUid+institutionId]',
      courseOfferings: '&[ownerUid+id], ownerUid, institutionId, [ownerUid+institutionId]',
      students: '&[ownerUid+id], ownerUid, institutionId, [ownerUid+institutionId], syncStatus',
      enrollments:
        '&[ownerUid+id], ownerUid, institutionId, [ownerUid+institutionId], studentId, year, syncStatus',
      auditLogs: '&[ownerUid+id], ownerUid, institutionId, [ownerUid+institutionId]',
      syncQueue:
        '&operationId, ownerUid, institutionId, [ownerUid+institutionId], [ownerUid+status], recordId, createdAt',
      syncMeta: '&key, ownerUid, institutionId',
    });
  }
}

export const offlineDb = new TucumanSchoolOfflineDB(DEFAULT_OFFLINE_DB_NAME);

export function buildSyncMetaKey(ownerUid: string, institutionId: string): string {
  return `${ownerUid}::${institutionId}`;
}

export function sanitizeUserForOfflineCache(user: AppUser): CachedUserProfile {
  return {
    uid: user.uid,
    id: user.id,
    fullName: user.fullName,
    username: user.username,
    email: user.email,
    jobTitle: user.jobTitle,
    institutionId: user.institutionId,
    role: user.role,
    status: user.status,
    permissions: { ...user.permissions },
    cachedAt: new Date().toISOString(),
  };
}

export async function saveCachedUserProfile(
  user: AppUser,
  dbInstance: TucumanSchoolOfflineDB = offlineDb
): Promise<void> {
  await dbInstance.userProfiles.put(sanitizeUserForOfflineCache(user));
}

export async function getCachedUserProfile(
  uid: string,
  dbInstance: TucumanSchoolOfflineDB = offlineDb
): Promise<AppUser | null> {
  const row = await dbInstance.userProfiles.get(uid);
  if (!row) return null;
  return {
    id: row.id,
    uid: row.uid,
    fullName: row.fullName,
    username: row.username,
    email: row.email,
    jobTitle: row.jobTitle,
    institutionId: row.institutionId,
    role: row.role,
    status: row.status,
    permissions: { ...row.permissions },
    createdAt: null,
    updatedAt: null,
  };
}

export async function saveCachedInstitutions(
  ownerUid: string,
  institutions: Institution[],
  dbInstance: TucumanSchoolOfflineDB = offlineDb
): Promise<void> {
  const now = new Date().toISOString();
  await dbInstance.transaction('rw', dbInstance.institutions, async () => {
    await dbInstance.institutions.where('ownerUid').equals(ownerUid).delete();
    if (institutions.length > 0) {
      await dbInstance.institutions.bulkPut(
        institutions.map((inst) => ({
          ownerUid,
          id: inst.id,
          data: serializeForIndexedDB(inst),
          cachedAt: now,
        }))
      );
    }
  });
}

export async function getCachedInstitutions(
  ownerUid: string,
  dbInstance: TucumanSchoolOfflineDB = offlineDb
): Promise<Institution[]> {
  const rows = await dbInstance.institutions.where('ownerUid').equals(ownerUid).toArray();
  return rows
    .map((r) => hydrateFromIndexedDB(r.data))
    .sort((a, b) => a.officialName.localeCompare(b.officialName, 'es'));
}

export async function getUnsyncedQueueCountForUser(
  ownerUid: string,
  dbInstance: TucumanSchoolOfflineDB = offlineDb
): Promise<number> {
  const items = await dbInstance.syncQueue.where('ownerUid').equals(ownerUid).toArray();
  return items.filter((item) => item.status !== 'synced').length;
}

/**
 * Safe logout cleanup options:
 * - keepPendingLocked = true: Clears non-pending cached snapshots for this user while
 *   preserving pending queue items and unsynced local records strictly locked to `ownerUid`.
 *   Other users signing in on the same browser will NEVER see them.
 * - keepPendingLocked = false: Explicitly purges all local data & pending queue for `ownerUid`.
 */
export async function clearUserLocalDataOnLogout(
  ownerUid: string,
  options: { keepPendingLocked: boolean },
  dbInstance: TucumanSchoolOfflineDB = offlineDb
): Promise<void> {
  await dbInstance.transaction(
    'rw',
    [
      dbInstance.userProfiles,
      dbInstance.institutions,
      dbInstance.academicYears,
      dbInstance.courseOfferings,
      dbInstance.students,
      dbInstance.enrollments,
      dbInstance.auditLogs,
      dbInstance.syncQueue,
      dbInstance.syncMeta,
    ],
    async () => {
      if (!options.keepPendingLocked) {
        await dbInstance.userProfiles.delete(ownerUid);
        await dbInstance.institutions.where('ownerUid').equals(ownerUid).delete();
        await dbInstance.academicYears.where('ownerUid').equals(ownerUid).delete();
        await dbInstance.courseOfferings.where('ownerUid').equals(ownerUid).delete();
        await dbInstance.students.where('ownerUid').equals(ownerUid).delete();
        await dbInstance.enrollments.where('ownerUid').equals(ownerUid).delete();
        await dbInstance.auditLogs.where('ownerUid').equals(ownerUid).delete();
        await dbInstance.syncQueue.where('ownerUid').equals(ownerUid).delete();
        await dbInstance.syncMeta.where('ownerUid').equals(ownerUid).delete();
        return;
      }

      // Preserve pending queue items & the local records they reference (strictly keyed by ownerUid),
      // while removing non-pending cached cloud snapshots and audit logs from this device.
      await dbInstance.auditLogs.where('ownerUid').equals(ownerUid).delete();

      const allStudents = await dbInstance.students.where('ownerUid').equals(ownerUid).toArray();
      const syncedStudentKeys = allStudents
        .filter((s) => s.syncStatus === 'synced')
        .map((s) => [s.ownerUid, s.id] as [string, string]);
      if (syncedStudentKeys.length > 0) {
        await dbInstance.students.bulkDelete(syncedStudentKeys);
      }

      const allEnrollments = await dbInstance.enrollments
        .where('ownerUid')
        .equals(ownerUid)
        .toArray();
      const syncedEnrollmentKeys = allEnrollments
        .filter((e) => e.syncStatus === 'synced')
        .map((e) => [e.ownerUid, e.id] as [string, string]);
      if (syncedEnrollmentKeys.length > 0) {
        await dbInstance.enrollments.bulkDelete(syncedEnrollmentKeys);
      }
    }
  );
}

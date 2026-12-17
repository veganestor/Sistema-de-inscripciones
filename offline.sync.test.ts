/**
 * Automated verification suite for Hybrid Offline Mode (IndexedDB / Dexie.js)
 * and Automatic Firebase Synchronization Engine.
 *
 * Covers all 9 mandatory scenarios + conflict detection/resolution + multi-tenant isolation.
 */
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {
  clearUserLocalDataOnLogout,
  getCachedUserProfile,
  makeOfflineTimestamp,
  saveCachedUserProfile,
  TucumanSchoolOfflineDB,
} from './src/lib/offlineDb';
import {
  createStudentAndEnrollmentHybrid,
  getSyncQueueForInstitution,
  getSyncSummary,
  readLocalWorkspace,
  resolveConflictMerged,
  syncCloudSnapshotToLocalDb,
  synchronizePendingQueue,
  updateEnrollmentAndStudentHybrid,
  type RemoteSyncAdapter,
} from './src/services/offlineSyncService';
import { buildDefaultTemplateConfig, createDefaultShiftsConfig, getDefaultPermissionsForRole } from './src/lib/tucumanTemplates';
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
} from './src/types/school';

const ADMIN_UID = '16nPKv9abvh1ff7aDt8mucDwmY62';
const ADMIN_EMAIL = 'escuelasecundarialosbulacio@gmail.com';
const OTHER_UID = 'other_user_uid_999';
const INST_A_ID = 'inst_los_bulacio';
const INST_B_ID = 'inst_escuela_primaria_tucuman';

const ADMIN_USER: AppUser = {
  id: ADMIN_UID,
  uid: ADMIN_UID,
  fullName: 'Secretaría Los Bulacio',
  username: 'secretaria_bulacio',
  email: ADMIN_EMAIL,
  jobTitle: 'Administrador General del Sistema',
  institutionId: INST_A_ID,
  role: 'ADMINISTRADOR_GENERAL',
  status: 'active',
  permissions: getDefaultPermissionsForRole('ADMINISTRADOR_GENERAL'),
};

const READONLY_USER: AppUser = {
  id: 'consulta_uid',
  uid: 'consulta_uid',
  fullName: 'Usuario Consulta',
  username: 'consulta',
  email: 'consulta@tucuman.edu.ar',
  jobTitle: 'Preceptor',
  institutionId: INST_A_ID,
  role: 'CONSULTA',
  status: 'active',
  permissions: getDefaultPermissionsForRole('CONSULTA'),
};

const INSTITUTION_A: Institution = {
  id: INST_A_ID,
  officialName: 'Escuela Secundaria de Los Bulacio',
  shortName: 'ESLB',
  educationLevel: 'Educación Secundaria',
  modality: 'Educación Común',
  province: 'Tucumán',
  department: 'Cruz Alta',
  locality: 'Los Bulacio',
  address: 'Ruta Provincial 321',
  cue: '900123400',
  phone: '381-4000000',
  email: ADMIN_EMAIL,
  directorName: 'Prof. Director',
  viceDirectorName: '',
  logoDataUrl: '',
  currentYear: 2027,
  nextStudentNumber: 10,
  nextEnrollmentSeq: 10,
  extraNotes: '',
  active: true,
  templateConfig: buildDefaultTemplateConfig('Educación Secundaria', 'los_bulacio_secundaria'),
  shiftsConfig: createDefaultShiftsConfig(),
  createdByUid: ADMIN_UID,
};

const ACADEMIC_YEAR_2027: AcademicYear = {
  id: `${INST_A_ID}_2027`,
  institutionId: INST_A_ID,
  ownerId: ADMIN_UID,
  year: 2027,
  label: 'Ciclo Lectivo 2027',
  status: 'abierto',
  notes: '',
};

const OFFERING_1A_MANANA: CourseOffering = {
  id: 'off_2027_1a_manana',
  institutionId: INST_A_ID,
  ownerId: ADMIN_UID,
  academicYearDocId: ACADEMIC_YEAR_2027.id,
  year: 2027,
  courseOrder: 1,
  courseName: '1.º Año',
  division: 'A',
  cycle: 'Ciclo Básico',
  orientation: 'General',
  shift: 'Mañana',
  capacity: 35,
  active: true,
};

function makeStudentInput(dni: string, lastName: string, firstName: string): StudentFormInput {
  const ext = createEmptyExtendedInfo();
  ext.birthPlace = 'San Miguel de Tucumán';
  ext.distanceToSchool = '2 km';
  ext.transportMode = 'Colectivo';
  ext.mother.fullName = 'María Pérez';
  ext.mother.dni = '28456789';
  ext.father.fullName = 'Carlos Gómez';
  return {
    dni,
    lastName,
    firstName,
    birthDate: '2014-05-12',
    gender: 'Femenino',
    nationality: 'Argentina',
    address: 'Calle Principal 123',
    locality: 'Los Bulacio',
    phone: '381-5123456',
    email: 'familia@example.com',
    guardianName: 'María Pérez',
    guardianRelation: 'Madre',
    guardianDni: '28456789',
    guardianPhone: '381-5123456',
    guardianAltPhone: '',
    healthInsurance: 'Subsidio de Salud',
    medicalNotes: '',
    originSchool: 'Escuela Primaria N.º 12',
    extendedInfo: ext,
  };
}

function makeEnrollmentInput(shift = 'Mañana'): EnrollmentFormInput {
  return {
    offeringId: OFFERING_1A_MANANA.id,
    shift,
    enrollmentType: 'Ingresante',
    status: 'Confirmada',
    enrollmentDate: '2027-02-20',
    docDni: true,
    docBirthCert: true,
    docSchoolCert: true,
    docMedical: false,
    docCuil: true,
    docPhoto: false,
    isRepeater: false,
    observations: 'Inscripción realizada en jornada sin conectividad.',
  };
}

/**
 * Deterministic in-memory Firestore simulator enforcing doc-ID idempotency,
 * permission-denied simulation, and remote concurrent updates.
 */
function createMockFirebaseRemote() {
  let online = false;
  let authUid: string | null = ADMIN_UID;
  let rejectWithPermissionDenied = false;
  let writeCount = 0;

  const remoteStudents = new Map<string, Student>();
  const remoteEnrollments = new Map<string, Enrollment>();

  const adapter: RemoteSyncAdapter = {
    isOnline: () => online,
    getAuthenticatedUid: () => authUid,
    getStudent: async (id) => remoteStudents.get(id) ?? null,
    getEnrollment: async (id) => remoteEnrollments.get(id) ?? null,
    createStudentAndEnrollment: async (params) => {
      if (!online) throw Object.assign(new Error('Failed to get document because the client is offline.'), { code: 'unavailable' });
      if (rejectWithPermissionDenied) {
        throw Object.assign(
          new Error(
            JSON.stringify({
              error: 'Missing or insufficient permissions.',
              operationType: 'create',
              path: `enrollments/${params.presetStudentId}_${params.academicYear.year}`,
            })
          ),
          { code: 'permission-denied' }
        );
      }

      const enrollmentId = `${params.presetStudentId}_${params.academicYear.year}`;
      writeCount += 1;

      const nowTs = makeOfflineTimestamp(Date.now());
      if (!params.skipIfStudentExists) {
        remoteStudents.set(params.presetStudentId, {
          id: params.presetStudentId,
          institutionId: params.institution.id,
          ownerId: params.actor.uid,
          permanentCode: params.presetPermanentCode,
          ...params.studentInput,
          createdByUid: params.actor.uid,
          createdByName: params.actor.fullName,
          updatedByUid: params.actor.uid,
          updatedByName: params.actor.fullName,
          createdAt: nowTs,
          updatedAt: nowTs,
        });
      }

      remoteEnrollments.set(enrollmentId, {
        id: enrollmentId,
        institutionId: params.institution.id,
        ownerId: params.actor.uid,
        enrollmentNumber: params.presetEnrollmentNumber,
        studentId: params.presetStudentId,
        studentPermanentCode: params.presetPermanentCode,
        academicYearDocId: params.academicYear.id,
        year: params.academicYear.year,
        offeringId: params.offering.id,
        courseOrder: params.offering.courseOrder,
        courseName: params.offering.courseName,
        division: params.offering.division,
        cycle: params.offering.cycle,
        orientation: params.offering.orientation,
        shift: params.enrollmentInput.shift,
        enrollmentType: params.enrollmentInput.enrollmentType,
        status: params.enrollmentInput.status,
        enrollmentDate: params.enrollmentInput.enrollmentDate,
        docDni: params.enrollmentInput.docDni,
        docBirthCert: params.enrollmentInput.docBirthCert,
        docSchoolCert: params.enrollmentInput.docSchoolCert,
        docMedical: params.enrollmentInput.docMedical,
        docCuil: params.enrollmentInput.docCuil,
        docPhoto: params.enrollmentInput.docPhoto,
        isRepeater: params.enrollmentInput.isRepeater,
        observations: params.enrollmentInput.observations,
        studentDni: params.studentInput.dni,
        studentLastName: params.studentInput.lastName,
        studentFirstName: params.studentInput.firstName,
        snapshotAddress: params.studentInput.address,
        snapshotLocality: params.studentInput.locality,
        snapshotPhone: params.studentInput.phone,
        snapshotGuardianName: params.studentInput.guardianName,
        snapshotGuardianRelation: params.studentInput.guardianRelation,
        snapshotGuardianDni: params.studentInput.guardianDni,
        snapshotGuardianPhone: params.studentInput.guardianPhone,
        createdByUid: params.actor.uid,
        createdByName: params.actor.fullName,
        updatedByUid: params.actor.uid,
        updatedByName: params.actor.fullName,
        lastModificationType: 'Creación',
        createdAt: nowTs,
        updatedAt: nowTs,
      });

      return {
        studentId: params.presetStudentId,
        enrollmentId,
        permanentCode: params.presetPermanentCode,
        enrollmentNumber: params.presetEnrollmentNumber,
      };
    },
    reenrollStudent: async () => {
      throw new Error('Not needed in this test');
    },
    updateStudentProfile: async (studentId, _instId, input, actor) => {
      if (rejectWithPermissionDenied) {
        throw Object.assign(new Error('Missing or insufficient permissions.'), {
          code: 'permission-denied',
        });
      }
      const existing = remoteStudents.get(studentId);
      assert(existing, 'Remote student should exist before update');
      remoteStudents.set(studentId, {
        ...existing,
        ...input,
        updatedByUid: actor.uid,
        updatedByName: actor.fullName,
        updatedAt: makeOfflineTimestamp(Date.now()),
      });
    },
    updateEnrollmentPlacement: async ({ existing, offering, enrollmentInput, updatedStudentInput, actor }) => {
      if (rejectWithPermissionDenied) {
        throw Object.assign(new Error('Missing or insufficient permissions.'), {
          code: 'permission-denied',
        });
      }
      const current = remoteEnrollments.get(existing.id) || existing;
      remoteEnrollments.set(existing.id, {
        ...current,
        offeringId: offering.id,
        courseName: offering.courseName,
        division: offering.division,
        shift: enrollmentInput.shift,
        status: enrollmentInput.status,
        enrollmentType: enrollmentInput.enrollmentType,
        docDni: enrollmentInput.docDni,
        docBirthCert: enrollmentInput.docBirthCert,
        docSchoolCert: enrollmentInput.docSchoolCert,
        docMedical: enrollmentInput.docMedical,
        docCuil: enrollmentInput.docCuil,
        docPhoto: enrollmentInput.docPhoto,
        observations: enrollmentInput.observations,
        studentLastName: updatedStudentInput?.lastName ?? current.studentLastName,
        studentFirstName: updatedStudentInput?.firstName ?? current.studentFirstName,
        snapshotAddress: updatedStudentInput?.address ?? current.snapshotAddress,
        updatedByUid: actor.uid,
        updatedByName: actor.fullName,
        updatedAt: makeOfflineTimestamp(Date.now()),
      });
    },
    deleteEnrollment: async (enrollment) => {
      remoteEnrollments.delete(enrollment.id);
    },
  };

  return {
    adapter,
    setOnline: (v: boolean) => {
      online = v;
    },
    setAuthUid: (uid: string | null) => {
      authUid = uid;
    },
    setRejectPermissionDenied: (v: boolean) => {
      rejectWithPermissionDenied = v;
    },
    getWriteCount: () => writeCount,
    remoteStudents,
    remoteEnrollments,
  };
}

async function runTests() {
  const dbName = `TestOfflineDB_${Date.now()}`;
  const mock = createMockFirebaseRemote();
  let db = new TucumanSchoolOfflineDB(dbName);

  // Seed initial cached cloud catalog (academic year + offering) as if synced previously online
  await saveCachedUserProfile(ADMIN_USER, db);
  await syncCloudSnapshotToLocalDb(
    ADMIN_UID,
    INST_A_ID,
    {
      academicYears: [ACADEMIC_YEAR_2027],
      offerings: [OFFERING_1A_MANANA],
      students: [],
      enrollments: [],
      auditLogs: [],
    },
    db
  );

  // =========================================================================
  // TEST 1: Register a student while OFFLINE
  // =========================================================================
  mock.setOnline(false);
  const offlineCreate = await createStudentAndEnrollmentHybrid(
    {
      institution: INSTITUTION_A,
      actor: ADMIN_USER,
      academicYear: ACADEMIC_YEAR_2027,
      offering: OFFERING_1A_MANANA,
      studentInput: makeStudentInput('48123456', 'Gómez', 'Lucía'),
      enrollmentInput: makeEnrollmentInput('Mañana'),
    },
    { db, remote: mock.adapter }
  );

  assert.equal(offlineCreate.syncStatus, 'local_only', 'Offline registration must be marked local_only, NEVER synced');
  assert.equal(mock.remoteEnrollments.size, 0, 'Nothing should be sent to Firebase while offline');
  console.log('✓ Test 1 passed: Student & enrollment saved offline as local_only');

  // =========================================================================
  // TEST 2 & 3: Close and reopen app (fresh Dexie instance) -> Verify persistence
  // =========================================================================
  db.close();
  db = new TucumanSchoolOfflineDB(dbName);

  const reopenedWorkspace = await readLocalWorkspace(ADMIN_UID, INST_A_ID, db);
  assert.equal(reopenedWorkspace.students.length, 1, 'Student must persist across app close/reopen');
  assert.equal(reopenedWorkspace.enrollments.length, 1, 'Enrollment must persist across app close/reopen');
  assert.equal(reopenedWorkspace.students[0].lastName, 'Gómez');
  assert.equal(reopenedWorkspace.students[0].extendedInfo?.mother.fullName, 'María Pérez');
  assert.equal(reopenedWorkspace.enrollments[0].shift, 'Mañana');
  assert.equal(reopenedWorkspace.enrollments[0].syncStatus, 'local_only');
  assert.equal(reopenedWorkspace.enrollments[0].docDni, true);

  const reopenedQueue = await getSyncQueueForInstitution(ADMIN_UID, INST_A_ID, db);
  assert.equal(reopenedQueue.length, 1);
  assert.equal(reopenedQueue[0].status, 'pending');
  console.log('✓ Test 2 & 3 passed: Data & sync queue persisted across DB close and reopen');

  // =========================================================================
  // TEST 4, 5 & 6: Restore connectivity -> Sync pending -> Verify in Firebase
  // =========================================================================
  mock.setOnline(true);
  const syncResult1 = await synchronizePendingQueue({
    actor: ADMIN_USER,
    institutions: [INSTITUTION_A],
    db,
    remote: mock.adapter,
  });

  assert.equal(syncResult1.processed, 1);
  assert.equal(syncResult1.synced, 1);
  assert.equal(syncResult1.permissionDenied, 0);
  assert.equal(mock.remoteStudents.size, 1, 'Student must arrive in Firebase');
  assert.equal(mock.remoteEnrollments.size, 1, 'Enrollment must arrive in Firebase');
  assert(
    mock.remoteEnrollments.has(offlineCreate.data.enrollmentId),
    'Firebase enrollment must use deterministic enrollmentId'
  );

  const postSyncWorkspace = await readLocalWorkspace(ADMIN_UID, INST_A_ID, db);
  assert.equal(postSyncWorkspace.enrollments[0].syncStatus, 'synced');
  assert.equal(postSyncWorkspace.students[0].syncStatus, 'synced');
  console.log('✓ Test 4, 5 & 6 passed: Connectivity restored, pending record synced cleanly to Firebase');

  // =========================================================================
  // TEST 7 & 8: Simulate Firebase permission-denied -> Preserve local & show exact error
  // =========================================================================
  mock.setOnline(false);
  const secondOffline = await createStudentAndEnrollmentHybrid(
    {
      institution: INSTITUTION_A,
      actor: ADMIN_USER,
      academicYear: ACADEMIC_YEAR_2027,
      offering: OFFERING_1A_MANANA,
      studentInput: makeStudentInput('49555666', 'Fernández', 'Mateo'),
      enrollmentInput: makeEnrollmentInput('Mañana'),
    },
    { db, remote: mock.adapter }
  );
  assert.equal(secondOffline.syncStatus, 'local_only');

  mock.setOnline(true);
  mock.setRejectPermissionDenied(true);

  const deniedSync = await synchronizePendingQueue({
    actor: ADMIN_USER,
    institutions: [INSTITUTION_A],
    db,
    remote: mock.adapter,
  });

  assert.equal(deniedSync.permissionDenied, 1, 'Sync must report 1 permission_denied rejection');
  assert.equal(deniedSync.synced, 0);

  const afterDeniedWorkspace = await readLocalWorkspace(ADMIN_UID, INST_A_ID, db);
  const mateoEnrollment = afterDeniedWorkspace.enrollments.find(
    (e) => e.id === secondOffline.data.enrollmentId
  );
  assert(mateoEnrollment, 'Local record MUST NOT be lost after Firebase permission-denied');
  assert.equal(mateoEnrollment.syncStatus, 'permission_denied');
  assert(
    mateoEnrollment.syncError?.includes('Missing or insufficient permissions'),
    `Expected exact Firebase error message, got: ${mateoEnrollment.syncError}`
  );

  const summaryAfterDenied = await getSyncSummary({
    ownerUid: ADMIN_UID,
    institutionId: INST_A_ID,
    isOnline: true,
    isSyncing: false,
    db,
  });
  assert.equal(summaryAfterDenied.permissionDeniedCount, 1);
  console.log('✓ Test 7 & 8 passed: Firebase permission-denied preserved local record & exposed exact error');

  // Now simulate permissions fixed & explicit retry -> syncs cleanly
  mock.setRejectPermissionDenied(false);
  const retrySync = await synchronizePendingQueue({
    actor: ADMIN_USER,
    institutions: [INSTITUTION_A],
    includePermissionDenied: true,
    db,
    remote: mock.adapter,
  });
  assert.equal(retrySync.synced, 1);
  assert.equal(mock.remoteEnrollments.size, 2);

  // =========================================================================
  // TEST 9: Idempotency — Syncing multiple times produces ZERO duplicates
  // =========================================================================
  const writesBefore = mock.getWriteCount();
  const repeat1 = await synchronizePendingQueue({
    actor: ADMIN_USER,
    institutions: [INSTITUTION_A],
    includePermissionDenied: true,
    db,
    remote: mock.adapter,
  });
  const repeat2 = await synchronizePendingQueue({
    actor: ADMIN_USER,
    institutions: [INSTITUTION_A],
    includePermissionDenied: true,
    db,
    remote: mock.adapter,
  });
  assert.equal(repeat1.processed, 0);
  assert.equal(repeat2.processed, 0);
  assert.equal(mock.getWriteCount(), writesBefore, 'Repeated sync must NOT duplicate remote writes');
  assert.equal(mock.remoteEnrollments.size, 2, 'Zero duplicates in Firebase');

  // Also test idempotency if queue item is forcibly re-marked pending when remote ALREADY exists
  const queueItems = await getSyncQueueForInstitution(ADMIN_UID, INST_A_ID, db);
  await db.syncQueue.put({ ...queueItems[0], status: 'pending' });
  const forcedReplay = await synchronizePendingQueue({
    actor: ADMIN_USER,
    institutions: [INSTITUTION_A],
    db,
    remote: mock.adapter,
  });
  assert.equal(forcedReplay.synced, 1);
  assert.equal(mock.getWriteCount(), writesBefore, 'Idempotent check must skip re-creating existing remote doc');
  assert.equal(mock.remoteEnrollments.size, 2);
  console.log('✓ Test 9 passed: Idempotent sync produces ZERO duplicates even on forced replay');

  // =========================================================================
  // TEST 10: Conflict Detection & Field-by-Field Merged Resolution
  // =========================================================================
  const syncedWorkspace = await readLocalWorkspace(ADMIN_UID, INST_A_ID, db);
  const luciaEnr = syncedWorkspace.enrollments.find((e) => e.id === offlineCreate.data.enrollmentId)!;
  const luciaStu = syncedWorkspace.students.find((s) => s.id === offlineCreate.data.studentId)!;

  // Go offline and modify Lucía's observations & medical doc locally
  mock.setOnline(false);
  const localEditOutcome = await updateEnrollmentAndStudentHybrid(
    {
      institution: INSTITUTION_A,
      actor: ADMIN_USER,
      existing: luciaEnr,
      existingStudent: luciaStu,
      offering: OFFERING_1A_MANANA,
      studentInput: { ...makeStudentInput('48123456', 'Gómez', 'Lucía'), address: 'Av. Sarmiento 500 (Local)' },
      enrollmentInput: {
        ...makeEnrollmentInput('Mañana'),
        docMedical: true,
        observations: 'Observación editada offline',
      },
    },
    { db, remote: mock.adapter }
  );
  assert.equal(localEditOutcome.syncStatus, 'pending_update');

  // Meanwhile, simulate another user editing the SAME record in Firebase with a newer updatedAt!
  const remoteLucia = mock.remoteEnrollments.get(luciaEnr.id)!;
  const futureMs = Date.now() + 60_000;
  mock.remoteEnrollments.set(luciaEnr.id, {
    ...remoteLucia,
    observations: 'Observación editada en la nube por Dirección',
    docPhoto: true,
    updatedByName: 'Directora Ana',
    updatedAt: makeOfflineTimestamp(futureMs),
  });

  // Reconnect and sync -> MUST detect conflict and NOT blindly overwrite!
  mock.setOnline(true);
  const conflictSync = await synchronizePendingQueue({
    actor: ADMIN_USER,
    institutions: [INSTITUTION_A],
    db,
    remote: mock.adapter,
  });
  assert.equal(conflictSync.conflicts, 1, 'Newer remote edit must trigger explicit conflict');
  assert.equal(
    mock.remoteEnrollments.get(luciaEnr.id)?.observations,
    'Observación editada en la nube por Dirección',
    'Remote must NOT be overwritten silently during conflict'
  );

  // Resolve conflict by merging: keep LOCAL observations & address, accept REMOTE docPhoto
  const conflictOp = (await getSyncQueueForInstitution(ADMIN_UID, INST_A_ID, db)).find(
    (q) => q.status === 'conflict'
  )!;
  assert(conflictOp && conflictOp.conflictData && conflictOp.conflictData.diffFields.length >= 2);

  const mergedRes = await resolveConflictMerged({
    operationId: conflictOp.operationId,
    choices: {
      'enrollment:observations': 'local',
      'enrollment:docPhoto': 'remote',
      'student:address': 'local',
    },
    actor: ADMIN_USER,
    institutions: [INSTITUTION_A],
    db,
    remote: mock.adapter,
  });
  assert.equal(mergedRes?.status, 'synced');
  assert.equal(mock.remoteEnrollments.get(luciaEnr.id)?.observations, 'Observación editada offline');
  assert.equal(mock.remoteEnrollments.get(luciaEnr.id)?.docPhoto, true);
  assert.equal(mock.remoteStudents.get(luciaStu.id)?.address, 'Av. Sarmiento 500 (Local)');
  console.log('✓ Test 10 passed: Conflict detected without silent overwrite and resolved via field-by-field merge');

  // =========================================================================
  // TEST 11: Multi-Account & Multi-Institution Isolation + Zero Secrets in IndexedDB
  // =========================================================================
  const cachedProfile = await getCachedUserProfile(ADMIN_UID, db);
  assert(cachedProfile);
  assert.equal('password' in cachedProfile, false);
  assert.equal('accessToken' in cachedProfile, false);
  assert.equal('refreshToken' in cachedProfile, false);

  // Queue a pending offline change for ADMIN_USER, then sign out with keepPendingLocked: true
  mock.setOnline(false);
  await createStudentAndEnrollmentHybrid(
    {
      institution: INSTITUTION_A,
      actor: ADMIN_USER,
      academicYear: ACADEMIC_YEAR_2027,
      offering: OFFERING_1A_MANANA,
      studentInput: makeStudentInput('50999888', 'Silva', 'Sofía'),
      enrollmentInput: makeEnrollmentInput('Mañana'),
    },
    { db, remote: mock.adapter }
  );
  await clearUserLocalDataOnLogout(ADMIN_UID, { keepPendingLocked: true }, db);

  // Another user (OTHER_UID) signs in -> MUST see ZERO records or queue items of ADMIN_USER
  const otherWorkspace = await readLocalWorkspace(OTHER_UID, INST_A_ID, db);
  const otherQueue = await getSyncQueueForInstitution(OTHER_UID, INST_A_ID, db);
  assert.equal(otherWorkspace.enrollments.length, 0, 'Other user must never see locked local records');
  assert.equal(otherQueue.length, 0, 'Other user must never see locked sync queue');

  // Another institution (INST_B_ID) for ADMIN_UID -> MUST see ZERO records of INST_A_ID
  const instBWorkspace = await readLocalWorkspace(ADMIN_UID, INST_B_ID, db);
  assert.equal(instBWorkspace.enrollments.length, 0, 'Institutions must be strictly isolated in IndexedDB');

  // When ADMIN_USER logs back in, their pending record (Sofía Silva) is still safely preserved!
  const adminLockedWorkspace = await readLocalWorkspace(ADMIN_UID, INST_A_ID, db);
  assert.equal(adminLockedWorkspace.enrollments.length, 1);
  assert.equal(adminLockedWorkspace.enrollments[0].studentLastName, 'Silva');
  console.log('✓ Test 11 passed: Multi-account & multi-institution isolation + safe logout protection verified');

  // =========================================================================
  // TEST 12: Offline RBAC Enforcement (CONSULTA role cannot queue mutations)
  // =========================================================================
  await assert.rejects(
    async () => {
      await createStudentAndEnrollmentHybrid(
        {
          institution: INSTITUTION_A,
          actor: READONLY_USER,
          academicYear: ACADEMIC_YEAR_2027,
          offering: OFFERING_1A_MANANA,
          studentInput: makeStudentInput('51000111', 'Bloqueado', 'Test'),
          enrollmentInput: makeEnrollmentInput('Mañana'),
        },
        { db, remote: mock.adapter }
      );
    },
    /no posee permisos/i,
    'CONSULTA role must be blocked offline before writing to IndexedDB'
  );
  console.log('✓ Test 12 passed: Offline RBAC blocks unauthorized roles cleanly');

  db.close();
  console.log('\nALL 12 OFFLINE & SYNC VERIFICATION TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('Offline sync test suite FAILED:', err);
  process.exit(1);
});

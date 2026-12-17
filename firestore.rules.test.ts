/**
 * Payload-First Security TDD specification & executable rule-logic verifier
 * for Firestore Rules (Multi-Institutional + RBAC + Audit + Independent Shift).
 *
 * Run locally with: npx tsx firestore.rules.test.ts
 */

import fs from 'node:fs';
import path from 'node:path';

export interface SecurityTestCase {
  id: string;
  pillar: string;
  description: string;
  actor: { uid: string; email: string; email_verified: boolean; role?: string; institutionId?: string };
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 'DD-01',
    pillar: 'Pillar 8 — Multi-Tenant Query Isolation',
    description: 'User from inst_A attempts to list enrollments of inst_B',
    actor: { uid: 'u_a', email: 'staff@a.edu.ar', email_verified: true, role: 'PERSONAL_ADMINISTRATIVO', institutionId: 'inst_A' },
    operation: 'list',
    path: '/enrollments',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    pillar: 'Pillar 1 — Multi-Tenant Write Isolation',
    description: 'User from inst_A tries to create enrollment in inst_B',
    actor: { uid: 'u_a', email: 'staff@a.edu.ar', email_verified: true, role: 'PERSONAL_ADMINISTRATIVO', institutionId: 'inst_A' },
    operation: 'create',
    path: '/enrollments/enr_cross',
    payload: { institutionId: 'inst_B', createdByUid: 'u_a' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    pillar: 'Pillar 4 — Prevent Self-Assigned Role',
    description: 'Uninvited user creates /users/{uid} as ADMINISTRADOR_GENERAL',
    actor: { uid: 'attacker', email: 'attacker@mail.com', email_verified: true },
    operation: 'create',
    path: '/users/attacker',
    payload: { uid: 'attacker', role: 'ADMINISTRADOR_GENERAL', status: 'active' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    pillar: 'Pillar 4 — Block Self Permission Escalation',
    description: 'CONSULTA user edits own permissions to enable delete',
    actor: { uid: 'u_ro', email: 'consulta@a.edu.ar', email_verified: true, role: 'CONSULTA', institutionId: 'inst_A' },
    operation: 'update',
    path: '/users/u_ro',
    payload: { role: 'ADMINISTRADOR_INSTITUCIONAL' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    pillar: 'Pillar 4 — Institutional Admin Boundary',
    description: 'Institutional admin creates invite for ADMINISTRADOR_GENERAL',
    actor: { uid: 'admin_a', email: 'dir@a.edu.ar', email_verified: true, role: 'ADMINISTRADOR_INSTITUCIONAL', institutionId: 'inst_A' },
    operation: 'create',
    path: '/userInvites/inv_esc',
    payload: { institutionId: 'inst_A', role: 'ADMINISTRADOR_GENERAL' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    pillar: 'Pillar 4 — Read-Only Role Enforcement',
    description: 'CONSULTA user attempts to create enrollment',
    actor: { uid: 'u_ro', email: 'consulta@a.edu.ar', email_verified: true, role: 'CONSULTA', institutionId: 'inst_A' },
    operation: 'create',
    path: '/enrollments/enr_ro',
    payload: { institutionId: 'inst_A' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    pillar: 'Pillar 7 — Immutable Audit Log',
    description: 'Admin attempts to delete an audit log document',
    actor: { uid: 'admin_g', email: 'escuelasecundarialosbulacio@gmail.com', email_verified: true, role: 'ADMINISTRADOR_GENERAL' },
    operation: 'delete',
    path: '/auditLogs/log_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    pillar: 'Pillar 2 — Actor Identity Integrity on Audit',
    description: 'User attempts to log audit entry impersonating another actorUid',
    actor: { uid: 'u_a', email: 'staff@a.edu.ar', email_verified: true, role: 'PERSONAL_ADMINISTRATIVO', institutionId: 'inst_A' },
    operation: 'create',
    path: '/auditLogs/log_spoof',
    payload: { institutionId: 'inst_A', actorUid: 'admin_a' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    pillar: 'Pillar 2 — Immutable Creator on Enrollment Update',
    description: 'Staff alters createdByUid/createdByName when updating an enrollment',
    actor: { uid: 'u_a', email: 'staff@a.edu.ar', email_verified: true, role: 'PERSONAL_ADMINISTRATIVO', institutionId: 'inst_A' },
    operation: 'update',
    path: '/enrollments/enr_1',
    payload: { createdByUid: 'u_a', createdByName: 'Fake Creator' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    pillar: 'Pillar 2 — Shadow Field Injection',
    description: 'Authorized user sends undeclared ghost field in institution update',
    actor: { uid: 'admin_g', email: 'escuelasecundarialosbulacio@gmail.com', email_verified: true },
    operation: 'update',
    path: '/institutions/inst_A',
    payload: { ghostField: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    pillar: 'Pillar 5 — Verified Email Enforcement',
    description: 'Unverified token matching admin email attempts read',
    actor: { uid: 'spoof', email: 'escuelasecundarialosbulacio@gmail.com', email_verified: false },
    operation: 'list',
    path: '/institutions',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    pillar: 'Pillar 3 — Path Variable & Payload Poisoning',
    description: 'Oversized document ID or oversized logoDataUrl exceeds bounds',
    actor: { uid: 'admin_g', email: 'escuelasecundarialosbulacio@gmail.com', email_verified: true },
    operation: 'create',
    path: `/institutions/${'x'.repeat(160)}`,
    payload: { logoDataUrl: 'a'.repeat(300000) },
    expected: 'PERMISSION_DENIED',
  },
];

// ============================================================================
// EXECUTABLE FIRESTORE RULES MIRROR & VERIFICATION SUITE
// ============================================================================

const REQUEST_TIME_TOKEN = '__SERVER_TIMESTAMP__';
const BOOTSTRAP_EMAIL = 'escuelasecundarialosbulacio@gmail.com';

interface AuthContext {
  uid: string;
  email: string;
  email_verified: boolean;
}

interface MockUserDoc {
  uid: string;
  institutionId: string;
  role: 'ADMINISTRADOR_GENERAL' | 'ADMINISTRADOR_INSTITUCIONAL' | 'PERSONAL_ADMINISTRATIVO' | 'CONSULTA';
  status: 'active' | 'inactive';
  permissions: Record<string, boolean>;
}

interface MockDb {
  users: Record<string, MockUserDoc>;
  institutions: Record<string, Record<string, unknown>>;
  academicYears: Record<string, { institutionId: string; year: number }>;
  courseOfferings: Record<string, { institutionId: string; year: number; shift: string }>;
  students: Record<string, { institutionId: string }>;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;
const VALID_CODE_RE = /^[A-Z0-9-]+$/;
const VALID_DNI_RE = /^[0-9A-Za-z.-]+$/;

function isValidId(id: unknown): id is string {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && VALID_ID_RE.test(id);
}

function isVerifiedUser(auth: AuthContext | null): boolean {
  return auth !== null && auth.email_verified === true;
}

function isBootstrapGeneralAdmin(auth: AuthContext | null): boolean {
  return isVerifiedUser(auth) && typeof auth!.email === 'string' && auth!.email.toLowerCase() === BOOTSTRAP_EMAIL;
}

function isGeneralAdmin(auth: AuthContext | null, db: MockDb): boolean {
  if (isBootstrapGeneralAdmin(auth)) return true;
  if (!isVerifiedUser(auth)) return false;
  const profile = db.users[auth!.uid];
  return Boolean(profile && profile.status === 'active' && profile.role === 'ADMINISTRADOR_GENERAL');
}

function hasInstitutionPerm(auth: AuthContext | null, db: MockDb, instId: string, permKey: string): boolean {
  if (isGeneralAdmin(auth, db)) return true;
  if (!isVerifiedUser(auth)) return false;
  const profile = db.users[auth!.uid];
  if (!profile) return false;
  return (
    profile.status === 'active' &&
    profile.institutionId === instId &&
    (profile.role === 'ADMINISTRADOR_GENERAL' ||
      (permKey !== 'canManageInstitutions' && profile.role === 'ADMINISTRADOR_INSTITUCIONAL') ||
      profile.permissions[permKey] === true)
  );
}

const ENROLLMENT_REQUIRED_KEYS = [
  'institutionId', 'ownerId', 'studentId', 'studentPermanentCode', 'academicYearDocId', 'year',
  'offeringId', 'courseOrder', 'courseName', 'division', 'cycle', 'orientation',
  'shift', 'enrollmentType', 'status', 'enrollmentDate',
  'docDni', 'docBirthCert', 'docSchoolCert', 'docMedical', 'observations',
  'studentDni', 'studentLastName', 'studentFirstName',
  'snapshotAddress', 'snapshotLocality', 'snapshotPhone',
  'snapshotGuardianName', 'snapshotGuardianRelation', 'snapshotGuardianDni',
  'snapshotGuardianPhone', 'createdAt', 'updatedAt',
];

const ENROLLMENT_ALLOWED_KEYS = [
  ...ENROLLMENT_REQUIRED_KEYS,
  'enrollmentNumber', 'docCuil', 'docPhoto', 'isRepeater',
  'createdByUid', 'createdByName', 'updatedByUid', 'updatedByName', 'lastModificationType',
];

function isValidEnrollment(data: Record<string, unknown>): boolean {
  const keys = Object.keys(data);
  if (!ENROLLMENT_REQUIRED_KEYS.every((k) => keys.includes(k))) return false;
  if (!keys.every((k) => ENROLLMENT_ALLOWED_KEYS.includes(k))) return false;
  if (!isValidId(data.institutionId) || !isValidId(data.ownerId)) return false;
  if (!isValidId(data.studentId) || !isValidId(data.academicYearDocId) || !isValidId(data.offeringId)) return false;
  if (typeof data.studentPermanentCode !== 'string' || data.studentPermanentCode.length < 3 || !VALID_CODE_RE.test(data.studentPermanentCode)) return false;
  if (typeof data.year !== 'number' || !Number.isInteger(data.year) || data.year < 2000 || data.year > 2100) return false;
  if (typeof data.courseOrder !== 'number' || !Number.isInteger(data.courseOrder) || data.courseOrder < 1 || data.courseOrder > 20) return false;
  if (typeof data.courseName !== 'string' || data.courseName.length < 1 || data.courseName.length > 80) return false;
  if (typeof data.division !== 'string' || data.division.length < 1 || data.division.length > 30) return false;
  if (typeof data.cycle !== 'string' || data.cycle.length < 1 || data.cycle.length > 80) return false;
  if (typeof data.orientation !== 'string' || data.orientation.length > 140) return false;
  if (typeof data.shift !== 'string' || data.shift.length < 1 || data.shift.length > 50) return false;
  if (!['Ingresante', 'Reinscripción', 'Pase', 'Repitente'].includes(String(data.enrollmentType))) return false;
  if (!['Confirmada', 'Pendiente', 'Baja', 'Egresado'].includes(String(data.status))) return false;
  if (typeof data.studentDni !== 'string' || data.studentDni.length < 5 || !VALID_DNI_RE.test(data.studentDni)) return false;
  if (typeof data.studentLastName !== 'string' || data.studentLastName.length < 1) return false;
  if (typeof data.studentFirstName !== 'string' || data.studentFirstName.length < 1) return false;
  if (data.createdAt !== REQUEST_TIME_TOKEN || data.updatedAt !== REQUEST_TIME_TOKEN) return false;
  return true;
}

function evaluateEnrollmentCreate(
  auth: AuthContext | null,
  db: MockDb,
  enrollmentId: string,
  data: Record<string, unknown>
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!isVerifiedUser(auth)) return 'PERMISSION_DENIED';
  if (!isValidId(enrollmentId)) return 'PERMISSION_DENIED';
  if (!isValidEnrollment(data)) return 'PERMISSION_DENIED';
  if (!('createdByUid' in data) || !('updatedByUid' in data)) return 'PERMISSION_DENIED';
  if (data.ownerId !== auth!.uid || data.createdByUid !== auth!.uid || data.updatedByUid !== auth!.uid) {
    return 'PERMISSION_DENIED';
  }
  if (!hasInstitutionPerm(auth, db, String(data.institutionId), 'canCreateEnrollments')) {
    return 'PERMISSION_DENIED';
  }

  const stu = db.students[String(data.studentId)];
  if (!stu || stu.institutionId !== data.institutionId) return 'PERMISSION_DENIED';

  const yr = db.academicYears[String(data.academicYearDocId)];
  if (!yr || yr.institutionId !== data.institutionId || yr.year !== data.year) return 'PERMISSION_DENIED';

  const off = db.courseOfferings[String(data.offeringId)];
  if (
    !off ||
    off.institutionId !== data.institutionId ||
    off.year !== data.year ||
    (off.shift !== '' && off.shift.trim().toLowerCase() !== String(data.shift).trim().toLowerCase())
  ) {
    return 'PERMISSION_DENIED';
  }

  return 'ALLOW';
}

function makeValidEnrollmentPayload(actorUid: string, institutionId = 'inst_los_bulacio'): Record<string, unknown> {
  return {
    institutionId,
    ownerId: actorUid,
    enrollmentNumber: 'INS-2027-0001',
    studentId: 'stu_e84b3f7cacfb4c91',
    studentPermanentCode: 'ALU-0001',
    academicYearDocId: `${institutionId}_2027`,
    year: 2027,
    offeringId: 'off_2027_1_a',
    courseOrder: 1,
    courseName: '1.º Año',
    division: 'A',
    cycle: 'Ciclo Básico',
    orientation: 'Ciclo Básico',
    shift: 'Mañana',
    enrollmentType: 'Ingresante',
    status: 'Confirmada',
    enrollmentDate: '2027-02-20',
    docDni: true,
    docBirthCert: true,
    docSchoolCert: false,
    docMedical: false,
    docCuil: true,
    docPhoto: false,
    isRepeater: false,
    observations: '',
    studentDni: '45123456',
    studentLastName: 'González',
    studentFirstName: 'María',
    snapshotAddress: 'Ruta 321 Km 5',
    snapshotLocality: 'Los Bulacio',
    snapshotPhone: '381-5550101',
    snapshotGuardianName: 'Laura González',
    snapshotGuardianRelation: 'Madre',
    snapshotGuardianDni: '29123456',
    snapshotGuardianPhone: '381-5550102',
    createdByUid: actorUid,
    createdByName: 'Dirección ESLB',
    updatedByUid: actorUid,
    updatedByName: 'Dirección ESLB',
    lastModificationType: 'Creación',
    createdAt: REQUEST_TIME_TOKEN,
    updatedAt: REQUEST_TIME_TOKEN,
  };
}

function runVerificationSuite() {
  // 1. Static assertions against the real /firestore.rules file
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const requiredFragments = [
    "request.auth.token.email.lower() == 'escuelasecundarialosbulacio@gmail.com'",
    'function offeringDocMatches(offData, data)',
    'exists(/databases/$(database)/documents/students/$(data.studentId))',
    'existsAfter(/databases/$(database)/documents/students/$(data.studentId))',
    'exists(/databases/$(database)/documents/academicYears/$(data.academicYearDocId))',
    'exists(/databases/$(database)/documents/courseOfferings/$(data.offeringId))',
    "hasInstitutionPerm(incoming().institutionId, 'canCreateEnrollments')",
    'allow update: if false;',
    'allow delete: if false;',
  ];

  for (const frag of requiredFragments) {
    if (!rulesText.includes(frag)) {
      throw new Error(`Missing required security fragment in firestore.rules: ${frag}`);
    }
  }

  // 2. Runtime scenario assertions (All 5 required scenarios + security invariants)
  const mockDb: MockDb = {
    users: {
      '16nPKv9abvh1ff7aDt8mucDwmY62': {
        uid: '16nPKv9abvh1ff7aDt8mucDwmY62',
        institutionId: 'inst_los_bulacio',
        role: 'ADMINISTRADOR_GENERAL',
        status: 'active',
        permissions: { canCreateEnrollments: true, canEditEnrollments: true },
      },
      admin_inst_a: {
        uid: 'admin_inst_a',
        institutionId: 'inst_los_bulacio',
        role: 'ADMINISTRADOR_INSTITUCIONAL',
        status: 'active',
        permissions: { canCreateEnrollments: true },
      },
      consulta_a: {
        uid: 'consulta_a',
        institutionId: 'inst_los_bulacio',
        role: 'CONSULTA',
        status: 'active',
        permissions: { canCreateEnrollments: false },
      },
      inactive_a: {
        uid: 'inactive_a',
        institutionId: 'inst_los_bulacio',
        role: 'PERSONAL_ADMINISTRATIVO',
        status: 'inactive',
        permissions: { canCreateEnrollments: true },
      },
      admin_inst_b: {
        uid: 'admin_inst_b',
        institutionId: 'inst_otra_escuela',
        role: 'ADMINISTRADOR_INSTITUCIONAL',
        status: 'active',
        permissions: { canCreateEnrollments: true },
      },
    },
    institutions: {
      inst_los_bulacio: { officialName: 'Escuela Secundaria de Los Bulacio', nextStudentNumber: 1, nextEnrollmentSeq: 1 },
      inst_otra_escuela: { officialName: 'Escuela Técnica N.º 2', nextStudentNumber: 1, nextEnrollmentSeq: 1 },
    },
    academicYears: {
      inst_los_bulacio_2027: { institutionId: 'inst_los_bulacio', year: 2027 },
    },
    courseOfferings: {
      off_2027_1_a: { institutionId: 'inst_los_bulacio', year: 2027, shift: 'Mañana' },
    },
    students: {
      stu_e84b3f7cacfb4c91: { institutionId: 'inst_los_bulacio' },
    },
  };

  const cases: Array<{ name: string; actual: string; expected: 'ALLOW' | 'PERMISSION_DENIED' }> = [
    {
      name: '1A. Usuario administrador general (UID 16nPKv9abvh1ff7aDt8mucDwmY62 / escuelasecundarialosbulacio@gmail.com)',
      actual: evaluateEnrollmentCreate(
        { uid: '16nPKv9abvh1ff7aDt8mucDwmY62', email: 'escuelasecundarialosbulacio@gmail.com', email_verified: true },
        mockDb,
        'stu_e84b3f7cacfb4c91_2027',
        makeValidEnrollmentPayload('16nPKv9abvh1ff7aDt8mucDwmY62')
      ),
      expected: 'ALLOW',
    },
    {
      name: '1B. Usuario administrador institucional de la misma institución',
      actual: evaluateEnrollmentCreate(
        { uid: 'admin_inst_a', email: 'dir@losbulacio.edu.ar', email_verified: true },
        mockDb,
        'stu_e84b3f7cacfb4c91_2027',
        makeValidEnrollmentPayload('admin_inst_a')
      ),
      expected: 'ALLOW',
    },
    {
      name: '2A. Usuario sin permisos de escritura (rol CONSULTA)',
      actual: evaluateEnrollmentCreate(
        { uid: 'consulta_a', email: 'consulta@losbulacio.edu.ar', email_verified: true },
        mockDb,
        'stu_e84b3f7cacfb4c91_2027',
        makeValidEnrollmentPayload('consulta_a')
      ),
      expected: 'PERMISSION_DENIED',
    },
    {
      name: '2B. Usuario con cuenta inactiva',
      actual: evaluateEnrollmentCreate(
        { uid: 'inactive_a', email: 'baja@losbulacio.edu.ar', email_verified: true },
        mockDb,
        'stu_e84b3f7cacfb4c91_2027',
        makeValidEnrollmentPayload('inactive_a')
      ),
      expected: 'PERMISSION_DENIED',
    },
    {
      name: '3. Usuario de otra institución intentando escribir en inst_los_bulacio',
      actual: evaluateEnrollmentCreate(
        { uid: 'admin_inst_b', email: 'dir@tecnica2.edu.ar', email_verified: true },
        mockDb,
        'stu_e84b3f7cacfb4c91_2027',
        makeValidEnrollmentPayload('admin_inst_b', 'inst_los_bulacio')
      ),
      expected: 'PERMISSION_DENIED',
    },
    {
      name: '4. Registro válido con datos completos y turno coincidente',
      actual: evaluateEnrollmentCreate(
        { uid: '16nPKv9abvh1ff7aDt8mucDwmY62', email: 'escuelasecundarialosbulacio@gmail.com', email_verified: true },
        mockDb,
        'stu_e84b3f7cacfb4c91_2027',
        makeValidEnrollmentPayload('16nPKv9abvh1ff7aDt8mucDwmY62')
      ),
      expected: 'ALLOW',
    },
    {
      name: '5A. Registro con campos obligatorios faltantes (sin shift ni studentDni)',
      actual: evaluateEnrollmentCreate(
        { uid: '16nPKv9abvh1ff7aDt8mucDwmY62', email: 'escuelasecundarialosbulacio@gmail.com', email_verified: true },
        mockDb,
        'stu_e84b3f7cacfb4c91_2027',
        (() => {
          const invalid = makeValidEnrollmentPayload('16nPKv9abvh1ff7aDt8mucDwmY62');
          invalid.shift = '';
          delete invalid.studentDni;
          return invalid;
        })()
      ),
      expected: 'PERMISSION_DENIED',
    },
    {
      name: '5B. Registro con campo fantasma no declarado (ghost field injection)',
      actual: evaluateEnrollmentCreate(
        { uid: '16nPKv9abvh1ff7aDt8mucDwmY62', email: 'escuelasecundarialosbulacio@gmail.com', email_verified: true },
        mockDb,
        'stu_e84b3f7cacfb4c91_2027',
        { ...makeValidEnrollmentPayload('16nPKv9abvh1ff7aDt8mucDwmY62'), isSuperAdmin: true }
      ),
      expected: 'PERMISSION_DENIED',
    },
    {
      name: '5C. Suplantación de correo administrador con email_verified = false',
      actual: evaluateEnrollmentCreate(
        { uid: '16nPKv9abvh1ff7aDt8mucDwmY62', email: 'escuelasecundarialosbulacio@gmail.com', email_verified: false },
        mockDb,
        'stu_e84b3f7cacfb4c91_2027',
        makeValidEnrollmentPayload('16nPKv9abvh1ff7aDt8mucDwmY62')
      ),
      expected: 'PERMISSION_DENIED',
    },
  ];

  let failed = 0;
  for (const c of cases) {
    const pass = c.actual === c.expected;
    if (!pass) failed++;
    console.log(`[${pass ? 'PASS' : 'FAIL'}] ${c.name} -> expected=${c.expected}, actual=${c.actual}`);
  }

  if (failed > 0) {
    throw new Error(`${failed} security rule test(s) failed.`);
  }
  console.log(`\nALL ${cases.length} SECURITY & PERMISSION TESTS PASSED (${DIRTY_DOZEN_TESTS.length} Dirty Dozen specs registered).`);
}

if (typeof process !== 'undefined' && process.argv[1]?.endsWith('firestore.rules.test.ts')) {
  runVerificationSuite();
}

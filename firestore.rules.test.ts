/**
 * Payload-First Security TDD specification for Firestore Rules (Multi-Institutional + RBAC + Audit).
 * Verifies all 12 Dirty Dozen adversarial scenarios must fail with PERMISSION_DENIED.
 */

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

export interface EnrollmentAccessTestCase {
  id: string;
  description: string;
  actor: { uid: string; email: string; email_verified: boolean; role: string; institutionId: string; status: 'active' | 'inactive' };
  operation: 'create' | 'update' | 'list';
  path: string;
  targetInstitutionId: string;
  year: number;
  expected: 'ALLOW' | 'PERMISSION_DENIED';
}

export const ENROLLMENT_PERMISSION_TESTS: EnrollmentAccessTestCase[] = [
  {
    id: 'ENR-01',
    description: 'General Admin registers a new student and enrollment in 2027 with immutable creator traceability',
    actor: { uid: '16nPKv9abvh1ff7aDt8mucDwmY62', email: 'escuelasecundarialosbulacio@gmail.com', email_verified: true, role: 'ADMINISTRADOR_GENERAL', institutionId: 'inst_los_bulacio', status: 'active' },
    operation: 'create',
    path: '/enrollments/stu_8016582c8e074761_2027',
    targetInstitutionId: 'inst_los_bulacio',
    year: 2027,
    expected: 'ALLOW',
  },
  {
    id: 'ENR-02',
    description: 'Institutional Admin creates and updates enrollments in their own institution across multi-year cycles (2028)',
    actor: { uid: 'admin_inst_a', email: 'dir@inst_a.edu.ar', email_verified: true, role: 'ADMINISTRADOR_INSTITUCIONAL', institutionId: 'inst_A', status: 'active' },
    operation: 'create',
    path: '/enrollments/stu_001_2028',
    targetInstitutionId: 'inst_A',
    year: 2028,
    expected: 'ALLOW',
  },
  {
    id: 'ENR-03',
    description: 'Authorized Administrative Staff registers and edits enrollments in their assigned institution',
    actor: { uid: 'staff_a', email: 'secretaria@inst_a.edu.ar', email_verified: true, role: 'PERSONAL_ADMINISTRATIVO', institutionId: 'inst_A', status: 'active' },
    operation: 'update',
    path: '/enrollments/stu_001_2027',
    targetInstitutionId: 'inst_A',
    year: 2027,
    expected: 'ALLOW',
  },
  {
    id: 'ENR-04',
    description: 'Read-only CONSULTA user is denied enrollment creation even in their own institution',
    actor: { uid: 'consulta_a', email: 'consulta@inst_a.edu.ar', email_verified: true, role: 'CONSULTA', institutionId: 'inst_A', status: 'active' },
    operation: 'create',
    path: '/enrollments/stu_002_2027',
    targetInstitutionId: 'inst_A',
    year: 2027,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'ENR-05',
    description: 'Inactive user account is denied enrollment writes',
    actor: { uid: 'inactive_a', email: 'baja@inst_a.edu.ar', email_verified: true, role: 'PERSONAL_ADMINISTRATIVO', institutionId: 'inst_A', status: 'inactive' },
    operation: 'create',
    path: '/enrollments/stu_003_2027',
    targetInstitutionId: 'inst_A',
    year: 2027,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'ENR-06',
    description: 'Institutional Admin of inst_A is denied creating enrollments in inst_B',
    actor: { uid: 'admin_inst_a', email: 'dir@inst_a.edu.ar', email_verified: true, role: 'ADMINISTRADOR_INSTITUCIONAL', institutionId: 'inst_A', status: 'active' },
    operation: 'create',
    path: '/enrollments/stu_cross_2027',
    targetInstitutionId: 'inst_B',
    year: 2027,
    expected: 'PERMISSION_DENIED',
  },
];


# Security Specification — Plataforma Multinivel y Multiinstitucional de Gestión Escolar (Tucumán)

## 1. Data Invariants & Isolation Architecture
1. **Strict Multi-Tenant Isolation**: Every institutional record (`academicYears`, `courseOfferings`, `students`, `enrollments`, `auditLogs`) is scoped to an `institutionId`. Users can ONLY read or mutate documents belonging to their assigned `institutionId` in `/users/{request.auth.uid}`, unless they hold `role == 'ADMINISTRADOR_GENERAL'` (with `status == 'active'`).
2. **Database-Enforced RBAC**: Roles (`ADMINISTRADOR_GENERAL`, `ADMINISTRADOR_INSTITUCIONAL`, `PERSONAL_ADMINISTRATIVO`, `CONSULTA`) and granular `permissions` are read directly from `/users/{request.auth.uid}` inside Firestore Security Rules — never from client claims or UI toggles.
3. **No Self-Privilege Escalation**: Users cannot create or update their own `/users/{uid}` document with an arbitrary role or institution. New users can only claim an exact pre-provisioned `/userInvites/{emailDocId}` matching their verified `request.auth.token.email`. Institutional admins cannot create or promote users to `ADMINISTRADOR_GENERAL`.
4. **Immutable Creator Audit Trail**: Every enrollment stores `createdByUid`, `createdByName`, and `createdAt == request.time` upon creation. On update, rules strictly mandate `incoming().createdByUid == existing().createdByUid`, `incoming().createdByName == existing().createdByName`, `incoming().createdAt == existing().createdAt`, and `incoming().updatedByUid == request.auth.uid`.
5. **Append-Only Administrative Audit Log**: `/auditLogs/{logId}` allows `create` only by active institution members with `actorUid == request.auth.uid` and `createdAt == request.time`. `update` and `delete` are unconditionally `false` for all users. `read` is restricted to `ADMINISTRADOR_GENERAL`, `ADMINISTRADOR_INSTITUCIONAL` (for their own institution), or users explicitly granted `canViewAudit == true`.
6. **Verified Email Mandate**: All authenticated operations require `request.auth.token.email_verified == true`.
7. **Relational & Atomicity Checks**: Creating a `courseOffering` requires its `academicYearDocId` to exist in the same `institutionId` and `year`. Creating an `enrollment` requires its `studentId`, `academicYearDocId`, and `offeringId` to belong to the exact same `institutionId`.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Cross-Tenant Read**: User of `inst_A` attempts `get` or `list` on `students` or `enrollments` where `institutionId == 'inst_B'`.
2. **Cross-Tenant Write**: User of `inst_A` attempts to create an enrollment with `institutionId: 'inst_B'`.
3. **Self-Role Escalation on Create**: Uninvited user attempts to create `/users/{theirUid}` with `role: 'ADMINISTRADOR_GENERAL'`.
4. **Self-Permission Escalation on Update**: `CONSULTA` user attempts to update their own `/users/{uid}` setting `role: 'ADMINISTRADOR_INSTITUCIONAL'` or `permissions.canDeleteEnrollments: true`.
5. **Institutional Admin Escalation**: `ADMINISTRADOR_INSTITUCIONAL` of `inst_A` attempts to create a `userInvite` with `role: 'ADMINISTRADOR_GENERAL'` or `institutionId: 'inst_B'`.
6. **Read-Only Role Mutation**: `CONSULTA` user attempts to create, update, or delete an enrollment in their own institution.
7. **Audit Log Tampering (Update/Delete)**: Even an `ADMINISTRADOR_INSTITUCIONAL` or `ADMINISTRADOR_GENERAL` attempts to `update` or `delete` a document in `/auditLogs/{logId}`.
8. **Audit Log Spoofing**: User attempts to create an `/auditLogs` entry with `actorUid: 'other_user_uid'` or forged client `createdAt`.
9. **Enrollment Creator Tampering**: Staff user updates an enrollment and tries to alter `createdByUid`, `createdByName`, or `createdAt` to hide who originally created it.
10. **Shadow / Ghost Field Injection**: Admin sends an extra undeclared field (`isSuperAdmin: true`) in `/institutions`, `/students`, or `/enrollments`.
11. **Unverified Email Spoofing**: Caller with `email == 'escuelasecundarialosbulacio@gmail.com'` but `email_verified == false` attempts to read or write any collection.
12. **Resource / ID Poisoning**: User attempts to write a 200-char invalid document ID with path characters or an oversized `logoDataUrl` (> 220KB) / oversized string exceeding blueprint limits.

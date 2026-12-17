import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Edit3,
  KeyRound,
  Mail,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  formatRoleLabel,
  getDefaultPermissionsForRole,
} from '../lib/tucumanTemplates';
import {
  createOrUpdateUserInvite,
  deleteUserInvite,
  loadUsersAndInvites,
  updateAppUser,
} from '../services/schoolService';
import type {
  AccountStatus,
  AppUser,
  Institution,
  UserInvite,
  UserPermissions,
  UserRole,
} from '../types/school';

interface UsersViewProps {
  actor: AppUser;
  institutions: Institution[];
  activeInstitution: Institution;
}

const PERMISSION_LABELS: { key: keyof UserPermissions; label: string }[] = [
  { key: 'canCreateEnrollments', label: 'Crear inscripciones y legajos' },
  { key: 'canEditEnrollments', label: 'Editar datos e inscripciones' },
  { key: 'canDeleteEnrollments', label: 'Eliminar inscripciones' },
  { key: 'canGeneratePdf', label: 'Generar e imprimir fichas PDF' },
  { key: 'canExportExcel', label: 'Exportar planillas Excel' },
  { key: 'canConfigureAcademic', label: 'Configurar años y oferta académica' },
  { key: 'canViewAudit', label: 'Consultar historial de auditoría' },
  { key: 'canManageUsers', label: 'Administrar usuarios institucionales' },
  { key: 'canManageInstitutions', label: 'Administrar perfil institucional' },
];

export function UsersView({ actor, institutions, activeInstitution }: UsersViewProps) {
  const isGeneralAdmin = actor.role === 'ADMINISTRADOR_GENERAL';
  const [users, setUsers] = useState<AppUser[]>([]);
  const [invites, setInvites] = useState<UserInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Editor modal state
  const [modalMode, setModalMode] = useState<'closed' | 'invite' | 'editUser'>('closed');
  const [editingUser, setEditingUser] = useState<AppUser | null>(null);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [institutionId, setInstitutionId] = useState(activeInstitution.id);
  const [role, setRole] = useState<UserRole>('PERSONAL_ADMINISTRATIVO');
  const [status, setStatus] = useState<AccountStatus>('active');
  const [permissions, setPermissions] = useState<UserPermissions>(
    getDefaultPermissionsForRole('PERSONAL_ADMINISTRATIVO')
  );
  const [saving, setSaving] = useState(false);

  const instMap = new Map(institutions.map((i) => [i.id, i]));

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await loadUsersAndInvites(actor, activeInstitution.id);
      setUsers(data.users);
      setInvites(data.invites);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los usuarios.');
    } finally {
      setLoading(false);
    }
  }, [actor, activeInstitution.id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const openNewInvite = () => {
    setEditingUser(null);
    setEmail('');
    setFullName('');
    setUsername('');
    setJobTitle('Secretaría / Preceptoría');
    setInstitutionId(activeInstitution.id);
    setRole('PERSONAL_ADMINISTRATIVO');
    setStatus('active');
    setPermissions(getDefaultPermissionsForRole('PERSONAL_ADMINISTRATIVO'));
    setModalMode('invite');
    setError(null);
  };

  const openEditInvite = (inv: UserInvite) => {
    setEditingUser(null);
    setEmail(inv.email);
    setFullName(inv.fullName);
    setUsername(inv.username);
    setJobTitle(inv.jobTitle);
    setInstitutionId(inv.institutionId);
    setRole(inv.role);
    setStatus(inv.status);
    setPermissions(inv.permissions);
    setModalMode('invite');
    setError(null);
  };

  const openEditUser = (u: AppUser) => {
    setEditingUser(u);
    setEmail(u.email);
    setFullName(u.fullName);
    setUsername(u.username);
    setJobTitle(u.jobTitle);
    setInstitutionId(u.institutionId);
    setRole(u.role);
    setStatus(u.status);
    setPermissions(u.permissions);
    setModalMode('editUser');
    setError(null);
  };

  const handleRoleSelect = (newRole: UserRole) => {
    setRole(newRole);
    setPermissions(getDefaultPermissionsForRole(newRole));
  };

  const togglePerm = (key: keyof UserPermissions) => {
    setPermissions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (modalMode === 'invite') {
        if (!email.includes('@')) {
          setError('Ingresá un correo electrónico de Google válido.');
          setSaving(false);
          return;
        }
        await createOrUpdateUserInvite({
          email,
          fullName,
          username,
          jobTitle,
          institutionId,
          role,
          status,
          permissions,
          actor,
        });
        setFeedback(`Acceso habilitado para ${email.toLowerCase()}. Al iniciar sesión con Google tomará su rol automáticamente.`);
      } else if (modalMode === 'editUser' && editingUser) {
        await updateAppUser({
          targetUser: editingUser,
          fullName,
          username,
          jobTitle,
          institutionId,
          role,
          status,
          permissions,
          actor,
        });
        setFeedback(`Cuenta de ${fullName} actualizada correctamente.`);
      }
      setModalMode('closed');
      await refresh();
      window.setTimeout(() => setFeedback(null), 5000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar el usuario.');
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeInvite = async (inv: UserInvite) => {
    try {
      await deleteUserInvite(inv, actor);
      await refresh();
      setFeedback(`Autorización revocada para ${inv.email}.`);
      window.setTimeout(() => setFeedback(null), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo revocar la invitación.');
    }
  };

  const availableRoles: UserRole[] = isGeneralAdmin
    ? [
        'ADMINISTRADOR_GENERAL',
        'ADMINISTRADOR_INSTITUCIONAL',
        'PERSONAL_ADMINISTRATIVO',
        'CONSULTA',
      ]
    : ['ADMINISTRADOR_INSTITUCIONAL', 'PERSONAL_ADMINISTRATIVO', 'CONSULTA'];

  const unclaimedInvites = invites.filter((i) => !i.claimedByUid);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            Gestión de Usuarios y Permisos
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Cuentas individuales con trazabilidad nominal obligatoria y aislamiento por institución.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void refresh()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-700"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
          <button
            type="button"
            onClick={openNewInvite}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F3D6E] hover:bg-[#0B2F56] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Habilitar usuario
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-md text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}
      {error && (
        <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-md text-xs text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Active Users Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#0F3D6E] dark:text-sky-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Cuentas activas y registradas ({users.length})
            </h3>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Cada inscripción registra automáticamente al usuario autenticado
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-left text-[11px] uppercase text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">Nombre y Cargo</th>
                <th className="py-2.5 px-3">Usuario / Correo</th>
                <th className="py-2.5 px-3">Institución</th>
                <th className="py-2.5 px-3">Rol</th>
                <th className="py-2.5 px-3">Estado</th>
                <th className="py-2.5 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u) => {
                const inst = instMap.get(u.institutionId);
                const canModifyThis =
                  isGeneralAdmin ||
                  (u.role !== 'ADMINISTRADOR_GENERAL' && u.institutionId === actor.institutionId);
                return (
                  <tr
                    key={u.uid}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {u.fullName}
                        {u.uid === actor.uid && (
                          <span className="ml-1.5 text-[11px] font-normal text-slate-400">(Tu cuenta)</span>
                        )}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400">{u.jobTitle || '—'}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-mono text-slate-800 dark:text-slate-200">@{u.username}</div>
                      <div className="text-slate-500 dark:text-slate-400">{u.email}</div>
                    </td>
                    <td className="py-3 px-3 text-slate-700 dark:text-slate-300">
                      {u.role === 'ADMINISTRADOR_GENERAL'
                        ? 'Todas las instituciones'
                        : inst?.officialName || u.institutionId}
                    </td>
                    <td className="py-3 px-3 font-medium text-[#0F3D6E] dark:text-sky-400">
                      {formatRoleLabel(u.role)}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={
                          u.status === 'active'
                            ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                            : 'text-rose-600 dark:text-rose-400 font-medium'
                        }
                      >
                        {u.status === 'active' ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {canModifyThis && (
                        <button
                          type="button"
                          onClick={() => openEditUser(u)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#0F3D6E] dark:text-sky-400 hover:underline"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Editar
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!loading && users.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    No hay usuarios registrados en este ámbito.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pending Pre-Authorized Invites */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-[#0F3D6E] dark:text-sky-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Accesos preautorizados pendientes de primer ingreso ({unclaimedInvites.length})
            </h3>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-left text-[11px] uppercase text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">Nombre y Cargo</th>
                <th className="py-2.5 px-3">Correo autorizado</th>
                <th className="py-2.5 px-3">Institución</th>
                <th className="py-2.5 px-3">Rol asignado</th>
                <th className="py-2.5 px-3">Estado</th>
                <th className="py-2.5 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {unclaimedInvites.map((inv) => {
                const inst = instMap.get(inv.institutionId);
                return (
                  <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{inv.fullName}</div>
                      <div className="text-slate-500 dark:text-slate-400">{inv.jobTitle || '—'}</div>
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-700 dark:text-slate-300">{inv.email}</td>
                    <td className="py-3 px-3 text-slate-700 dark:text-slate-300">
                      {inst?.officialName || inv.institutionId}
                    </td>
                    <td className="py-3 px-3 font-medium text-[#0F3D6E] dark:text-sky-400">
                      {formatRoleLabel(inv.role)}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={
                          inv.status === 'active'
                            ? 'text-amber-700 dark:text-amber-400 font-medium'
                            : 'text-slate-500'
                        }
                      >
                        {inv.status === 'active' ? 'Pendiente de ingreso' : 'Deshabilitado'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-3">
                      <button
                        type="button"
                        onClick={() => openEditInvite(inv)}
                        className="text-xs font-medium text-[#0F3D6E] dark:text-sky-400 hover:underline"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRevokeInvite(inv)}
                        className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" />
                        Revocar
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!loading && unclaimedInvites.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500 dark:text-slate-400">
                    No hay invitaciones pendientes. Usá «Habilitar usuario» para autorizar personal administrativo o directivo.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Modal */}
      {modalMode !== 'closed' && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl overflow-hidden my-6">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#0F3D6E] dark:text-sky-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {modalMode === 'invite'
                    ? 'Habilitar nuevo usuario por correo institucional / Google'
                    : `Editar cuenta — ${editingUser?.fullName}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalMode('closed')}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Correo electrónico (cuenta Google) *
                  </label>
                  <input
                    type="email"
                    required
                    disabled={modalMode === 'editUser'}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="secretaria.escuela@gmail.com"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nombre y apellido completo *
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nombre de usuario *
                  </label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="ej.: m.gonzalez"
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Cargo / Función
                  </label>
                  <input
                    type="text"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder="Secretario/a, Preceptor/a, Director/a..."
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Institución asignada *
                  </label>
                  <select
                    disabled={!isGeneralAdmin}
                    value={institutionId}
                    onChange={(e) => setInstitutionId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 disabled:opacity-60"
                  >
                    {institutions.map((inst) => (
                      <option key={inst.id} value={inst.id}>
                        {inst.officialName} ({inst.educationLevel})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Rol principal *
                  </label>
                  <select
                    value={role}
                    onChange={(e) => handleRoleSelect(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  >
                    {availableRoles.map((r) => (
                      <option key={r} value={r}>
                        {formatRoleLabel(r)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Estado de la cuenta
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as AccountStatus)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                  >
                    <option value="active">Activo (Acceso permitido)</option>
                    <option value="inactive">Inactivo (Acceso bloqueado)</option>
                  </select>
                </div>
              </div>

              <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <KeyRound className="w-3.5 h-3.5 text-[#0F3D6E] dark:text-sky-400" />
                  Permisos granulares asignados
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {PERMISSION_LABELS.map((item) => (
                    <label
                      key={item.key}
                      className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 p-2 rounded border border-slate-100 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      <input
                        type="checkbox"
                        checked={permissions[item.key]}
                        disabled={!isGeneralAdmin && item.key === 'canManageInstitutions'}
                        onChange={() => togglePerm(item.key)}
                        className="rounded border-slate-300"
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalMode('closed')}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-semibold text-white bg-[#0F3D6E] hover:bg-[#0B2F56] rounded-md disabled:opacity-50"
                >
                  {saving ? 'Guardando...' : 'Guardar usuario'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

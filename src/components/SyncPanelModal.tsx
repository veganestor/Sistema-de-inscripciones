import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CloudOff,
  Database,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { SyncOperationStatus, SyncOperationType, SyncQueueItem, SyncSummary } from '../types/offline';

interface SyncPanelModalProps {
  open: boolean;
  summary: SyncSummary;
  queueItems: SyncQueueItem[];
  institutionName: string;
  onClose: () => void;
  onSyncNow: () => Promise<void>;
  onRetryOperation: (operationId: string) => Promise<void>;
  onOpenConflict: (operation: SyncQueueItem) => void;
  onDiscardOperation: (operationId: string) => Promise<void>;
}

function formatOperationType(type: SyncOperationType): string {
  switch (type) {
    case 'CREATE_STUDENT_AND_ENROLLMENT':
      return 'Nueva inscripción y legajo';
    case 'REENROLL_STUDENT':
      return 'Reinscripción anual';
    case 'UPDATE_ENROLLMENT':
      return 'Modificación de inscripción';
    case 'UPDATE_STUDENT':
      return 'Actualización de legajo';
    case 'DELETE_ENROLLMENT':
      return 'Eliminación de inscripción';
  }
}

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Aún sin sincronizar';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function statusPill(status: SyncOperationStatus) {
  switch (status) {
    case 'synced':
      return {
        label: 'Sincronizado',
        className:
          'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
        icon: <CheckCircle2 className="w-3 h-3" />,
      };
    case 'pending':
      return {
        label: 'Pendiente (local)',
        className:
          'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
        icon: <Clock className="w-3 h-3" />,
      };
    case 'syncing':
      return {
        label: 'Sincronizando',
        className:
          'bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800',
        icon: <RefreshCw className="w-3 h-3 animate-spin" />,
      };
    case 'permission_denied':
      return {
        label: 'Rechazado por permisos',
        className:
          'bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-300 border-red-200 dark:border-red-800',
        icon: <ShieldAlert className="w-3 h-3" />,
      };
    case 'conflict':
      return {
        label: 'Conflicto detectado',
        className:
          'bg-orange-50 dark:bg-orange-950/50 text-orange-800 dark:text-orange-300 border-orange-200 dark:border-orange-800',
        icon: <AlertTriangle className="w-3 h-3" />,
      };
    case 'error':
      return {
        label: 'Error',
        className:
          'bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-300 border-red-200 dark:border-red-800',
        icon: <AlertTriangle className="w-3 h-3" />,
      };
  }
}

export function SyncPanelModal({
  open,
  summary,
  queueItems,
  institutionName,
  onClose,
  onSyncNow,
  onRetryOperation,
  onOpenConflict,
  onDiscardOperation,
}: SyncPanelModalProps) {
  const [filter, setFilter] = useState<'active' | 'all' | 'synced'>('active');
  const [busyOpId, setBusyOpId] = useState<string | null>(null);
  const [confirmDiscardId, setConfirmDiscardId] = useState<string | null>(null);

  const filteredItems = useMemo(() => {
    if (filter === 'active') {
      return queueItems.filter((item) => item.status !== 'synced');
    }
    if (filter === 'synced') {
      return queueItems.filter((item) => item.status === 'synced');
    }
    return queueItems;
  }, [queueItems, filter]);

  if (!open) return null;

  const totalAlerts = summary.errorCount + summary.permissionDeniedCount;

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/60 overflow-y-auto p-4 sm:p-6 flex items-start justify-center">
      <div className="w-full max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl overflow-hidden my-4">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${
                summary.isOnline
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                  : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400'
              }`}
            >
              {summary.isOnline ? <Wifi className="w-5 h-5" /> : <WifiOff className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                Estado de conexión y sincronización — {institutionName}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Base local persistente (IndexedDB) · Última sincronización:{' '}
                <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {formatDateTime(summary.lastSyncAt)}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!summary.isOnline || summary.isSyncing}
              onClick={() => void onSyncNow()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F3D6E] dark:bg-sky-600 hover:bg-[#0B2F56] dark:hover:bg-sky-500 rounded-md disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${summary.isSyncing ? 'animate-spin' : ''}`} />
              {summary.isSyncing ? 'Sincronizando...' : 'Sincronizar ahora'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar panel de sincronización"
              className="p-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Connection Banner */}
        <div
          className={`px-5 py-2.5 text-xs flex items-center justify-between gap-3 border-b ${
            summary.isOnline
              ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-300'
              : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-300'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            {summary.isOnline ? (
              <>
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                Conectado a Internet — Las operaciones válidas se sincronizan automáticamente con
                Firebase respetando los permisos del usuario.
              </>
            ) : (
              <>
                <CloudOff className="w-4 h-4 shrink-0" />
                Sin conexión — Podés registrar alumnos, consultar legajos, emitir Fichas PDF y
                exportar Excel. Los cambios quedan guardados localmente hasta reconectar.
              </>
            )}
          </div>
        </div>

        {/* Summary Counters */}
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Database className="w-3.5 h-3.5 text-[#0F3D6E] dark:text-sky-400" />
                En base local
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {summary.localRecordsCount}
              </div>
            </div>

            <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Sincronizados</div>
              <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
                {summary.syncedCount}
              </div>
            </div>

            <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Pendientes</div>
              <div className="text-xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-1">
                {summary.pendingCount}
              </div>
            </div>

            <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Errores / Permisos
              </div>
              <div
                className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                  totalAlerts > 0
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                {totalAlerts}
              </div>
            </div>

            <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Conflictos</div>
              <div
                className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                  summary.conflictCount > 0
                    ? 'text-orange-700 dark:text-orange-400'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                {summary.conflictCount}
              </div>
            </div>
          </div>

          {/* Filter Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
            <div className="flex items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setFilter('active')}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                  filter === 'active'
                    ? 'bg-[#EEF4FA] dark:bg-sky-950/60 text-[#0F3D6E] dark:text-sky-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                Pendientes y alertas ({queueItems.filter((i) => i.status !== 'synced').length})
              </button>
              <button
                type="button"
                onClick={() => setFilter('synced')}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                  filter === 'synced'
                    ? 'bg-[#EEF4FA] dark:bg-sky-950/60 text-[#0F3D6E] dark:text-sky-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                Sincronizados ({queueItems.filter((i) => i.status === 'synced').length})
              </button>
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                  filter === 'all'
                    ? 'bg-[#EEF4FA] dark:bg-sky-950/60 text-[#0F3D6E] dark:text-sky-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                Historial completo ({queueItems.length})
              </button>
            </div>
          </div>

          {/* Queue List */}
          {filteredItems.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-md">
              {filter === 'active'
                ? 'No hay operaciones pendientes, errores ni conflictos en esta institución.'
                : 'No hay registros en la cola de sincronización para el filtro seleccionado.'}
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {filteredItems.map((item) => {
                const badge = statusPill(item.status);
                const isBusy = busyOpId === item.operationId;
                const isConfirmingDiscard = confirmDiscardId === item.operationId;

                return (
                  <div
                    key={item.operationId}
                    className="p-3.5 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40 space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold border rounded ${badge.className}`}
                          >
                            {badge.icon}
                            {badge.label}
                          </span>
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {formatOperationType(item.operationType)}
                          </span>
                        </div>
                        <div className="text-xs text-slate-700 dark:text-slate-300 mt-1 font-medium">
                          {item.recordLabel}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                          <span>Responsable: {item.responsibleName}</span>
                          <span className="font-mono tabular-nums">
                            Fecha: {formatDateTime(item.createdAt)}
                          </span>
                          <span className="font-mono tabular-nums">
                            Intentos: {item.attempts}
                          </span>
                        </div>
                      </div>

                      {item.status !== 'synced' && (
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {item.status === 'conflict' && (
                            <button
                              type="button"
                              onClick={() => onOpenConflict(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-md"
                            >
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Resolver conflicto
                            </button>
                          )}

                          {item.status !== 'conflict' && (
                            <button
                              type="button"
                              disabled={!summary.isOnline || isBusy}
                              onClick={async () => {
                                setBusyOpId(item.operationId);
                                try {
                                  await onRetryOperation(item.operationId);
                                } finally {
                                  setBusyOpId(null);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0F3D6E] dark:text-sky-300 bg-[#EEF4FA] dark:bg-sky-950/60 hover:bg-[#DCE8F5] dark:hover:bg-sky-900/60 rounded-md disabled:opacity-50"
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`}
                              />
                              Reintentar
                            </button>
                          )}

                          {isConfirmingDiscard ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={async () => {
                                  setBusyOpId(item.operationId);
                                  try {
                                    await onDiscardOperation(item.operationId);
                                    setConfirmDiscardId(null);
                                  } finally {
                                    setBusyOpId(null);
                                  }
                                }}
                                className="px-2 py-1 text-[11px] font-semibold text-white bg-red-700 hover:bg-red-800 rounded"
                              >
                                Confirmar descarte
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDiscardId(null)}
                                className="px-2 py-1 text-[11px] text-slate-600 dark:text-slate-300"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              title="Descartar operación pendiente local"
                              onClick={() => setConfirmDiscardId(item.operationId)}
                              className="p-1.5 text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {item.lastError && item.status !== 'synced' && (
                      <div
                        className={`p-2.5 rounded text-[11px] border ${
                          item.status === 'permission_denied' || item.status === 'error'
                            ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-800 dark:text-red-300'
                            : item.status === 'conflict'
                              ? 'bg-orange-50 dark:bg-orange-950/40 border-orange-200 dark:border-orange-900 text-orange-800 dark:text-orange-300'
                              : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        <span className="font-semibold">
                          {item.status === 'permission_denied'
                            ? 'Motivo del rechazo de Firebase: '
                            : 'Detalle: '}
                        </span>
                        {item.lastError}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

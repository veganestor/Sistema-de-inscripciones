import { useState } from 'react';
import { AlertTriangle, Lock, LogOut, RefreshCw, Trash2, X } from 'lucide-react';

interface SafeLogoutModalProps {
  open: boolean;
  unsyncedCount: number;
  isOnline: boolean;
  userEmail: string;
  onCancel: () => void;
  onSyncFirst: () => Promise<void>;
  onLogoutKeepProtected: () => Promise<void>;
  onLogoutDiscardAll: () => Promise<void>;
}

export function SafeLogoutModal({
  open,
  unsyncedCount,
  isOnline,
  userEmail,
  onCancel,
  onSyncFirst,
  onLogoutKeepProtected,
  onLogoutDiscardAll,
}: SafeLogoutModalProps) {
  const [busyAction, setBusyAction] = useState<'sync' | 'keep' | 'discard' | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[75] bg-slate-950/65 p-4 flex items-center justify-center">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 bg-amber-50/80 dark:bg-amber-950/30">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Hay {unsyncedCount}{' '}
                {unsyncedCount === 1
                  ? 'operación local sin sincronizar'
                  : 'operaciones locales sin sincronizar'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Para evitar pérdida de datos, elegí cómo proceder antes de cerrar la sesión de{' '}
                <span className="font-medium">{userEmail}</span>.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 text-slate-500 hover:text-slate-800 dark:text-slate-400"
            aria-label="Cancelar cierre de sesión"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 text-xs">
          {isOnline && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={async () => {
                setBusyAction('sync');
                try {
                  await onSyncFirst();
                } finally {
                  setBusyAction(null);
                }
              }}
              className="w-full text-left p-3.5 rounded-md border border-[#0F3D6E]/30 dark:border-sky-700 bg-[#EEF4FA] dark:bg-sky-950/40 hover:bg-[#DFECF8] dark:hover:bg-sky-950/70 transition-colors flex items-start gap-3 disabled:opacity-50"
            >
              <RefreshCw
                className={`w-4 h-4 text-[#0F3D6E] dark:text-sky-400 shrink-0 mt-0.5 ${
                  busyAction === 'sync' ? 'animate-spin' : ''
                }`}
              />
              <div>
                <div className="font-semibold text-[#0F3D6E] dark:text-sky-300">
                  {busyAction === 'sync'
                    ? 'Sincronizando con Firebase...'
                    : 'Sincronizar ahora antes de salir (Recomendado)'}
                </div>
                <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                  Envía los registros pendientes a Firebase ahora mismo y verificá el resultado en el
                  panel de sincronización.
                </p>
              </div>
            </button>
          )}

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={async () => {
              setBusyAction('keep');
              try {
                await onLogoutKeepProtected();
              } finally {
                setBusyAction(null);
              }
            }}
            className="w-full text-left p-3.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors flex items-start gap-3 disabled:opacity-50"
          >
            <Lock className="w-4 h-4 text-slate-700 dark:text-slate-300 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {busyAction === 'keep'
                  ? 'Cerrando sesión...'
                  : 'Cerrar sesión y resguardar registros pendientes para mi cuenta'}
              </div>
              <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                Limpia la caché sincronizada y mantiene tus pendientes aislados por usuario. Ninguna
                otra cuenta que ingrese en este dispositivo podrá verlos.
              </p>
            </div>
          </button>

          {!confirmDiscard ? (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => setConfirmDiscard(true)}
              className="w-full text-left p-3 rounded-md border border-red-200 dark:border-red-900/70 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors flex items-center gap-2.5 disabled:opacity-50"
            >
              <Trash2 className="w-4 h-4 shrink-0" />
              <span className="font-medium">
                Descartar cambios locales pendientes y limpiar este dispositivo
              </span>
            </button>
          ) : (
            <div className="p-3.5 rounded-md border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 space-y-2.5">
              <p className="font-medium text-red-800 dark:text-red-300">
                ¿Confirmás descartar permanentemente las {unsyncedCount} operaciones no enviadas a
                Firebase? Esta acción no se puede deshacer.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDiscard(false)}
                  className="px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded"
                >
                  Volver
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={async () => {
                    setBusyAction('discard');
                    try {
                      await onLogoutDiscardAll();
                    } finally {
                      setBusyAction(null);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded disabled:opacity-50"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {busyAction === 'discard' ? 'Limpiando...' : 'Descartar y cerrar sesión'}
                </button>
              </div>
            </div>
          )}

          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={onCancel}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
            >
              Cancelar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

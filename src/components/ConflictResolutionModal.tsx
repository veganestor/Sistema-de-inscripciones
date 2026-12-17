import { useEffect, useState } from 'react';
import { AlertTriangle, Check, Cloud, HardDrive, Merge, X } from 'lucide-react';
import type { SyncQueueItem } from '../types/offline';

interface ConflictResolutionModalProps {
  operation: SyncQueueItem | null;
  onClose: () => void;
  onKeepLocal: (operationId: string) => Promise<void>;
  onAcceptRemote: (operationId: string) => Promise<void>;
  onApplyMerge: (
    operationId: string,
    choices: Record<string, 'local' | 'remote'>
  ) => Promise<void>;
}

function formatDateTime(msOrIso: number | string | undefined): string {
  if (!msOrIso) return '—';
  const d = typeof msOrIso === 'number' ? new Date(msOrIso) : new Date(msOrIso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ConflictResolutionModal({
  operation,
  onClose,
  onKeepLocal,
  onAcceptRemote,
  onApplyMerge,
}: ConflictResolutionModalProps) {
  const [choices, setChoices] = useState<Record<string, 'local' | 'remote'>>({});
  const [submitting, setSubmitting] = useState<'local' | 'remote' | 'merge' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!operation?.conflictData) {
      setChoices({});
      setErrorMsg(null);
      return;
    }
    const initial: Record<string, 'local' | 'remote'> = {};
    for (const diff of operation.conflictData.diffFields) {
      initial[`${diff.section}:${diff.field}`] = 'local';
    }
    setChoices(initial);
    setErrorMsg(null);
  }, [operation?.operationId, operation?.conflictData]);

  if (!operation || !operation.conflictData) return null;

  const conflict = operation.conflictData;

  const handleAction = async (mode: 'local' | 'remote' | 'merge') => {
    setSubmitting(mode);
    setErrorMsg(null);
    try {
      if (mode === 'local') {
        await onKeepLocal(operation.operationId);
      } else if (mode === 'remote') {
        await onAcceptRemote(operation.operationId);
      } else {
        await onApplyMerge(operation.operationId, choices);
      }
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/65 overflow-y-auto p-4 sm:p-6 flex items-center justify-center">
      <div className="w-full max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl overflow-hidden my-4">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 bg-orange-50/70 dark:bg-orange-950/30">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-orange-600 dark:text-orange-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Resolución de conflicto de sincronización
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                {operation.recordLabel} — Este registro también fue modificado en la nube mientras
                trabajabas offline. Elegí qué versión conservar para no sobrescribir datos sin
                control.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            aria-label="Cerrar resolución de conflicto"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-md border border-amber-200 dark:border-amber-800/70 bg-amber-50/50 dark:bg-amber-950/20">
              <div className="flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-300">
                <HardDrive className="w-3.5 h-3.5" />
                Versión local (tu dispositivo)
              </div>
              <div className="text-slate-600 dark:text-slate-400 mt-1">
                Responsable: {operation.responsibleName}
              </div>
              <div className="text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                Modificado: {formatDateTime(operation.updatedAt)}
              </div>
            </div>

            <div className="p-3 rounded-md border border-sky-200 dark:border-sky-800/70 bg-sky-50/50 dark:bg-sky-950/20">
              <div className="flex items-center gap-1.5 font-semibold text-[#0F3D6E] dark:text-sky-300">
                <Cloud className="w-3.5 h-3.5" />
                Versión actual en la nube (Firebase)
              </div>
              <div className="text-slate-600 dark:text-slate-400 mt-1">
                Responsable: {conflict.remoteUpdatedByName}
              </div>
              <div className="text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                Actualizado: {formatDateTime(conflict.remoteUpdatedAtMs)}
              </div>
            </div>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
            <div className="overflow-x-auto max-h-72 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                    <th className="py-2 px-3 font-semibold">Campo en conflicto</th>
                    <th className="py-2 px-3 font-semibold">Versión local</th>
                    <th className="py-2 px-3 font-semibold">Versión nube</th>
                    <th className="py-2 px-3 font-semibold text-right">Conservar en combinación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {conflict.diffFields.map((diff) => {
                    const key = `${diff.section}:${diff.field}`;
                    const picked = choices[key] || 'local';
                    return (
                      <tr key={key} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                        <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">
                          {diff.label}
                        </td>
                        <td
                          className={`py-2.5 px-3 ${
                            picked === 'local'
                              ? 'bg-amber-50/70 dark:bg-amber-950/30 font-semibold text-slate-900 dark:text-slate-100'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {diff.localValue}
                        </td>
                        <td
                          className={`py-2.5 px-3 ${
                            picked === 'remote'
                              ? 'bg-sky-50/70 dark:bg-sky-950/30 font-semibold text-slate-900 dark:text-slate-100'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {diff.remoteValue}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setChoices((prev) => ({ ...prev, [key]: 'local' }))}
                              className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                                picked === 'local'
                                  ? 'bg-amber-600 text-white border-amber-600'
                                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              Local
                            </button>
                            <button
                              type="button"
                              onClick={() => setChoices((prev) => ({ ...prev, [key]: 'remote' }))}
                              className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                                picked === 'remote'
                                  ? 'bg-[#0F3D6E] dark:bg-sky-600 text-white border-[#0F3D6E] dark:border-sky-600'
                                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              Nube
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              disabled={submitting !== null}
              onClick={() => void handleAction('remote')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md disabled:opacity-50"
            >
              <Cloud className="w-3.5 h-3.5" />
              {submitting === 'remote' ? 'Aplicando...' : 'Aceptar versión de la nube'}
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={submitting !== null}
                onClick={() => void handleAction('local')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-amber-900 dark:text-amber-200 bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 hover:bg-amber-200/70 dark:hover:bg-amber-900/60 rounded-md disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                {submitting === 'local' ? 'Sobrescribiendo...' : 'Conservar toda mi versión local'}
              </button>

              <button
                type="button"
                disabled={submitting !== null}
                onClick={() => void handleAction('merge')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F3D6E] dark:bg-sky-600 hover:bg-[#0B2F56] dark:hover:bg-sky-500 rounded-md disabled:opacity-50"
              >
                <Merge className="w-3.5 h-3.5" />
                {submitting === 'merge' ? 'Guardando...' : 'Aplicar combinación elegida'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

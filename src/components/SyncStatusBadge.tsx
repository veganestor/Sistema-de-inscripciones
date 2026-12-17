import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CloudOff,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import type { RecordSyncStatus } from '../types/offline';

interface SyncStatusBadgeProps {
  status?: RecordSyncStatus;
  errorMessage?: string;
  showWhenSynced?: boolean;
  onClick?: () => void;
}

export function SyncStatusBadge({
  status,
  errorMessage,
  showWhenSynced = false,
  onClick,
}: SyncStatusBadgeProps) {
  const effective: RecordSyncStatus = status || 'synced';

  if (effective === 'synced') {
    if (!showWhenSynced) return null;
    return (
      <span
        className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400"
        title="Guardado y sincronizado en la nube"
      >
        <CheckCircle2 className="w-3 h-3 shrink-0" />
        Sincronizado
      </span>
    );
  }

  let label = 'Solo local · Pendiente';
  let style =
    'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800';
  let icon = <CloudOff className="w-3 h-3 shrink-0" />;

  if (effective === 'pending_update') {
    label = 'Modificado local · Pendiente';
    icon = <Clock className="w-3 h-3 shrink-0" />;
  } else if (effective === 'syncing') {
    label = 'Sincronizando...';
    style =
      'bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800';
    icon = <Loader2 className="w-3 h-3 shrink-0 animate-spin" />;
  } else if (effective === 'permission_denied') {
    label = 'Rechazado por permisos';
    style =
      'bg-red-50 dark:bg-red-950/60 text-red-800 dark:text-red-300 border-red-200 dark:border-red-800';
    icon = <ShieldAlert className="w-3 h-3 shrink-0" />;
  } else if (effective === 'conflict') {
    label = 'Conflicto de datos';
    style =
      'bg-orange-50 dark:bg-orange-950/60 text-orange-800 dark:text-orange-300 border-orange-200 dark:border-orange-800';
    icon = <AlertTriangle className="w-3 h-3 shrink-0" />;
  } else if (effective === 'error') {
    label = 'Error de sincronización';
    style =
      'bg-red-50 dark:bg-red-950/60 text-red-800 dark:text-red-300 border-red-200 dark:border-red-800';
    icon = <AlertTriangle className="w-3 h-3 shrink-0" />;
  }

  const baseClass = `inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold border rounded ${style} whitespace-nowrap`;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={errorMessage || `${label}. Hacé clic para ver detalles en el panel de sincronización.`}
        className={`${baseClass} hover:opacity-85 transition-opacity`}
      >
        {icon}
        <span>{label}</span>
      </button>
    );
  }

  return (
    <span title={errorMessage || label} className={baseClass}>
      {icon}
      <span>{label}</span>
    </span>
  );
}

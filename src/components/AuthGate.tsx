import { useState } from 'react';
import {
  BookOpen,
  Building2,
  CalendarRange,
  FileSpreadsheet,
  History,
  LogIn,
  LogOut,
  ShieldAlert,
} from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';

const HERO_IMAGE_PATH = '/src/assets/images/escuela_patio_tucuman_1797514095392.jpg';

interface AuthGateProps {
  accessStatus?: 'unauthorized' | 'inactive' | null;
  accessEmail?: string;
  onSignOut?: () => void;
}

export function AuthGate({ accessStatus = null, accessEmail, onSignOut }: AuthGateProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imageError, setImageError] = useState(false);

  const handleLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo iniciar sesión.';
      if (!msg.includes('popup-closed-by-user')) {
        setError('No se pudo completar el acceso con Google. Intentá nuevamente.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 flex flex-col">
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 lg:px-10 py-4 flex items-center justify-between gap-8">
        <div className="flex items-center gap-2.5 min-w-0">
          <Building2 className="w-5 h-5 text-[#0F3D6E] dark:text-sky-400 shrink-0" />
          <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap truncate">
            Plataforma de Gestión Escolar — Tucumán
          </span>
        </div>
        <div className="hidden md:flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span>Multinivel y Multiinstitucional</span>
          <span aria-hidden="true">·</span>
          <span>Provincia de Tucumán</span>
        </div>
        {accessStatus && onSignOut ? (
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-4 h-4" />
            Cambiar de cuenta
          </button>
        ) : (
          <button
            type="button"
            onClick={handleLogin}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F3D6E] dark:bg-sky-600 rounded-md hover:bg-[#0B2F56] dark:hover:bg-sky-500 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <LogIn className="w-4 h-4" />
            {loading ? 'Ingresando...' : 'Ingresar'}
          </button>
        )}
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 lg:px-10 py-12 lg:py-16 flex items-center">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch w-full">
          <div className="lg:col-span-6 flex flex-col justify-between py-2">
            <div className="space-y-6">
              <div className="text-xs font-medium text-[#0F3D6E] dark:text-sky-400 tracking-wide">
                Gestión escolar permanente · Todos los niveles y modalidades
              </div>

              <h1 className="text-3xl lg:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-tight max-w-xl">
                Administración de inscripciones escolares para establecimientos de Tucumán
              </h1>

              <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                Adaptable a Educación Inicial, Primaria, Secundaria, Superior, Técnico Profesional,
                Especial y Jóvenes y Adultos. Cada institución opera con su propia identidad,
                escudo, oferta anual, fichas PDF A4, auditoría administrativa y trazabilidad en Excel.
              </p>

              {accessStatus ? (
                <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-lg p-5 space-y-3">
                  <div className="flex items-start gap-3">
                    <ShieldAlert className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <h2 className="text-sm font-semibold text-amber-950 dark:text-amber-200">
                        {accessStatus === 'inactive'
                          ? 'Cuenta institucional inactiva'
                          : 'Cuenta pendiente de autorización'}
                      </h2>
                      <p className="text-xs text-amber-900/80 dark:text-amber-200/80 leading-relaxed">
                        {accessStatus === 'inactive'
                          ? `La cuenta ${accessEmail || ''} se encuentra temporalmente desactivada. Comunicate con el administrador institucional o general para reactivar el acceso.`
                          : `El correo ${accessEmail || ''} todavía no está habilitado en ninguna institución. Solicitá al Administrador General o Institucional que registre tu correo en Gestión de Usuarios.`}
                      </p>
                    </div>
                  </div>
                  {onSignOut && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={onSignOut}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F3D6E] dark:bg-sky-600 rounded-md hover:bg-[#0B2F56] dark:hover:bg-sky-500 transition-colors"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Cerrar sesión y probar con otra cuenta
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="pt-2 space-y-3">
                  <button
                    type="button"
                    onClick={handleLogin}
                    disabled={loading}
                    className="inline-flex items-center justify-center gap-2.5 px-6 py-3 text-sm font-semibold text-white bg-[#0F3D6E] dark:bg-sky-600 rounded-md hover:bg-[#0B2F56] dark:hover:bg-sky-500 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                  >
                    <LogIn className="w-4 h-4" />
                    {loading ? 'Verificando acceso...' : 'Acceder con cuenta institucional de Google'}
                  </button>
                  {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-10 mt-10 border-t border-slate-200 dark:border-slate-800">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <CalendarRange className="w-4 h-4 text-[#0F3D6E] dark:text-sky-400 shrink-0" />
                  <span>Multianual y multinivel</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Configurá salas, grados, cursos o carreras independientes para cada ciclo lectivo.
                </p>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <History className="w-4 h-4 text-[#0F3D6E] dark:text-sky-400 shrink-0" />
                  <span>Trazabilidad y roles</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Cada inscripción registra automáticamente responsable, fecha, hora y auditoría inmutable.
                </p>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <FileSpreadsheet className="w-4 h-4 text-[#0F3D6E] dark:text-sky-400 shrink-0" />
                  <span>PDF A4 y Excel</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Generá fichas con identidad institucional y planillas Excel con hoja de trazabilidad.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[320px] rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 relative">
              {!imageError ? (
                <img
                  src={HERO_IMAGE_PATH}
                  alt="Establecimiento educativo de la Provincia de Tucumán"
                  referrerPolicy="no-referrer"
                  onError={() => setImageError(true)}
                  className="w-full h-full object-cover lg:h-full"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-10 bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-900 text-slate-600 dark:text-slate-300 gap-3">
                  <BookOpen className="w-10 h-10 text-[#0F3D6E] dark:text-sky-400" />
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    Plataforma Multinivel y Multiinstitucional de Gestión Escolar
                  </p>
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-transparent p-6 text-white">
                <div className="text-xs text-slate-200">
                  Inicial · Primaria · Secundaria · Superior · Técnica · Especial · EPJA
                </div>
                <div className="text-sm font-semibold mt-1">
                  Datos aislados por establecimiento y sincronizados de forma segura en la nube
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  ClipboardList,
  CloudOff,
  Compass,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sun,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { AuditLogView } from './components/AuditLogView';
import { AuthGate } from './components/AuthGate';
import { BulkPdfView } from './components/BulkPdfView';
import { ComparisonView } from './components/ComparisonView';
import { ConflictResolutionModal } from './components/ConflictResolutionModal';
import { DashboardView } from './components/DashboardView';
import { EnrollmentModal } from './components/EnrollmentModal';
import { EnrollmentsView } from './components/EnrollmentsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExcelExportView } from './components/ExcelExportView';
import { FichaPdfPreviewModal } from './components/FichaPdfPreviewModal';
import { HelpCenterView } from './components/HelpCenterView';
import { InstitutionsView } from './components/InstitutionsView';
import { InteractiveTourOverlay } from './components/InteractiveTourOverlay';
import { SafeLogoutModal } from './components/SafeLogoutModal';
import { SettingsView } from './components/SettingsView';
import { SetupWizard } from './components/SetupWizard';
import { StudentsView } from './components/StudentsView';
import { SyncPanelModal } from './components/SyncPanelModal';
import { UsersView } from './components/UsersView';
import { VirtualAssistantWidget } from './components/VirtualAssistantWidget';
import { INTERACTIVE_TOURS } from './data/interactiveTours';
import {
  BUILT_IN_KNOWLEDGE_BASE,
  canUserAccessHelpItem,
} from './data/knowledgeBase';
import { auth, signOutUser } from './lib/firebase';
import {
  clearUserLocalDataOnLogout,
  getUnsyncedQueueCountForUser,
} from './lib/offlineDb';
import { formatRoleLabel, INITIAL_BOOTSTRAP_YEAR } from './lib/tucumanTemplates';
import {
  buildDefaultAssistantConfig,
  loadHelpContentItems,
  loadPlatformAssistantConfig,
  loadUserTutorialProgress,
  saveTutorialProgress,
} from './services/assistantService';
import {
  createStudentAndEnrollmentHybrid,
  deleteEnrollmentHybrid,
  discardQueuedOperation,
  getSyncQueueForInstitution,
  getSyncSummary,
  isBrowserOnline,
  loadInstitutionsHybrid,
  loadWorkspaceHybrid,
  readLocalWorkspace,
  reenrollStudentHybrid,
  resolveConflictAcceptRemote,
  resolveConflictKeepLocal,
  resolveConflictMerged,
  resolveSessionHybrid,
  synchronizePendingQueue,
  syncSingleOperation,
  updateEnrollmentAndStudentHybrid,
  updateStudentProfileHybrid,
} from './services/offlineSyncService';
import type {
  HelpContentItem,
  InteractiveTourDefinition,
  PlatformAssistantConfig,
  TutorialProgressRecord,
} from './types/assistant';
import type { SyncQueueItem, SyncSummary } from './types/offline';
import {
  copyOfferingsToYear,
  createAcademicYear,
  createCourseOffering,
  deleteCourseOffering,
  loadInstitutionWorkspace,
  loadSampleMultiYearDemo,
  logDocumentActivity,
  migrateLegacyLosBulacioIfNeeded,
  transferEnrollmentToInstitution,
  updateAcademicYear,
  updateCourseOffering,
  updateInstitution,
  type WorkspaceSnapshot,
} from './services/schoolService';
import type {
  AcademicYear,
  AppSection,
  AppUser,
  CourseOffering,
  Enrollment,
  EnrollmentFormInput,
  Institution,
  SchoolShift,
  Student,
  StudentFormInput,
} from './types/school';

const THEME_STORAGE_KEY = 'tucuman_theme';
const ACTIVE_INST_STORAGE_KEY = 'tucuman_active_inst';

interface NavItemDef {
  id: AppSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'operacion' | 'administracion';
}

const ALL_NAV_ITEMS: NavItemDef[] = [
  { id: 'dashboard', label: 'Panel principal', icon: LayoutDashboard, group: 'operacion' },
  { id: 'enrollments', label: 'Inscripciones', icon: ClipboardList, group: 'operacion' },
  { id: 'students', label: 'Alumnos e historial', icon: Users, group: 'operacion' },
  { id: 'pdf', label: 'Fichas PDF', icon: FileText, group: 'operacion' },
  { id: 'comparison', label: 'Comparativa anual', icon: BarChart3, group: 'operacion' },
  { id: 'export', label: 'Exportar a Excel', icon: FileSpreadsheet, group: 'operacion' },
  { id: 'settings', label: 'Ciclos y oferta', icon: Settings, group: 'administracion' },
  { id: 'institutions', label: 'Instituciones', icon: Building2, group: 'administracion' },
  { id: 'users', label: 'Usuarios y roles', icon: ShieldCheck, group: 'administracion' },
  { id: 'audit', label: 'Auditoría', icon: History, group: 'administracion' },
  { id: 'help', label: 'Centro de ayuda', icon: HelpCircle, group: 'operacion' },
];

const EMPTY_WORKSPACE: WorkspaceSnapshot = {
  academicYears: [],
  offerings: [],
  students: [],
  enrollments: [],
  auditLogs: [],
};

function readInitialDarkMode(): boolean {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
  } catch {
    // Ignore storage read errors in restricted iframes
  }
  return false;
}

function WorkspaceShell() {
  const [darkMode, setDarkMode] = useState<boolean>(readInitialDarkMode);

  // Auth & RBAC session state
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [resolvingSession, setResolvingSession] = useState(false);
  const [accessStatus, setAccessStatus] = useState<'unauthorized' | 'inactive' | null>(null);
  const [accessEmail, setAccessEmail] = useState<string>('');
  const [appUser, setAppUser] = useState<AppUser | null>(null);

  // Multi-institutional state
  const [institutionsReady, setInstitutionsReady] = useState(false);
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [activeInstitutionId, setActiveInstitutionId] = useState<string>('');
  const [showNewInstWizard, setShowNewInstWizard] = useState(false);

  // Active institution workspace state
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot>(EMPTY_WORKSPACE);

  const [section, setSection] = useState<AppSection>('dashboard');
  const [selectedYear, setSelectedYear] = useState<number>(INITIAL_BOOTSTRAP_YEAR);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [focusedStudentId, setFocusedStudentId] = useState<string | null>(null);

  // Enrollment modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEnrollment, setEditingEnrollment] = useState<Enrollment | null>(null);
  const [preselectedStudent, setPreselectedStudent] = useState<Student | null>(null);

  // PDF Preview Modal state (resolves live data from workspace)
  const [previewEnrollmentId, setPreviewEnrollmentId] = useState<string | null>(null);

  const [loadingDemo, setLoadingDemo] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  // Virtual Assistant, Help Center & Interactive Tours state
  const [assistantConfig, setAssistantConfig] = useState<PlatformAssistantConfig>(
    buildDefaultAssistantConfig
  );
  const [customHelpItems, setCustomHelpItems] = useState<HelpContentItem[]>([]);
  const [tutorialProgress, setTutorialProgress] = useState<TutorialProgressRecord[]>([]);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [pendingAssistantPrompt, setPendingAssistantPrompt] = useState<{
    id: number;
    prompt: string;
    isContextualGuide?: boolean;
  } | null>(null);
  const [focusedHelpItemId, setFocusedHelpItemId] = useState<string | null>(null);
  const [activeTour, setActiveTour] = useState<InteractiveTourDefinition | null>(null);

  // Offline Mode & Synchronization Engine state
  const [isOnline, setIsOnline] = useState<boolean>(isBrowserOnline);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncPanelOpen, setSyncPanelOpen] = useState<boolean>(false);
  const [syncQueueItems, setSyncQueueItems] = useState<SyncQueueItem[]>([]);
  const [syncSummary, setSyncSummary] = useState<SyncSummary>({
    isOnline: isBrowserOnline(),
    isSyncing: false,
    localRecordsCount: 0,
    pendingCount: 0,
    syncedCount: 0,
    errorCount: 0,
    permissionDeniedCount: 0,
    conflictCount: 0,
    lastSyncAt: null,
  });
  const [activeConflictOp, setActiveConflictOp] = useState<SyncQueueItem | null>(null);
  const [safeLogoutOpen, setSafeLogoutOpen] = useState<boolean>(false);
  const [unsyncedLogoutCount, setUnsyncedLogoutCount] = useState<number>(0);

  if (fatalError) {
    throw fatalError;
  }

  // Apply Light/Dark mode class to <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage write errors
    }
  }, [darkMode]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((curr) => (curr === message ? null : curr));
    }, 4000);
  }, []);

  // Listen to browser online/offline connectivity events
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setSyncSummary((prev) => ({ ...prev, isOnline: true }));
    };
    const handleOffline = () => {
      setIsOnline(false);
      setSyncSummary((prev) => ({ ...prev, isOnline: false }));
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Listen to Firebase Authentication
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setFirebaseUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setAppUser(null);
        setAccessStatus(null);
        setAccessEmail('');
        setInstitutions([]);
        setInstitutionsReady(false);
        setActiveInstitutionId('');
        setWorkspace(EMPTY_WORKSPACE);
        setSyncQueueItems([]);
        setSyncPanelOpen(false);
        setActiveConflictOp(null);
        setSafeLogoutOpen(false);
      }
    });
    return unsub;
  }, []);

  const activeInstitution = useMemo(
    () => institutions.find((i) => i.id === activeInstitutionId) || institutions[0] || null,
    [institutions, activeInstitutionId]
  );

  const canViewAudit = useMemo(() => {
    if (!appUser) return false;
    return (
      appUser.role === 'ADMINISTRADOR_GENERAL' ||
      appUser.role === 'ADMINISTRADOR_INSTITUCIONAL' ||
      appUser.permissions.canViewAudit
    );
  }, [appUser]);

  const refreshSyncState = useCallback(
    async (
      ownerUid: string,
      institutionId: string,
      onlineNow: boolean = isOnline,
      syncingNow: boolean = isSyncing
    ) => {
      try {
        const [queue, summary] = await Promise.all([
          getSyncQueueForInstitution(ownerUid, institutionId),
          getSyncSummary({
            ownerUid,
            institutionId,
            isOnline: onlineNow,
            isSyncing: syncingNow,
          }),
        ]);
        setSyncQueueItems(queue);
        setSyncSummary(summary);
      } catch {
        // Non-blocking IndexedDB telemetry read
      }
    },
    [isOnline, isSyncing]
  );

  const refreshInstitutions = useCallback(
    async (userObj: AppUser, preferredInstId?: string) => {
      const { institutions: list } = await loadInstitutionsHybrid(userObj);
      setInstitutions(list);
      setInstitutionsReady(true);

      if (list.length === 0) {
        setActiveInstitutionId('');
        return list;
      }

      let storedId = '';
      try {
        storedId = window.localStorage.getItem(ACTIVE_INST_STORAGE_KEY) || '';
      } catch {
        storedId = '';
      }

      const candidate =
        preferredInstId ||
        (activeInstitutionId && list.some((i) => i.id === activeInstitutionId)
          ? activeInstitutionId
          : '') ||
        (storedId && list.some((i) => i.id === storedId) ? storedId : '') ||
        (userObj.institutionId && list.some((i) => i.id === userObj.institutionId)
          ? userObj.institutionId
          : '') ||
        list[0].id;

      setActiveInstitutionId(candidate);
      try {
        window.localStorage.setItem(ACTIVE_INST_STORAGE_KEY, candidate);
      } catch {
        // Ignore storage write errors
      }
      return list;
    },
    [activeInstitutionId]
  );

  const refreshWorkspace = useCallback(
    async (
      ownerUid: string,
      institution: Institution,
      includeAudit: boolean,
      syncDefaultYear = false,
      localOnly = false
    ) => {
      setLoadingWorkspace(true);
      try {
        const snap = localOnly
          ? await readLocalWorkspace(ownerUid, institution.id)
          : (await loadWorkspaceHybrid(ownerUid, institution.id, includeAudit)).snapshot;
        setWorkspace(snap);
        await refreshSyncState(ownerUid, institution.id);

        if (snap.academicYears.length > 0) {
          if (syncDefaultYear) {
            const preferred = institution.currentYear;
            const hasPreferred = snap.academicYears.some((y) => y.year === preferred);
            setSelectedYear(hasPreferred ? preferred : snap.academicYears[0].year);
          } else {
            setSelectedYear((curr) => {
              if (snap.academicYears.some((y) => y.year === curr)) return curr;
              const preferred = institution.currentYear;
              return snap.academicYears.some((y) => y.year === preferred)
                ? preferred
                : snap.academicYears[0].year;
            });
          }
        } else {
          setSelectedYear(institution.currentYear || INITIAL_BOOTSTRAP_YEAR);
        }
      } catch (err) {
        setFatalError(err instanceof Error ? err : new Error(String(err)));
      } finally {
        setLoadingWorkspace(false);
      }
    },
    [refreshSyncState]
  );

  // Trigger synchronization of pending local queue (automatic on reconnect or manual)
  const runSynchronization = useCallback(
    async (opts?: { includePermissionDenied?: boolean; silentIfEmpty?: boolean }) => {
      if (!appUser || !activeInstitution || !isBrowserOnline()) return;
      setIsSyncing(true);
      setSyncSummary((prev) => ({ ...prev, isSyncing: true }));
      try {
        const result = await synchronizePendingQueue({
          actor: appUser,
          institutions,
          includePermissionDenied: Boolean(opts?.includePermissionDenied),
        });

        await refreshWorkspace(appUser.uid, activeInstitution, canViewAudit, false);
        await refreshSyncState(appUser.uid, activeInstitution.id, true, false);

        if (result.processed > 0) {
          const parts: string[] = [];
          if (result.synced > 0) parts.push(`${result.synced} sincronizado(s)`);
          if (result.conflicts > 0) parts.push(`${result.conflicts} conflicto(s)`);
          if (result.permissionDenied > 0) {
            parts.push(`${result.permissionDenied} rechazado(s) por permisos`);
          }
          if (result.errors > 0) parts.push(`${result.errors} con error`);
          showToast(`Sincronización finalizada: ${parts.join(' · ')}.`);
        } else if (!opts?.silentIfEmpty) {
          showToast('Todos los registros ya están sincronizados con Firebase.');
        }
      } finally {
        setIsSyncing(false);
        if (appUser && activeInstitution) {
          await refreshSyncState(appUser.uid, activeInstitution.id, isBrowserOnline(), false);
        }
      }
    },
    [appUser, activeInstitution, institutions, canViewAudit, refreshWorkspace, refreshSyncState, showToast]
  );

  // Resolve RBAC session & load authorized institutions on sign-in (with offline fallback)
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    let cancelled = false;

    const bootstrapSession = async () => {
      setResolvingSession(true);
      setAccessStatus(null);
      try {
        const { resolution: res, fromOfflineCache } = await resolveSessionHybrid(firebaseUser);
        if (cancelled) return;

        if (res.status === 'unauthorized' || res.status === 'inactive') {
          setAppUser(null);
          setAccessStatus(res.status);
          setAccessEmail(res.status === 'inactive' ? res.user.email : res.email);
          setInstitutionsReady(true);
          return;
        }

        setAppUser(res.user);

        if (res.user.role === 'ADMINISTRADOR_GENERAL' && !fromOfflineCache && isBrowserOnline()) {
          const migrated = await migrateLegacyLosBulacioIfNeeded(res.user);
          if (migrated && !cancelled) {
            showToast(
              'Datos históricos de Escuela Secundaria de Los Bulacio migrados al formato multiinstitucional.'
            );
          }
        }

        if (!cancelled) {
          await refreshInstitutions(res.user);
          if (fromOfflineCache) {
            showToast('Modo sin conexión activo: trabajando con datos locales guardados en IndexedDB.');
          }
        }
      } catch (err) {
        if (!cancelled) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
      } finally {
        if (!cancelled) {
          setResolvingSession(false);
        }
      }
    };

    void bootstrapSession();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, firebaseUser?.uid]);

  // Reload scoped workspace whenever active institution changes
  useEffect(() => {
    if (!appUser || !activeInstitution) return;
    setFocusedStudentId(null);
    setPreviewEnrollmentId(null);
    setModalOpen(false);
    setActiveTour(null);
    void refreshWorkspace(appUser.uid, activeInstitution, canViewAudit, true);
  }, [appUser, activeInstitution?.id, canViewAudit, refreshWorkspace]);

  // Automatic synchronization when connectivity returns (and on online session bootstrap)
  useEffect(() => {
    if (!isOnline || !appUser || !activeInstitution) return;
    const timer = window.setTimeout(() => {
      void runSynchronization({ includePermissionDenied: false, silentIfEmpty: true });
    }, 600);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline, appUser?.uid, activeInstitution?.id]);

  // Load Virtual Assistant config, Help Center KB & per-user tutorial progress
  const refreshHelpAndProgress = useCallback(async () => {
    if (!appUser || !activeInstitution) return;
    try {
      const [cfg, items, progress] = await Promise.all([
        loadPlatformAssistantConfig(),
        loadHelpContentItems(activeInstitution.id, appUser.role === 'ADMINISTRADOR_GENERAL'),
        loadUserTutorialProgress(appUser.uid),
      ]);
      setAssistantConfig(cfg);
      setCustomHelpItems(items);
      setTutorialProgress(progress);
    } catch {
      // Non-blocking: built-in KB remains available even if optional fetch fails
    }
  }, [appUser, activeInstitution]);

  useEffect(() => {
    void refreshHelpAndProgress();
  }, [refreshHelpAndProgress]);

  // Compute RBAC-visible navigation items
  const visibleNavItems = useMemo(() => {
    if (!appUser) return [];
    const p = appUser.permissions;
    const isGeneral = appUser.role === 'ADMINISTRADOR_GENERAL';
    const isInstAdmin = appUser.role === 'ADMINISTRADOR_INSTITUCIONAL';

    return ALL_NAV_ITEMS.filter((item) => {
      switch (item.id) {
        case 'dashboard':
        case 'enrollments':
        case 'students':
        case 'comparison':
        case 'help':
          return true;
        case 'pdf':
          return isGeneral || p.canGeneratePdf;
        case 'export':
          return isGeneral || p.canExportExcel;
        case 'settings':
          return isGeneral || isInstAdmin || p.canConfigureAcademic;
        case 'institutions':
          return isGeneral || isInstAdmin || p.canManageInstitutions;
        case 'users':
          return isGeneral || p.canManageUsers;
        case 'audit':
          return isGeneral || isInstAdmin || p.canViewAudit;
        default:
          return false;
      }
    });
  }, [appUser]);

  const enabledModules = useMemo(
    () => visibleNavItems.map((n) => n.id),
    [visibleNavItems]
  );

  // Merge custom Firestore KB items + built-in KB, strictly filtered by RBAC & institution
  const authorizedHelpItems = useMemo(() => {
    if (!appUser || !activeInstitution) return [];
    const merged = [...customHelpItems, ...BUILT_IN_KNOWLEDGE_BASE];
    return merged.filter((item) =>
      canUserAccessHelpItem(item, {
        userRole: appUser.role,
        permissions: appUser.permissions,
        educationLevel: activeInstitution.educationLevel,
        institutionId: activeInstitution.id,
        enabledModules,
      })
    );
  }, [appUser, activeInstitution, customHelpItems, enabledModules]);

  const handleOpenContextualHelp = useCallback(() => {
    setAssistantOpen(true);
    setPendingAssistantPrompt({
      id: Date.now(),
      prompt: '',
      isContextualGuide: true,
    });
  }, []);

  const handleAskAssistantPrompt = useCallback((prompt?: string) => {
    setAssistantOpen(true);
    if (prompt && prompt.trim()) {
      setPendingAssistantPrompt({
        id: Date.now(),
        prompt: prompt.trim(),
        isContextualGuide: false,
      });
    }
  }, []);

  const handleStartSectionTour = useCallback(
    (targetSection: AppSection) => {
      if (!enabledModules.includes(targetSection)) {
        showToast('No contás con permisos para acceder a esa sección.');
        return;
      }
      setAssistantOpen(false);
      setSection(targetSection);
      const tourDef = INTERACTIVE_TOURS[targetSection] || INTERACTIVE_TOURS.dashboard;
      window.setTimeout(() => {
        setActiveTour(tourDef);
      }, 180);
    },
    [enabledModules, showToast]
  );

  const handleToggleTutorialComplete = useCallback(
    async (item: HelpContentItem, nextCompleted: boolean) => {
      if (!appUser || !activeInstitution) return;
      const total = Math.max(1, item.steps.length);
      await saveTutorialProgress({
        uid: appUser.uid,
        institutionId: activeInstitution.id,
        tutorialId: item.id,
        status: nextCompleted ? 'completed' : 'pending',
        completedSteps: nextCompleted ? total : 0,
        totalSteps: total,
      });
      const updated = await loadUserTutorialProgress(appUser.uid);
      setTutorialProgress(updated);
      showToast(
        nextCompleted
          ? `Tutorial «${item.title}» marcado como completado.`
          : `Tutorial «${item.title}» marcado como pendiente.`
      );
    },
    [appUser, activeInstitution, showToast]
  );

  const handleCompleteTour = useCallback(
    async (tour: InteractiveTourDefinition) => {
      setActiveTour(null);
      if (!appUser || !activeInstitution) return;
      try {
        await saveTutorialProgress({
          uid: appUser.uid,
          institutionId: activeInstitution.id,
          tutorialId: tour.tutorialId,
          status: 'completed',
          completedSteps: tour.steps.length,
          totalSteps: tour.steps.length,
        });
        const updated = await loadUserTutorialProgress(appUser.uid);
        setTutorialProgress(updated);
        showToast(`¡Recorrido completado! «${tour.title}» quedó registrado en tu progreso.`);
      } catch {
        showToast(`Recorrido «${tour.title}» finalizado.`);
      }
    },
    [appUser, activeInstitution, showToast]
  );

  // Ensure current section stays accessible when switching user/permissions
  useEffect(() => {
    if (visibleNavItems.length === 0) return;
    if (!visibleNavItems.some((n) => n.id === section)) {
      setSection('dashboard');
    }
  }, [visibleNavItems, section]);

  const sortedYears = useMemo(
    () => [...workspace.academicYears].sort((a, b) => a.year - b.year),
    [workspace.academicYears]
  );

  // Live resolved enrollment & student for PDF preview
  const previewEnrollment = useMemo(
    () => workspace.enrollments.find((e) => e.id === previewEnrollmentId) || null,
    [workspace.enrollments, previewEnrollmentId]
  );

  const previewStudent = useMemo(
    () =>
      previewEnrollment
        ? workspace.students.find((s) => s.id === previewEnrollment.studentId) || null
        : null,
    [workspace.students, previewEnrollment]
  );

  const previewStudentAllEnrollments = useMemo(
    () =>
      previewEnrollment
        ? workspace.enrollments.filter((e) => e.studentId === previewEnrollment.studentId)
        : [],
    [workspace.enrollments, previewEnrollment]
  );

  const handleSelectInstitution = useCallback((instId: string) => {
    setActiveInstitutionId(instId);
    try {
      window.localStorage.setItem(ACTIVE_INST_STORAGE_KEY, instId);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleLogDocumentActivity = useCallback(
    async (params: {
      actionType: 'GENERACION_PDF' | 'EXPORTACION_EXCEL';
      entityLabel: string;
      summary: string;
      entityId?: string;
    }) => {
      if (!appUser || !activeInstitution) return;
      try {
        await logDocumentActivity({
          institutionId: activeInstitution.id,
          actionType: params.actionType,
          entityLabel: params.entityLabel,
          summary: params.summary,
          entityId: params.entityId,
          actor: appUser,
        });
        if (canViewAudit) {
          const snap = await loadInstitutionWorkspace(activeInstitution.id, true);
          setWorkspace((prev) => ({ ...prev, auditLogs: snap.auditLogs }));
        }
      } catch {
        // Non-blocking audit logging failure should not break downloads
      }
    },
    [appUser, activeInstitution, canViewAudit]
  );

  const handlePreviewFichaPdf = (enr: Enrollment) => {
    setPreviewEnrollmentId(enr.id);
  };

  const handleOpenNewEnrollment = () => {
    if (!appUser?.permissions.canCreateEnrollments && appUser?.role !== 'ADMINISTRADOR_GENERAL') {
      showToast('Su perfil no posee permisos para registrar nuevas inscripciones.');
      return;
    }
    setEditingEnrollment(null);
    setPreselectedStudent(null);
    setModalOpen(true);
  };

  const handleOpenEditEnrollment = (enr: Enrollment) => {
    if (!appUser?.permissions.canEditEnrollments && appUser?.role !== 'ADMINISTRADOR_GENERAL') {
      showToast('Su perfil solo permite consulta; no puede modificar inscripciones.');
      return;
    }
    setEditingEnrollment(enr);
    setPreselectedStudent(null);
    setModalOpen(true);
  };

  const handleOpenReenrollStudent = (stu: Student) => {
    if (!appUser?.permissions.canCreateEnrollments && appUser?.role !== 'ADMINISTRADOR_GENERAL') {
      showToast('Su perfil no posee permisos para registrar reinscripciones.');
      return;
    }
    setEditingEnrollment(null);
    setPreselectedStudent(stu);
    setModalOpen(true);
  };

  const handleViewStudentHistory = (studentId: string) => {
    setFocusedStudentId(studentId);
    setSection('students');
  };

  const handleRefreshCurrentWorkspace = async (syncDefaultYear = false, localOnly = false) => {
    if (!appUser || !activeInstitution) return;
    await refreshWorkspace(appUser.uid, activeInstitution, canViewAudit, syncDefaultYear, localOnly);
  };

  // Safe Logout flow: never discard unsynced records silently!
  const handleRequestSignOut = useCallback(async () => {
    if (!appUser) {
      await signOutUser();
      return;
    }
    const pendingCount = await getUnsyncedQueueCountForUser(appUser.uid);
    if (pendingCount > 0) {
      setUnsyncedLogoutCount(pendingCount);
      setSafeLogoutOpen(true);
      return;
    }
    await clearUserLocalDataOnLogout(appUser.uid, { keepPendingLocked: false });
    await signOutUser();
  }, [appUser]);

  const themeToggleButton = (
    <button
      type="button"
      onClick={() => setDarkMode((prev) => !prev)}
      aria-label={darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      title={darkMode ? 'Modo claro' : 'Modo oscuro'}
      className="inline-flex items-center justify-center p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors shrink-0"
    >
      {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
    </button>
  );

  // 1. Auth & session loading state
  if (!authReady || resolvingSession) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="text-sm text-slate-500 dark:text-slate-400">
          Verificando credenciales y permisos institucionales...
        </div>
      </div>
    );
  }

  // 2. Unauthenticated or unauthorized/inactive account
  if (!firebaseUser) {
    return <AuthGate />;
  }

  if (accessStatus === 'unauthorized' || accessStatus === 'inactive' || !appUser) {
    return (
      <AuthGate
        accessStatus={accessStatus || 'unauthorized'}
        accessEmail={accessEmail || firebaseUser.email || ''}
        onSignOut={() => void signOutUser()}
      />
    );
  }

  // 3. Loading institutions list
  if (!institutionsReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="text-sm text-slate-500 dark:text-slate-400">
          Cargando establecimientos autorizados...
        </div>
      </div>
    );
  }

  // 4. First-run setup (no institutions exist yet)
  if (!activeInstitution) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 flex flex-col">
        <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <BookOpen className="w-5 h-5 text-[#0F3D6E] dark:text-sky-400 shrink-0" />
            <span className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              Plataforma de Gestión Escolar — Tucumán
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {themeToggleButton}
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Cerrar sesión
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
          {appUser.role === 'ADMINISTRADOR_GENERAL' ? (
            <div className="w-full max-w-4xl">
              <SetupWizard
                actor={appUser}
                isFirstRun
                onCompleted={async (created) => {
                  await refreshInstitutions(appUser, created.id);
                  showToast(
                    `Institución "${created.officialName}" configurada con éxito (ciclo ${created.currentYear}).`
                  );
                }}
              />
            </div>
          ) : (
            <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 text-center space-y-3">
              <Building2 className="w-8 h-8 text-[#0F3D6E] dark:text-sky-400 mx-auto" />
              <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Sin establecimiento asignado
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Tu usuario ({appUser.email}) todavía no tiene una institución educativa activa
                asignada. Solicitá al Administrador General la asignación de tu establecimiento.
              </p>
            </div>
          )}
        </main>
      </div>
    );
  }

  const canCreateEnrollments =
    appUser.role === 'ADMINISTRADOR_GENERAL' || appUser.permissions.canCreateEnrollments;
  const canManageInstitutions =
    appUser.role === 'ADMINISTRADOR_GENERAL' ||
    appUser.role === 'ADMINISTRADOR_INSTITUCIONAL' ||
    appUser.permissions.canManageInstitutions;
  const canExportExcel =
    appUser.role === 'ADMINISTRADOR_GENERAL' || appUser.permissions.canExportExcel;

  const operationNavItems = visibleNavItems.filter((i) => i.group === 'operacion');
  const adminNavItems = visibleNavItems.filter((i) => i.group === 'administracion');

  const renderNavButtons = (closeDrawer?: () => void) => (
    <>
      <div className="space-y-0.5">
        <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
          Gestión académica
        </div>
        {operationNavItems.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                closeDrawer?.();
              }}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#EEF4FA] dark:bg-sky-950/60 text-[#0F3D6E] dark:text-sky-300'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/70'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {adminNavItems.length > 0 && (
        <div className="pt-4 mt-4 border-t border-slate-200 dark:border-slate-800 space-y-0.5">
          <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Administración
          </div>
          {adminNavItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  closeDrawer?.();
                }}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#EEF4FA] dark:bg-sky-950/60 text-[#0F3D6E] dark:text-sky-300'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 print:hidden">
        <div className="px-4 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            {activeInstitution.logoDataUrl ? (
              <img
                src={activeInstitution.logoDataUrl}
                alt={`Escudo de ${activeInstitution.officialName}`}
                className="w-9 h-9 rounded object-contain bg-white border border-slate-200 dark:border-slate-700 p-0.5 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded bg-[#EEF4FA] dark:bg-sky-950/60 border border-[#0F3D6E]/15 dark:border-sky-800/60 flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4 text-[#0F3D6E] dark:text-sky-400" />
              </div>
            )}
            <div className="min-w-0">
              <div
                className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 leading-tight truncate"
                title={activeInstitution.officialName}
              >
                {activeInstitution.shortName || activeInstitution.officialName}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {activeInstitution.educationLevel}
              </div>
            </div>
          </div>
          {activeInstitution.cue && (
            <div className="mt-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
              CUE {activeInstitution.cue}
              {activeInstitution.locality ? ` · ${activeInstitution.locality}` : ''}
            </div>
          )}
        </div>

        <nav data-tour="sidebar-nav" className="flex-1 p-3 overflow-y-auto">
          {renderNavButtons()}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
              {appUser.fullName}
            </div>
            <div className="text-[11px] font-medium text-[#0F3D6E] dark:text-sky-400 truncate">
              {formatRoleLabel(appUser.role)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {appUser.email}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleRequestSignOut()}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex print:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-slate-900 h-full flex flex-col border-r border-slate-200 dark:border-slate-800">
            <div className="px-4 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {activeInstitution.logoDataUrl ? (
                  <img
                    src={activeInstitution.logoDataUrl}
                    alt={`Escudo de ${activeInstitution.officialName}`}
                    className="w-7 h-7 rounded object-contain bg-white border border-slate-200 p-0.5 shrink-0"
                  />
                ) : (
                  <BookOpen className="w-4 h-4 text-[#0F3D6E] dark:text-sky-400 shrink-0" />
                )}
                <span className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {activeInstitution.shortName || activeInstitution.officialName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-slate-500 dark:text-slate-400"
                aria-label="Cerrar menú"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 overflow-y-auto">
              {renderNavButtons(() => setMobileMenuOpen(false))}
            </nav>
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {appUser.fullName}
                </div>
                <div className="text-[11px] text-[#0F3D6E] dark:text-sky-400 truncate">
                  {formatRoleLabel(appUser.role)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void handleRequestSignOut();
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-md"
              >
                <LogOut className="w-3.5 h-3.5" />
                Cerrar sesión
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col print:hidden">
        {/* Top Bar */}
        <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-4 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md shrink-0"
              aria-label="Abrir menú"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Multi-institution selector for General Admin */}
            {appUser.role === 'ADMINISTRADOR_GENERAL' && institutions.length > 1 && (
              <div data-tour="institution-selector" className="flex items-center gap-1.5 min-w-0">
                <Building2 className="w-4 h-4 text-[#0F3D6E] dark:text-sky-400 shrink-0 hidden sm:block" />
                <select
                  value={activeInstitution.id}
                  onChange={(e) => handleSelectInstitution(e.target.value)}
                  aria-label="Seleccionar institución educativa"
                  className="max-w-[170px] sm:max-w-[260px] px-2.5 py-1 text-xs font-semibold text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-[#0F3D6E] dark:focus:border-sky-400 truncate"
                >
                  {institutions.map((inst) => (
                    <option key={inst.id} value={inst.id}>
                      {inst.officialName} ({inst.educationLevel})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Academic Year Selector */}
            <div data-tour="year-selector" className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 shrink-0">
              <Calendar className="w-4 h-4 text-[#0F3D6E] dark:text-sky-400 shrink-0" />
              <span className="hidden md:inline whitespace-nowrap">Ciclo lectivo:</span>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                aria-label="Seleccionar año calendario"
                className="px-2.5 py-1 text-xs font-mono tabular-nums font-semibold text-[#0F3D6E] dark:text-sky-300 bg-[#EEF4FA] dark:bg-sky-950/60 border border-[#0F3D6E]/20 dark:border-sky-800 rounded-md focus:outline-none focus:border-[#0F3D6E] dark:focus:border-sky-400"
              >
                {sortedYears.length > 0 ? (
                  sortedYears.map((ay) => (
                    <option key={ay.id} value={ay.year}>
                      {ay.year}
                    </option>
                  ))
                ) : (
                  <option value={selectedYear}>{selectedYear}</option>
                )}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Persistent Connectivity & Sync Status Indicator */}
            {(() => {
              const hasAlerts =
                syncSummary.permissionDeniedCount +
                  syncSummary.errorCount +
                  syncSummary.conflictCount >
                0;
              const hasPending = syncSummary.pendingCount > 0;
              const btnTone = !isOnline
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800'
                : hasAlerts
                  ? 'bg-red-50 dark:bg-red-950/60 text-red-800 dark:text-red-300 border-red-300 dark:border-red-800'
                  : hasPending || isSyncing
                    ? 'bg-sky-50 dark:bg-sky-950/60 text-[#0F3D6E] dark:text-sky-300 border-sky-300 dark:border-sky-800'
                    : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
              const totalUnsynced =
                syncSummary.pendingCount +
                syncSummary.permissionDeniedCount +
                syncSummary.errorCount +
                syncSummary.conflictCount;

              return (
                <button
                  type="button"
                  onClick={() => setSyncPanelOpen(true)}
                  title="Ver estado de conexión, base local y cola de sincronización"
                  aria-label="Estado de conexión y sincronización"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold border rounded-md transition-colors whitespace-nowrap shrink-0 ${btnTone}`}
                >
                  {isSyncing ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : !isOnline ? (
                    <WifiOff className="w-3.5 h-3.5 shrink-0" />
                  ) : hasAlerts ? (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Wifi className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="hidden sm:inline">
                    {isSyncing
                      ? 'Sincronizando'
                      : !isOnline
                        ? 'Sin conexión'
                        : hasAlerts
                          ? 'Revisar sync'
                          : 'Conectado'}
                  </span>
                  {totalUnsynced > 0 && (
                    <span className="px-1.5 py-0.2 rounded bg-white/80 dark:bg-slate-900/80 font-mono tabular-nums text-[10px]">
                      {totalUnsynced}
                    </span>
                  )}
                </button>
              );
            })()}

            <button
              type="button"
              onClick={() => handleStartSectionTour(section)}
              title="Aprender a usar esta sección (recorrido interactivo)"
              aria-label="Aprender a usar esta sección"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#0F3D6E] dark:text-sky-300 bg-[#EEF4FA] dark:bg-sky-950/50 hover:bg-[#DFECF8] dark:hover:bg-sky-950 border border-[#0F3D6E]/15 dark:border-sky-800 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Compass className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Aprender a usar esta sección</span>
            </button>

            {assistantConfig.enableContextualHelp && (
              <button
                type="button"
                data-tour="contextual-help-btn"
                onClick={handleOpenContextualHelp}
                title="Ayuda contextual de esta pantalla"
                aria-label="Ayuda contextual de esta pantalla"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <HelpCircle className="w-3.5 h-3.5 text-[#0F3D6E] dark:text-sky-400" />
                <span className="hidden md:inline">Ayuda</span>
              </button>
            )}

            {themeToggleButton}

            {canCreateEnrollments && (
              <button
                type="button"
                data-tour="new-enrollment-btn"
                onClick={handleOpenNewEnrollment}
                className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 text-xs font-semibold text-white bg-[#0F3D6E] dark:bg-sky-600 rounded-md hover:bg-[#0B2F56] dark:hover:bg-sky-500 transition-colors whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Nueva inscripción</span>
                <span className="sm:hidden">Inscribir</span>
              </button>
            )}
          </div>
        </header>

        {/* Explicit Offline Working Banner */}
        {!isOnline && (
          <div className="bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200 text-xs px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-medium">
              <CloudOff className="w-4 h-4 shrink-0" />
              <span>
                Modo sin conexión activo — Los registros nuevos y modificaciones se guardan
                localmente (IndexedDB) y se sincronizarán automáticamente con Firebase al recuperar
                Internet.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSyncPanelOpen(true)}
              className="text-xs font-semibold underline hover:opacity-80 whitespace-nowrap"
            >
              Ver estado ({syncSummary.pendingCount} pendientes)
            </button>
          </div>
        )}

        {/* Explicit Permission-Denied or Conflict Alert Banner (Never Hide Firebase Rejections) */}
        {isOnline &&
          (syncSummary.permissionDeniedCount > 0 || syncSummary.conflictCount > 0) && (
            <div className="bg-red-50 dark:bg-red-950/60 border-b border-red-200 dark:border-red-900 text-red-900 dark:text-red-200 text-xs px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-medium">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Atención:{' '}
                  {syncSummary.permissionDeniedCount > 0 &&
                    `${syncSummary.permissionDeniedCount} operación(es) rechazada(s) por permisos de Firebase`}
                  {syncSummary.permissionDeniedCount > 0 && syncSummary.conflictCount > 0 && ' · '}
                  {syncSummary.conflictCount > 0 &&
                    `${syncSummary.conflictCount} conflicto(s) de sincronización pendiente(s)`}
                  . Tus registros locales fueron preservados sin pérdida.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSyncPanelOpen(true)}
                className="text-xs font-semibold underline hover:opacity-80 whitespace-nowrap"
              >
                Abrir panel de sincronización
              </button>
            </div>
          )}

        {/* Feedback Toast */}
        {toast && (
          <div className="bg-[#0F3D6E] dark:bg-sky-800 text-white text-xs px-4 sm:px-6 py-2.5 flex items-center justify-between">
            <span>{toast}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-white/80 hover:text-white ml-4 shrink-0"
              aria-label="Cerrar aviso"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Viewport Content */}
        <main
          data-tour="main-workspace"
          className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8"
        >
          {loadingWorkspace && workspace.academicYears.length === 0 ? (
            <div className="space-y-4">
              <div className="h-8 w-64 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-28 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 animate-pulse"
                  />
                ))}
              </div>
            </div>
          ) : (
            <>
              {section === 'dashboard' && (
                <DashboardView
                  institution={activeInstitution}
                  permissions={appUser.permissions}
                  selectedYear={selectedYear}
                  academicYears={sortedYears}
                  offerings={workspace.offerings}
                  students={workspace.students}
                  enrollments={workspace.enrollments}
                  onSelectYear={setSelectedYear}
                  onNavigate={setSection}
                  onOpenNewEnrollment={handleOpenNewEnrollment}
                  loadingDemo={loadingDemo}
                  onLoadSampleDemo={async () => {
                    setLoadingDemo(true);
                    try {
                      await loadSampleMultiYearDemo({
                        institution: activeInstitution,
                        actor: appUser,
                        baseYear: selectedYear,
                        existingYears: workspace.academicYears,
                        existingOfferings: workspace.offerings,
                      });
                      await refreshInstitutions(appUser, activeInstitution.id);
                      await handleRefreshCurrentWorkspace(false);
                      showToast(
                        `Se cargaron datos de ejemplo multianuales para ${activeInstitution.shortName} (${selectedYear} y ${selectedYear + 1}).`
                      );
                    } finally {
                      setLoadingDemo(false);
                    }
                  }}
                />
              )}

              {section === 'enrollments' && (
                <EnrollmentsView
                  selectedYear={selectedYear}
                  offerings={workspace.offerings}
                  enrollments={workspace.enrollments}
                  students={workspace.students}
                  institution={activeInstitution}
                  auditLogs={workspace.auditLogs}
                  permissions={appUser.permissions}
                  onNewEnrollment={handleOpenNewEnrollment}
                  onEditEnrollment={handleOpenEditEnrollment}
                  onViewStudentHistory={handleViewStudentHistory}
                  onPreviewFichaPdf={handlePreviewFichaPdf}
                  onLogDocumentActivity={handleLogDocumentActivity}
                  onOpenSyncPanel={() => setSyncPanelOpen(true)}
                  onDeleteEnrollment={async (enr) => {
                    const outcome = await deleteEnrollmentHybrid({
                      institution: activeInstitution,
                      actor: appUser,
                      enrollment: enr,
                    });
                    await handleRefreshCurrentWorkspace(false, outcome.syncStatus !== 'synced');
                    if (outcome.syncStatus === 'synced') {
                      showToast('Inscripción eliminada y sincronizada en la nube.');
                    } else if (outcome.syncStatus === 'permission_denied') {
                      showToast(
                        `Eliminación rechazada por Firebase: ${outcome.errorMessage || 'permisos insuficientes'}.`
                      );
                    } else {
                      showToast(
                        'Eliminación registrada localmente (pendiente de sincronización al reconectar).'
                      );
                    }
                  }}
                />
              )}

              {section === 'students' && (
                <StudentsView
                  students={workspace.students}
                  enrollments={workspace.enrollments}
                  institution={activeInstitution}
                  auditLogs={workspace.auditLogs}
                  permissions={appUser.permissions}
                  focusedStudentId={focusedStudentId}
                  onFocusStudent={setFocusedStudentId}
                  onReenrollStudent={handleOpenReenrollStudent}
                  onOpenNewEnrollment={handleOpenNewEnrollment}
                  onPreviewFichaPdf={handlePreviewFichaPdf}
                  onOpenBulkPdf={() => setSection('pdf')}
                  onLogDocumentActivity={handleLogDocumentActivity}
                  onOpenSyncPanel={() => setSyncPanelOpen(true)}
                  onUpdateStudentProfile={async (studentId, input) => {
                    const targetStu = workspace.students.find((s) => s.id === studentId);
                    if (!targetStu) return;
                    const outcome = await updateStudentProfileHybrid({
                      institution: activeInstitution,
                      actor: appUser,
                      student: targetStu,
                      input,
                    });
                    await handleRefreshCurrentWorkspace(false, outcome.syncStatus !== 'synced');
                    if (outcome.syncStatus === 'synced') {
                      showToast('Legajo del alumno actualizado y sincronizado en la nube.');
                    } else if (outcome.syncStatus === 'conflict') {
                      showToast(
                        'Conflicto detectado en el legajo: revisá las diferencias en el panel de sincronización.'
                      );
                      setSyncPanelOpen(true);
                    } else if (outcome.syncStatus === 'permission_denied') {
                      showToast(
                        `Guardado local, pero rechazado por permisos de Firebase: ${outcome.errorMessage || 'permisos insuficientes'}.`
                      );
                      setSyncPanelOpen(true);
                    } else {
                      showToast(
                        'Cambios del legajo guardados localmente (pendiente de sincronización con Firebase).'
                      );
                    }
                  }}
                />
              )}

              {section === 'pdf' && (
                <BulkPdfView
                  selectedYear={selectedYear}
                  academicYears={sortedYears}
                  offerings={workspace.offerings}
                  students={workspace.students}
                  enrollments={workspace.enrollments}
                  institution={activeInstitution}
                  onPreviewSinglePdf={handlePreviewFichaPdf}
                  onLogDocumentActivity={handleLogDocumentActivity}
                />
              )}

              {section === 'comparison' && (
                <ComparisonView
                  academicYears={sortedYears}
                  offerings={workspace.offerings}
                  enrollments={workspace.enrollments}
                  students={workspace.students}
                  institution={activeInstitution}
                  auditLogs={workspace.auditLogs}
                  canExportExcel={canExportExcel}
                  onLogDocumentActivity={handleLogDocumentActivity}
                />
              )}

              {section === 'export' && (
                <ExcelExportView
                  selectedYear={selectedYear}
                  academicYears={sortedYears}
                  offerings={workspace.offerings}
                  students={workspace.students}
                  enrollments={workspace.enrollments}
                  institution={activeInstitution}
                  auditLogs={workspace.auditLogs}
                  onLogDocumentActivity={handleLogDocumentActivity}
                />
              )}

              {section === 'settings' && (
                <SettingsView
                  institution={activeInstitution}
                  selectedYear={selectedYear}
                  academicYears={sortedYears}
                  offerings={workspace.offerings}
                  enrollments={workspace.enrollments}
                  canManageInstitutions={canManageInstitutions}
                  onOpenInstitutionsConfig={() => setSection('institutions')}
                  onCreateYear={async ({
                    year,
                    status,
                    notes,
                    sourceYearToCopy,
                    useLevelTemplate,
                    templateOrientation,
                  }) => {
                    const sourceOffs =
                      sourceYearToCopy !== null
                        ? workspace.offerings.filter((o) => o.year === sourceYearToCopy)
                        : undefined;
                    await createAcademicYear({
                      institution: activeInstitution,
                      actor: appUser,
                      year,
                      status,
                      notes,
                      copyFromOfferings: sourceOffs,
                      useLevelTemplate,
                      templateOrientation,
                    });
                    await handleRefreshCurrentWorkspace(false);
                    setSelectedYear(year);
                    showToast(`Ciclo lectivo ${year} agregado correctamente.`);
                  }}
                  onUpdateYear={async (id, updates) => {
                    await updateAcademicYear(id, activeInstitution.id, updates, appUser);
                    await handleRefreshCurrentWorkspace(false);
                    showToast('Estado del ciclo lectivo actualizado.');
                  }}
                  onSetDefaultYear={async (year) => {
                    await updateInstitution(
                      activeInstitution.id,
                      {
                        officialName: activeInstitution.officialName,
                        shortName: activeInstitution.shortName,
                        educationLevel: activeInstitution.educationLevel,
                        modality: activeInstitution.modality,
                        province: activeInstitution.province,
                        department: activeInstitution.department,
                        locality: activeInstitution.locality,
                        address: activeInstitution.address,
                        cue: activeInstitution.cue,
                        phone: activeInstitution.phone,
                        email: activeInstitution.email,
                        directorName: activeInstitution.directorName,
                        viceDirectorName: activeInstitution.viceDirectorName,
                        logoDataUrl: activeInstitution.logoDataUrl,
                        currentYear: year,
                        extraNotes: activeInstitution.extraNotes,
                        active: activeInstitution.active,
                        templateConfig: activeInstitution.templateConfig,
                        shiftsConfig: activeInstitution.shiftsConfig,
                      },
                      appUser
                    );
                    await refreshInstitutions(appUser, activeInstitution.id);
                    showToast(`El año ${year} quedó configurado como ciclo lectivo activo.`);
                  }}
                  onCreateOffering={async (params: {
                    academicYear: AcademicYear;
                    courseOrder: number;
                    courseName: string;
                    division: string;
                    cycle: string;
                    orientation: string;
                    shift: SchoolShift;
                    capacity: number;
                  }) => {
                    await createCourseOffering({
                      institutionId: activeInstitution.id,
                      actor: appUser,
                      academicYearDocId: params.academicYear.id,
                      year: params.academicYear.year,
                      courseOrder: params.courseOrder,
                      courseName: params.courseName,
                      division: params.division,
                      cycle: params.cycle,
                      orientation: params.orientation,
                      shift: params.shift,
                      capacity: params.capacity,
                    });
                    await handleRefreshCurrentWorkspace(false);
                  }}
                  onUpdateOffering={async (offeringId, updates) => {
                    await updateCourseOffering(offeringId, activeInstitution.id, updates, appUser);
                    await handleRefreshCurrentWorkspace(false);
                  }}
                  onDeleteOffering={async (offering) => {
                    await deleteCourseOffering(
                      offering.id,
                      activeInstitution.id,
                      `${offering.courseName} "${offering.division}" (${offering.year})`,
                      appUser
                    );
                    await handleRefreshCurrentWorkspace(false);
                    showToast('División eliminada de la oferta del año.');
                  }}
                  onCopyOfferingsBetweenYears={async (sourceYear, targetYear) => {
                    const sourceOffs = workspace.offerings.filter((o) => o.year === sourceYear);
                    const targetOffs = workspace.offerings.filter(
                      (o) => o.year === targetYear.year
                    );
                    const added = await copyOfferingsToYear({
                      institutionId: activeInstitution.id,
                      actor: appUser,
                      targetYear,
                      sourceOfferings: sourceOffs,
                      existingTargetOfferings: targetOffs,
                    });
                    await handleRefreshCurrentWorkspace(false);
                    return added;
                  }}
                />
              )}

              {section === 'institutions' && (
                <InstitutionsView
                  institutions={institutions}
                  activeInstitution={activeInstitution}
                  actor={appUser}
                  onSelectInstitution={(instId) => {
                    handleSelectInstitution(instId);
                    showToast('Institución activa actualizada.');
                  }}
                  onOpenNewInstitutionWizard={() => setShowNewInstWizard(true)}
                  onRefresh={async () => {
                    await refreshInstitutions(appUser, activeInstitution.id);
                    await handleRefreshCurrentWorkspace(false);
                  }}
                />
              )}

              {section === 'users' && (
                <UsersView
                  actor={appUser}
                  institutions={institutions}
                  activeInstitution={activeInstitution}
                />
              )}

              {section === 'audit' && (
                <AuditLogView
                  auditLogs={workspace.auditLogs}
                  institution={activeInstitution}
                  onAuditExported={(fileName, count) => {
                    void handleLogDocumentActivity({
                      actionType: 'EXPORTACION_EXCEL',
                      entityLabel: fileName,
                      summary: `Exportación del historial de auditoría (${count} eventos).`,
                    });
                    showToast(`Auditoría exportada (${count} eventos).`);
                  }}
                />
              )}

              {section === 'help' && (
                <HelpCenterView
                  actor={appUser}
                  institution={activeInstitution}
                  assistantConfig={assistantConfig}
                  enabledModules={enabledModules}
                  authorizedItems={authorizedHelpItems}
                  customItemsRaw={customHelpItems}
                  progressRecords={tutorialProgress}
                  focusedItemId={focusedHelpItemId}
                  onClearFocusedItem={() => setFocusedHelpItemId(null)}
                  onToggleTutorialComplete={handleToggleTutorialComplete}
                  onStartTourForModule={handleStartSectionTour}
                  onAskAssistant={handleAskAssistantPrompt}
                  onConfigUpdated={setAssistantConfig}
                  onRefreshKnowledgeBase={refreshHelpAndProgress}
                  onToast={showToast}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Unified Enrollment / Re-enrollment / Edit / Institutional Transfer Modal */}
      <EnrollmentModal
        open={modalOpen}
        institution={activeInstitution}
        institutions={institutions}
        actor={appUser}
        defaultYear={selectedYear}
        academicYears={sortedYears}
        offerings={workspace.offerings}
        students={workspace.students}
        enrollments={workspace.enrollments}
        editingEnrollment={editingEnrollment}
        preselectedStudent={preselectedStudent}
        onPreviewPdf={(enr) => {
          setModalOpen(false);
          handlePreviewFichaPdf(enr);
        }}
        onClose={() => {
          setModalOpen(false);
          setEditingEnrollment(null);
          setPreselectedStudent(null);
        }}
        onCreateNew={async ({
          academicYear,
          offering,
          studentInput,
          enrollmentInput,
        }: {
          academicYear: AcademicYear;
          offering: CourseOffering;
          studentInput: StudentFormInput;
          enrollmentInput: EnrollmentFormInput;
        }) => {
          const outcome = await createStudentAndEnrollmentHybrid({
            institution: activeInstitution,
            actor: appUser,
            academicYear,
            offering,
            studentInput,
            enrollmentInput,
          });
          setSelectedYear(academicYear.year);
          if (outcome.syncStatus === 'synced') {
            await refreshInstitutions(appUser, activeInstitution.id);
            await handleRefreshCurrentWorkspace(false, false);
            showToast(
              `Alumno registrado y sincronizado en la nube · Legajo ${outcome.data.permanentCode} · N.º ${outcome.data.enrollmentNumber} (${academicYear.year}).`
            );
          } else {
            await handleRefreshCurrentWorkspace(false, true);
            if (outcome.syncStatus === 'permission_denied') {
              showToast(
                `Guardado localmente (${outcome.data.permanentCode}), pero rechazado por Firebase: ${outcome.errorMessage || 'permisos insuficientes'}.`
              );
              setSyncPanelOpen(true);
            } else if (outcome.syncStatus === 'error') {
              showToast(
                `Guardado localmente (${outcome.data.permanentCode}) con error al sincronizar: ${outcome.errorMessage || 'error inesperado'}.`
              );
              setSyncPanelOpen(true);
            } else {
              showToast(
                `Guardado localmente sin conexión · Legajo ${outcome.data.permanentCode} · Pendiente de sincronización con Firebase.`
              );
            }
          }
        }}
        onReenrollExisting={async ({
          student,
          updatedStudentInput,
          academicYear,
          offering,
          enrollmentInput,
        }) => {
          const outcome = await reenrollStudentHybrid({
            institution: activeInstitution,
            actor: appUser,
            student,
            updatedStudentInput,
            academicYear,
            offering,
            enrollmentInput,
          });
          setSelectedYear(academicYear.year);
          if (outcome.syncStatus === 'synced') {
            await refreshInstitutions(appUser, activeInstitution.id);
            await handleRefreshCurrentWorkspace(false, false);
            showToast(
              `Reinscripción sincronizada (${outcome.data.enrollmentNumber}) para ${student.lastName}, ${student.firstName} en ${academicYear.year}.`
            );
          } else {
            await handleRefreshCurrentWorkspace(false, true);
            if (outcome.syncStatus === 'permission_denied') {
              showToast(
                `Reinscripción guardada localmente, pero rechazada por permisos de Firebase: ${outcome.errorMessage || 'permisos insuficientes'}.`
              );
              setSyncPanelOpen(true);
            } else {
              showToast(
                `Reinscripción guardada localmente (${outcome.data.enrollmentNumber}) · Pendiente de sincronización.`
              );
            }
          }
        }}
        onUpdateExisting={async ({ existing, offering, studentInput, enrollmentInput }) => {
          const existingStu = workspace.students.find((s) => s.id === existing.studentId) || null;
          const outcome = await updateEnrollmentAndStudentHybrid({
            institution: activeInstitution,
            actor: appUser,
            existing,
            existingStudent: existingStu,
            offering,
            studentInput,
            enrollmentInput,
          });
          await handleRefreshCurrentWorkspace(false, outcome.syncStatus !== 'synced');
          if (outcome.syncStatus === 'synced') {
            showToast('Datos del alumno e inscripción actualizados y sincronizados en Firebase.');
          } else if (outcome.syncStatus === 'conflict') {
            showToast(
              'Conflicto detectado con la versión de la nube. Abrí el panel de sincronización para resolverlo.'
            );
            setSyncPanelOpen(true);
          } else if (outcome.syncStatus === 'permission_denied') {
            showToast(
              `Cambio guardado localmente, pero rechazado por permisos de Firebase: ${outcome.errorMessage || 'permisos insuficientes'}.`
            );
            setSyncPanelOpen(true);
          } else {
            showToast(
              'Modificación guardada localmente (pendiente de sincronización al recuperar conexión).'
            );
          }
        }}
        onTransferInstitution={
          appUser.role === 'ADMINISTRADOR_GENERAL' && institutions.length > 1
            ? async ({ enrollment, targetInstitution, targetYear, targetOffering }) => {
                if (!isOnline) {
                  throw new Error(
                    'El pase entre instituciones requiere conexión a Internet para mantener integridad entre establecimientos.'
                  );
                }
                await transferEnrollmentToInstitution({
                  enrollment,
                  sourceInstitution: activeInstitution,
                  targetInstitution,
                  targetYear,
                  targetOffering,
                  actor: appUser,
                });
                await handleRefreshCurrentWorkspace(false);
                showToast(
                  `Pase institucional completado hacia ${targetInstitution.officialName} (${targetOffering.courseName} "${targetOffering.division}").`
                );
              }
            : undefined
        }
      />

      {/* Global Live 2-Page A4 Institutional PDF Preview Modal */}
      <FichaPdfPreviewModal
        open={Boolean(previewEnrollment)}
        enrollment={previewEnrollment}
        student={previewStudent}
        allStudentEnrollments={previewStudentAllEnrollments}
        institution={activeInstitution}
        onClose={() => setPreviewEnrollmentId(null)}
        onSelectEnrollment={(enr) => setPreviewEnrollmentId(enr.id)}
        onPdfGenerated={(fileName, enr) => {
          void handleLogDocumentActivity({
            actionType: 'GENERACION_PDF',
            entityId: enr.id,
            entityLabel: fileName,
            summary: `Generación de ficha PDF individual (${enr.year}) para ${enr.studentLastName}, ${enr.studentFirstName} (${enr.enrollmentNumber || enr.studentPermanentCode}).`,
          });
        }}
      />

      {/* Synchronization & Offline Queue Panel Modal */}
      <SyncPanelModal
        open={syncPanelOpen}
        summary={syncSummary}
        queueItems={syncQueueItems}
        institutionName={activeInstitution.officialName}
        onClose={() => setSyncPanelOpen(false)}
        onSyncNow={() => runSynchronization({ includePermissionDenied: true, silentIfEmpty: false })}
        onRetryOperation={async (operationId) => {
          const res = await syncSingleOperation({
            operationId,
            actor: appUser,
            institutionsById: new Map(institutions.map((i) => [i.id, i])),
          });
          await handleRefreshCurrentWorkspace(false, res?.status !== 'synced');
          if (res?.status === 'synced') {
            showToast('Operación sincronizada correctamente con Firebase.');
          } else if (res?.status === 'conflict') {
            setActiveConflictOp(res);
          } else if (res?.lastError) {
            showToast(`No se pudo sincronizar: ${res.lastError}`);
          }
        }}
        onOpenConflict={(op) => setActiveConflictOp(op)}
        onDiscardOperation={async (operationId) => {
          await discardQueuedOperation({ operationId, ownerUid: appUser.uid });
          await handleRefreshCurrentWorkspace(false, !isOnline);
          showToast('Operación local descartada de la cola de sincronización.');
        }}
      />

      {/* Conflict Resolution Modal (Local vs. Cloud) */}
      <ConflictResolutionModal
        operation={activeConflictOp}
        onClose={() => setActiveConflictOp(null)}
        onKeepLocal={async (operationId) => {
          const res = await resolveConflictKeepLocal({
            operationId,
            actor: appUser,
            institutions,
          });
          await handleRefreshCurrentWorkspace(false, res?.status !== 'synced');
          if (res?.status === 'synced') {
            showToast('Conflicto resuelto: versión local aplicada en la nube.');
          } else if (res?.lastError) {
            throw new Error(res.lastError);
          }
        }}
        onAcceptRemote={async (operationId) => {
          await resolveConflictAcceptRemote({ operationId, actor: appUser });
          await handleRefreshCurrentWorkspace(false, !isOnline);
          showToast('Conflicto resuelto: se conservó la versión vigente de la nube.');
        }}
        onApplyMerge={async (operationId, choices) => {
          const res = await resolveConflictMerged({
            operationId,
            choices,
            actor: appUser,
            institutions,
          });
          await handleRefreshCurrentWorkspace(false, res?.status !== 'synced');
          if (res?.status === 'synced') {
            showToast('Conflicto resuelto: combinación guardada y sincronizada en Firebase.');
          } else if (res?.lastError) {
            throw new Error(res.lastError);
          }
        }}
      />

      {/* Safe Logout Modal when unsynced local operations exist */}
      <SafeLogoutModal
        open={safeLogoutOpen}
        unsyncedCount={unsyncedLogoutCount}
        isOnline={isOnline}
        userEmail={appUser.email}
        onCancel={() => setSafeLogoutOpen(false)}
        onSyncFirst={async () => {
          setSafeLogoutOpen(false);
          setSyncPanelOpen(true);
          await runSynchronization({ includePermissionDenied: true, silentIfEmpty: false });
        }}
        onLogoutKeepProtected={async () => {
          await clearUserLocalDataOnLogout(appUser.uid, { keepPendingLocked: true });
          setSafeLogoutOpen(false);
          await signOutUser();
        }}
        onLogoutDiscardAll={async () => {
          await clearUserLocalDataOnLogout(appUser.uid, { keepPendingLocked: false });
          setSafeLogoutOpen(false);
          await signOutUser();
        }}
      />

      {/* New Institution Wizard Modal (General Admin) */}
      {showNewInstWizard && appUser.role === 'ADMINISTRADOR_GENERAL' && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 overflow-y-auto p-4 sm:p-6 flex items-start justify-center">
          <div className="w-full max-w-4xl my-4">
            <SetupWizard
              actor={appUser}
              isFirstRun={false}
              onCancel={() => setShowNewInstWizard(false)}
              onCompleted={async (created) => {
                setShowNewInstWizard(false);
                await refreshInstitutions(appUser, created.id);
                setSection('dashboard');
                showToast(
                  `Nueva institución "${created.officialName}" creada y seleccionada como activa.`
                );
              }}
            />
          </div>
        </div>
      )}

      {/* Global Virtual Assistant (Gemini AI + Official Avatar) */}
      <VirtualAssistantWidget
        open={assistantOpen}
        onOpenChange={setAssistantOpen}
        config={assistantConfig}
        actor={appUser}
        institution={activeInstitution}
        section={section}
        selectedYear={selectedYear}
        enabledModules={enabledModules}
        authorizedCustomKnowledge={authorizedHelpItems}
        hideLauncher={
          modalOpen ||
          showNewInstWizard ||
          Boolean(activeTour) ||
          Boolean(previewEnrollment) ||
          syncPanelOpen ||
          Boolean(activeConflictOp) ||
          safeLogoutOpen
        }
        pendingPrompt={pendingAssistantPrompt}
        onConsumePendingPrompt={() => setPendingAssistantPrompt(null)}
        onOpenHelpCenter={(tutorialId) => {
          if (tutorialId) setFocusedHelpItemId(tutorialId);
          setSection('help');
        }}
        onStartSectionTour={handleStartSectionTour}
      />

      {/* Global Interactive Guided Tour Overlay ("Aprender a usar esta sección") */}
      <InteractiveTourOverlay
        tour={activeTour}
        assistantName={assistantConfig.assistantName}
        onClose={() => setActiveTour(null)}
        onComplete={(tour) => void handleCompleteTour(tour)}
        onStepProgress={(tour, completedSteps) => {
          if (!appUser || !activeInstitution) return;
          void saveTutorialProgress({
            uid: appUser.uid,
            institutionId: activeInstitution.id,
            tutorialId: tour.tutorialId,
            status: completedSteps >= tour.steps.length ? 'completed' : 'in_progress',
            completedSteps,
            totalSteps: tour.steps.length,
          });
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceShell />
    </ErrorBoundary>
  );
}

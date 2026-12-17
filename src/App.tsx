import { useEffect, useState } from 'react';
import {
  UserPlus,
  Users,
  LogOut,
  FileClock,
  Settings,
  HardDrive,
  AlertTriangle,
  Lock,
  BarChart3,
  Bell,
} from 'lucide-react';
import {
  DocsReturnReceiverType,
  FormId,
  LoadDatabaseResult,
  PrintexDatabase,
  StorageInfo,
} from './types/hr';
import {
  computeBackupReminderStatus,
  storageService,
} from './services/storageService';
import { backupService } from './services/backupService';
import { NewHiringScreen } from './components/NewHiringScreen';
import { PeopleScreen } from './components/PeopleScreen';
import { ExitScreen } from './components/ExitScreen';
import { ReportsScreen } from './components/ReportsScreen';
import { AuditLogScreen } from './components/AuditLogScreen';
import { SettingsScreen } from './components/SettingsScreen';
import { SplashScreen } from './components/SplashScreen';
import { FormPrintRenderer } from './components/forms/FormPrintRenderer';
import { DocsReturnPrintView } from './components/DocsReturnAcknowledgment';
import { AR } from './strings/ar';

type ActiveScreen =
  | 'new-hiring'
  | 'people'
  | 'exit'
  | 'reports'
  | 'audit-log'
  | 'settings';

type ParsedPrintRoute =
  | { kind: 'form'; formId: FormId; recordId: string }
  | {
      kind: 'docs-return';
      periodId: string;
      receiverType?: DocsReturnReceiverType;
      delegateName?: string;
      delegateId?: string;
    };

function parsePrintHash(hash: string): ParsedPrintRoute | null {
  const cleanHash = hash || '';
  const docsMatch = /^#\/print\/docs-return\/([^/?#]+)(?:\?([^#]*))?$/.exec(cleanHash);
  if (docsMatch) {
    try {
      const periodId = decodeURIComponent(docsMatch[1]);
      const params = new URLSearchParams(docsMatch[2] || '');
      const r = params.get('r');
      const receiverType: DocsReturnReceiverType | undefined =
        r === 'self' || r === 'delegate' ? r : undefined;
      const delegateName = params.get('dn') || undefined;
      const delegateId = params.get('di') || undefined;
      return {
        kind: 'docs-return',
        periodId,
        receiverType,
        delegateName,
        delegateId,
      };
    } catch {
      return null;
    }
  }
  const match = /^#\/print\/(applicant|approval|start)\/([^/?#]+)$/.exec(cleanHash);
  if (!match) return null;
  try {
    return {
      kind: 'form',
      formId: match[1] as FormId,
      recordId: decodeURIComponent(match[2]),
    };
  } catch {
    return null;
  }
}

export interface BackupReminderBellProps {
  settings: PrintexDatabase['settings'];
  onOpenSettings: () => void;
  now?: Date;
}

export function BackupReminderBell({
  settings,
  onOpenSettings,
  now,
}: BackupReminderBellProps) {
  const status = computeBackupReminderStatus(settings, now);
  if (!status.isOverdue) return null;
  const label = `${AR.app.backupReminderBellTitlePrefix} ${status.overdueDays} ${AR.app.backupReminderBellTitleSuffix}`;
  return (
    <button
      type="button"
      data-backup-reminder-bell="true"
      data-overdue-days={status.overdueDays}
      onClick={onOpenSettings}
      title={label}
      aria-label={label}
      className="relative inline-flex items-center justify-center p-1.5 rounded border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 transition-colors"
    >
      <Bell className="w-4 h-4" />
      <span
        data-backup-overdue-badge="true"
        className="absolute -top-1.5 -left-1.5 min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center rounded-full bg-red-600 text-white text-[10px] font-bold tabular-nums leading-none"
      >
        {status.overdueDays}
      </span>
    </button>
  );
}

export interface AppProps {
  initialDb?: PrintexDatabase | null;
  initialStorageInfo?: StorageInfo | null;
  now?: Date;
}

export default function App({
  initialDb = null,
  initialStorageInfo = null,
  now,
}: AppProps = {}) {
  const [db, setDb] = useState<PrintexDatabase | null>(initialDb);
  const [storageInfo, setStorageInfo] = useState<StorageInfo | null>(initialStorageInfo);
  const [recoveredFromBackup, setRecoveredFromBackup] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeScreen, setActiveScreen] = useState<ActiveScreen>('new-hiring');
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [printRoute, setPrintRoute] = useState<ParsedPrintRoute | null>(() =>
    typeof window !== 'undefined' ? parsePrintHash(window.location.hash) : null
  );
  const [showSplash, setShowSplash] = useState<boolean>(() =>
    initialDb && initialStorageInfo
      ? false
      : typeof window !== 'undefined'
        ? !parsePrintHash(window.location.hash)
        : false
  );

  useEffect(() => {
    const onHashChange = () => {
      setPrintRoute(parsePrintHash(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    let mounted = true;
    storageService
      .loadDatabase()
      .then(async (res) => {
        if (!mounted) return;
        setDb(res.database);
        setStorageInfo(res.info);
        setRecoveredFromBackup(res.recoveredFromBackup);

        // Run silent daily auto-backup on startup when enabled and writable
        if (
          res.info.isElectron &&
          !res.info.isReadOnlyMode &&
          res.database.settings.autoBackupEnabled &&
          res.database.settings.autoBackupFolderPath
        ) {
          try {
            const autoRes = await backupService.runAutoDailyBackup({
              targetFolderPath: res.database.settings.autoBackupFolderPath,
            });
            if (mounted && autoRes.ran && autoRes.backupDate) {
              const refreshed = await storageService.loadDatabase();
              if (mounted) {
                setDb(refreshed.database);
                setStorageInfo(refreshed.info);
              }
            }
          } catch {
            // Do not block app startup if auto-backup destination is temporarily unavailable
          }
        }
      })
      .catch((err) => {
        if (!mounted) return;
        setLoadError(
          err instanceof Error ? err.message : AR.app.loadErrorFallback
        );
      });

    return () => {
      mounted = false;
    };
  }, []);

  const handleCommitDatabase = async (nextDb: PrintexDatabase) => {
    const result = await storageService.saveDatabase(nextDb);
    setDb({
      ...nextDb,
      lastModified: result.savedAt,
    });
    setStorageInfo(result.info);
  };

  const handleDatabaseStateUpdated = (res: LoadDatabaseResult) => {
    setDb(res.database);
    setStorageInfo(res.info);
    setRecoveredFromBackup(res.recoveredFromBackup);
  };

  const handleOpenPersonProfile = (personId: string) => {
    setSelectedPersonId(personId);
    setActiveScreen('people');
  };

  if (printRoute) {
    if (loadError) {
      return (
        <div
          data-print-error="true"
          data-error-message={loadError}
          className="min-h-screen flex items-center justify-center bg-[#F1F5F9] p-6"
        >
          <div className="max-w-lg w-full bg-white border border-red-200 rounded-md p-5 space-y-2.5">
            <h1 className="text-base font-bold text-red-900">
              {AR.app.loadErrorTitle}
            </h1>
            <p className="text-xs text-red-800">{loadError}</p>
          </div>
        </div>
      );
    }

    if (!db || !storageInfo) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F1F5F9] text-sm text-slate-600">
          {AR.app.loading}
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-white">
        {printRoute.kind === 'docs-return' ? (
          <DocsReturnPrintView
            db={db}
            periodId={printRoute.periodId}
            receiverType={printRoute.receiverType}
            delegateName={printRoute.delegateName}
            delegateId={printRoute.delegateId}
          />
        ) : (
          <FormPrintRenderer
            db={db}
            formId={printRoute.formId}
            recordId={printRoute.recordId}
          />
        )}
      </div>
    );
  }

  const activePeriodsCount = db
    ? db.employmentPeriods.filter((p) => !p.archived && p.status === 'نشط').length
    : 0;
  const openApplicationsCount = db
    ? db.applications.filter(
        (a) => !a.archived && (a.status === 'جديد' || a.status === 'معتمد')
      ).length
    : 0;

  const getHeaderTitle = () => {
    switch (activeScreen) {
      case 'new-hiring':
        return AR.app.headers.newHiring;
      case 'people':
        return selectedPersonId
          ? AR.app.headers.personProfile
          : AR.app.headers.peopleList;
      case 'exit':
        return AR.app.headers.exit;
      case 'reports':
        return AR.app.headers.reports;
      case 'audit-log':
        return AR.app.headers.auditLog;
      case 'settings':
        return AR.app.headers.settings;
    }
  };

  return (
    <>
      {showSplash && <SplashScreen onFinish={() => setShowSplash(false)} />}

      {loadError ? (
        <div className="min-h-screen flex items-center justify-center bg-[#F1F5F9] p-6">
          <div className="max-w-lg w-full bg-white border border-red-200 rounded-md p-5 space-y-2.5">
            <h1 className="text-base font-bold text-red-900">
              {AR.app.loadErrorTitle}
            </h1>
            <p className="text-xs text-red-800">{loadError}</p>
          </div>
        </div>
      ) : !db || !storageInfo ? (
        <div className="min-h-screen flex items-center justify-center bg-[#F1F5F9] text-sm text-slate-600">
          {AR.app.loading}
        </div>
      ) : (
        <div className="min-h-screen flex bg-[#F1F5F9] text-slate-900">
      {/* Right Sidebar (RTL) */}
      <aside className="w-60 shrink-0 bg-white border-l border-slate-200 flex flex-col justify-between">
        <div>
          <div className="p-4 border-b border-slate-200">
            <img
              src="./assets/aistudio/logo.png_cd30aedc.png"
              alt="PRINTEX Logo"
              className="h-10 w-auto object-contain mb-2.5"
            />
            <div className="text-sm font-bold text-[#14476B]">
              {AR.app.title}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {AR.app.subtitle}
            </div>
          </div>

          <nav className="p-2.5 space-y-1" aria-label={AR.app.navAriaLabel}>
            <button
              type="button"
              onClick={() => setActiveScreen('new-hiring')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                activeScreen === 'new-hiring'
                  ? 'bg-[#14476B] text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span>{AR.app.nav.newHiring}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedPersonId(null);
                setActiveScreen('people');
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                activeScreen === 'people'
                  ? 'bg-[#14476B] text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Users className="w-4 h-4 shrink-0" />
              <span>{AR.app.nav.people}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveScreen('exit')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                activeScreen === 'exit'
                  ? 'bg-[#14476B] text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>{AR.app.nav.exit}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveScreen('reports')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                activeScreen === 'reports'
                  ? 'bg-[#14476B] text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span>{AR.app.nav.reports}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveScreen('audit-log')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                activeScreen === 'audit-log'
                  ? 'bg-[#14476B] text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <FileClock className="w-4 h-4 shrink-0" />
              <span>{AR.app.nav.auditLog}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveScreen('settings')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                activeScreen === 'settings'
                  ? 'bg-[#14476B] text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span>{AR.app.nav.settings}</span>
            </button>
          </nav>
        </div>

        {/* Storage Status Footer (no raw path shown in sidebar) */}
        <div className="p-3.5 border-t border-slate-200 bg-slate-50 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-slate-800">
            <HardDrive className="w-3.5 h-3.5 text-[#14476B] shrink-0" />
            <span>
              {storageInfo.isElectron
                ? AR.app.storage.desktopLabel
                : AR.app.storage.previewLabel}
            </span>
          </div>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-base font-bold text-slate-900 whitespace-nowrap shrink-0">
            {getHeaderTitle()}
          </h1>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <span className="tabular-nums">
              {AR.app.metrics.people}:{' '}
              <strong className="text-slate-900">
                {db.people.filter((p) => !p.archived).length}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {AR.app.metrics.openApplications}:{' '}
              <strong className="text-[#14476B]">{openApplicationsCount}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {AR.app.metrics.activePeriods}:{' '}
              <strong className="text-emerald-700">{activePeriodsCount}</strong>
            </span>
            <BackupReminderBell
              settings={db.settings}
              onOpenSettings={() => setActiveScreen('settings')}
              now={now}
            />
          </div>
        </header>

        {(recoveredFromBackup || storageInfo.isReadOnlyMode) && (
          <div className="px-6 pt-4 space-y-2">
            {recoveredFromBackup && (
              <div className="p-3 bg-amber-50 border border-amber-300 rounded flex items-center gap-2 text-xs text-amber-950">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>{AR.app.notices.recoveredBackup}</span>
              </div>
            )}
            {storageInfo.isReadOnlyMode && (
              <div className="p-3 bg-sky-50 border border-sky-300 rounded flex items-center gap-2 text-xs text-sky-950">
                <Lock className="w-4 h-4 text-[#14476B] shrink-0" />
                <span>{AR.app.notices.readOnlyMode}</span>
              </div>
            )}
          </div>
        )}

        <main className="flex-1 p-5 overflow-y-auto">
          {activeScreen === 'new-hiring' && (
            <NewHiringScreen
              db={db}
              isReadOnly={storageInfo.isReadOnlyMode}
              onCommitDatabase={handleCommitDatabase}
              onOpenPersonProfile={handleOpenPersonProfile}
            />
          )}
          {activeScreen === 'people' && (
            <PeopleScreen
              db={db}
              isReadOnly={storageInfo.isReadOnlyMode}
              selectedPersonId={selectedPersonId}
              onSelectPerson={setSelectedPersonId}
              onCommitDatabase={handleCommitDatabase}
              onNavigateToNewHiring={() => setActiveScreen('new-hiring')}
            />
          )}
          {activeScreen === 'exit' && (
            <ExitScreen
              db={db}
              isReadOnly={storageInfo.isReadOnlyMode}
              onCommitDatabase={handleCommitDatabase}
            />
          )}
          {activeScreen === 'reports' && (
            <ReportsScreen
              db={db}
              isReadOnly={storageInfo.isReadOnlyMode}
              onOpenPersonProfile={handleOpenPersonProfile}
            />
          )}
          {activeScreen === 'audit-log' && <AuditLogScreen db={db} />}
          {activeScreen === 'settings' && (
            <SettingsScreen
              db={db}
              storageInfo={storageInfo}
              isReadOnly={storageInfo.isReadOnlyMode}
              onCommitDatabase={handleCommitDatabase}
              onDatabaseStateUpdated={handleDatabaseStateUpdated}
              onStorageInfoUpdated={setStorageInfo}
            />
          )}
        </main>
      </div>
    </div>
      )}
    </>
  );
}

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
} from 'lucide-react';
import { FormId, PrintexDatabase, StorageInfo } from './types/hr';
import { storageService } from './services/storageService';
import { NewHiringScreen } from './components/NewHiringScreen';
import { PeopleScreen } from './components/PeopleScreen';
import { ExitScreen } from './components/ExitScreen';
import { AuditLogScreen } from './components/AuditLogScreen';
import { SettingsScreen } from './components/SettingsScreen';
import { FormPrintRenderer } from './components/forms/FormPrintRenderer';
import { AR } from './strings/ar';

type ActiveScreen =
  | 'new-hiring'
  | 'people'
  | 'exit'
  | 'audit-log'
  | 'settings';

function parsePrintHash(hash: string): { formId: FormId; recordId: string } | null {
  const match = /^#\/print\/(applicant|approval|start)\/([^/?#]+)$/.exec(hash || '');
  if (!match) return null;
  try {
    return {
      formId: match[1] as FormId,
      recordId: decodeURIComponent(match[2]),
    };
  } catch {
    return null;
  }
}

export default function App() {
  const [db, setDb] = useState<PrintexDatabase | null>(null);
  const [storageInfo, setStorageInfo] = useState<StorageInfo | null>(null);
  const [recoveredFromBackup, setRecoveredFromBackup] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeScreen, setActiveScreen] = useState<ActiveScreen>('new-hiring');
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [printRoute, setPrintRoute] = useState<{
    formId: FormId;
    recordId: string;
  } | null>(() => parsePrintHash(window.location.hash));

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
      .then((res) => {
        if (!mounted) return;
        setDb(res.database);
        setStorageInfo(res.info);
        setRecoveredFromBackup(res.recoveredFromBackup);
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

  const handleOpenPersonProfile = (personId: string) => {
    setSelectedPersonId(personId);
    setActiveScreen('people');
  };

  if (loadError) {
    return (
      <div
        data-print-error={printRoute ? 'true' : undefined}
        data-error-message={printRoute ? loadError : undefined}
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

  if (printRoute) {
    return (
      <div className="min-h-screen bg-white">
        <FormPrintRenderer
          db={db}
          formId={printRoute.formId}
          recordId={printRoute.recordId}
        />
      </div>
    );
  }

  const activePeriodsCount = db.employmentPeriods.filter(
    (p) => !p.archived && p.status === 'نشط'
  ).length;
  const openApplicationsCount = db.applications.filter(
    (a) => !a.archived && (a.status === 'جديد' || a.status === 'معتمد')
  ).length;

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
      case 'audit-log':
        return AR.app.headers.auditLog;
      case 'settings':
        return AR.app.headers.settings;
    }
  };

  return (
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

        {/* Storage Status Footer */}
        <div className="p-3.5 border-t border-slate-200 bg-slate-50 space-y-1.5 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-slate-800">
            <HardDrive className="w-3.5 h-3.5 text-[#14476B] shrink-0" />
            <span>
              {storageInfo.isElectron
                ? AR.app.storage.desktopLabel
                : AR.app.storage.previewLabel}
            </span>
          </div>
          {storageInfo.isElectron && (
            <div
              className="ltr-field text-right truncate text-[11px] text-slate-500"
              title={storageInfo.dataFolderPath}
            >
              {storageInfo.dataFolderPath}
            </div>
          )}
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
          {activeScreen === 'audit-log' && <AuditLogScreen db={db} />}
          {activeScreen === 'settings' && (
            <SettingsScreen
              db={db}
              isReadOnly={storageInfo.isReadOnlyMode}
              onCommitDatabase={handleCommitDatabase}
            />
          )}
        </main>
      </div>
    </div>
  );
}

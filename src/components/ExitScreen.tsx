import React, { useMemo, useState } from 'react';
import {
  Search,
  LogOut,
  CheckCircle2,
  UserMinus,
  ShieldAlert,
} from 'lucide-react';
import { PrintexDatabase } from '../types/hr';
import {
  createQuickExitRecord,
  endPeriod,
  inspectEmployeeCode,
} from '../services/hrOperations';
import { formatIdentityDisplay, getTodayISO } from '../utils/validation';
import { AR } from '../strings/ar';

interface ExitScreenProps {
  db: PrintexDatabase;
  isReadOnly: boolean;
  onCommitDatabase: (nextDb: PrintexDatabase) => Promise<void>;
}

type ExitTab = 'registered' | 'quick';

export const ExitScreen: React.FC<ExitScreenProps> = ({
  db,
  isReadOnly,
  onCommitDatabase,
}) => {
  const [activeTab, setActiveTab] = useState<ExitTab>('registered');

  // Tab 1: Registered Active Worker Exit
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPeriodId, setSelectedPeriodId] = useState<string | null>(null);
  const [exitDate, setExitDate] = useState(getTodayISO());
  const [exitReason, setExitReason] = useState(db.settings.exitReasons[0] || 'استقالة');
  const [exitNote, setExitNote] = useState('');
  const [banOnExit, setBanOnExit] = useState(false);
  const [banReason, setBanReason] = useState('');
  const [regError, setRegError] = useState<string | null>(null);
  const [regSuccess, setRegSuccess] = useState<string | null>(null);
  const [isSubmittingReg, setIsSubmittingReg] = useState(false);

  // Tab 2: Quick Exit (no prior file)
  const [quickName, setQuickName] = useState('');
  const [quickCode, setQuickCode] = useState('');
  const [quickStartDate, setQuickStartDate] = useState('');
  const [quickDept, setQuickDept] = useState('');
  const [quickJob, setQuickJob] = useState('');
  const [quickExitDate, setQuickExitDate] = useState(getTodayISO());
  const [quickExitReason, setQuickExitReason] = useState(
    db.settings.exitReasons[0] || 'استقالة'
  );
  const [quickExitNote, setQuickExitNote] = useState('');
  const [quickError, setQuickError] = useState<string | null>(null);
  const [quickSuccess, setQuickSuccess] = useState<string | null>(null);
  const [isSubmittingQuick, setIsSubmittingQuick] = useState(false);

  const activeRows = useMemo(() => {
    const personMap = new Map(db.people.map((p) => [p.id, p]));
    const q = searchQuery.trim().toLowerCase();

    return db.employmentPeriods
      .filter((p) => !p.archived && p.status === 'نشط')
      .map((period) => ({
        period,
        person: personMap.get(period.personId) || null,
      }))
      .filter(({ period, person }) => {
        if (!person) return false;
        if (!q) return true;
        if (String(period.employeeCode).includes(q)) return true;
        if (person.fullNameAr.toLowerCase().includes(q)) return true;
        if (person.fullNameEn.toLowerCase().includes(q)) return true;
        if ((person.nationalId || '').toLowerCase().includes(q)) return true;
        if ((person.passportNumber || '').toLowerCase().includes(q)) return true;
        return false;
      })
      .sort((a, b) => a.period.employeeCode - b.period.employeeCode);
  }, [db.employmentPeriods, db.people, searchQuery]);

  const selectedRow = useMemo(
    () => activeRows.find((r) => r.period.id === selectedPeriodId) || null,
    [activeRows, selectedPeriodId]
  );

  const parsedQuickCode = Number(quickCode.trim());
  const quickCodeCheck = useMemo(() => {
    if (!quickCode.trim() || !Number.isInteger(parsedQuickCode) || parsedQuickCode <= 0) {
      return null;
    }
    return inspectEmployeeCode(db, parsedQuickCode);
  }, [db, quickCode, parsedQuickCode]);

  const handleRegisteredExitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRow || isReadOnly) return;

    setRegError(null);
    setRegSuccess(null);
    setIsSubmittingReg(true);

    try {
      const nextDb = endPeriod(db, {
        periodId: selectedRow.period.id,
        exitDate,
        exitReason,
        exitNote,
        banOnExit,
        banReason,
      });
      await onCommitDatabase(nextDb);
      setRegSuccess(
        `${AR.exitScreen.exitSuccessBanner} (${selectedRow.person?.fullNameAr} · كود ${selectedRow.period.employeeCode})`
      );
      setSelectedPeriodId(null);
      setExitNote('');
      setBanOnExit(false);
      setBanReason('');
    } catch (err) {
      setRegError(err instanceof Error ? err.message : 'تعذر تسجيل إنهاء الخدمة.');
    } finally {
      setIsSubmittingReg(false);
    }
  };

  const handleQuickExitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;

    setQuickError(null);
    setQuickSuccess(null);

    if (!Number.isInteger(parsedQuickCode) || parsedQuickCode <= 0) {
      setQuickError('الكود الوظيفي يجب أن يكون رقمًا صحيحًا موجبًا.');
      return;
    }

    setIsSubmittingQuick(true);
    try {
      const nextDb = createQuickExitRecord(db, {
        fullNameAr: quickName,
        employeeCode: parsedQuickCode,
        knownStartDate: quickStartDate,
        department: quickDept,
        jobTitle: quickJob,
        exitDate: quickExitDate,
        exitReason: quickExitReason,
        exitNote: quickExitNote,
      });
      await onCommitDatabase(nextDb);
      setQuickSuccess(
        `${AR.exitScreen.quickSuccessBanner} (${quickName.trim()} · كود ${parsedQuickCode})`
      );
      setQuickName('');
      setQuickCode('');
      setQuickStartDate('');
      setQuickDept('');
      setQuickJob('');
      setQuickExitDate(getTodayISO());
      setQuickExitNote('');
    } catch (err) {
      setQuickError(err instanceof Error ? err.message : 'تعذر حفظ سجل الخروج السريع.');
    } finally {
      setIsSubmittingQuick(false);
    }
  };

  return (
    <div className="space-y-4 max-w-6xl">
      {/* Mode Switcher */}
      <div className="inline-flex p-1 bg-white border border-slate-200 rounded-md">
        <button
          type="button"
          onClick={() => {
            setActiveTab('registered');
            setRegError(null);
          }}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
            activeTab === 'registered'
              ? 'bg-[#14476B] text-white'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <LogOut className="w-4 h-4" />
          <span>{AR.exitScreen.tabRegistered}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('quick');
            setQuickError(null);
          }}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
            activeTab === 'quick'
              ? 'bg-[#14476B] text-white'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <UserMinus className="w-4 h-4" />
          <span>{AR.exitScreen.tabQuickExit}</span>
        </button>
      </div>

      {activeTab === 'registered' ? (
        <div className="space-y-4">
          {regSuccess && (
            <div className="p-3.5 bg-emerald-50 border border-emerald-300 rounded-md flex items-center gap-2 text-xs font-semibold text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{regSuccess}</span>
            </div>
          )}

          {/* Search Active Workers */}
          <section className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                {AR.exitScreen.searchTitle}
              </h2>
              <span className="text-xs text-slate-500">
                {AR.exitScreen.selectWorkerHint}
              </span>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={AR.exitScreen.searchPlaceholder}
                className="w-full pr-9 pl-3 py-2 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
              />
            </div>

            {activeRows.length === 0 ? (
              <div className="p-5 text-center bg-slate-50 border border-slate-200 rounded text-xs text-slate-500">
                {db.employmentPeriods.some((p) => !p.archived && p.status === 'نشط')
                  ? AR.exitScreen.noMatchingActiveWorkers
                  : AR.exitScreen.noActiveWorkers}
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded max-h-64 overflow-y-auto">
                <table className="w-full text-xs text-right">
                  <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 sticky top-0">
                    <tr>
                      <th className="px-3 py-2 font-semibold">الكود</th>
                      <th className="px-3 py-2 font-semibold">الاسم</th>
                      <th className="px-3 py-2 font-semibold">الرقم القومي / الجواز</th>
                      <th className="px-3 py-2 font-semibold">القسم</th>
                      <th className="px-3 py-2 font-semibold">الوظيفة</th>
                      <th className="px-3 py-2 font-semibold">تاريخ المباشرة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {activeRows.map(({ period, person }) => {
                      if (!person) return null;
                      const isSelected = selectedPeriodId === period.id;
                      return (
                        <tr
                          key={period.id}
                          onClick={() => {
                            setSelectedPeriodId(period.id);
                            setExitDate(getTodayISO());
                            setExitReason(db.settings.exitReasons[0] || 'استقالة');
                            setExitNote('');
                            setBanOnExit(false);
                            setBanReason('');
                            setRegError(null);
                            setRegSuccess(null);
                          }}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-sky-50 text-[#14476B]'
                              : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="px-3 py-2 font-mono tabular-nums font-bold text-[#14476B]">
                            {period.employeeCode}
                          </td>
                          <td className="px-3 py-2 font-semibold text-slate-900">
                            {person.fullNameAr}
                          </td>
                          <td className="px-3 py-2 font-mono tabular-nums ltr-field text-right">
                            {formatIdentityDisplay(person)}
                          </td>
                          <td className="px-3 py-2">{period.department || '—'}</td>
                          <td className="px-3 py-2">{period.jobTitle || '—'}</td>
                          <td className="px-3 py-2 tabular-nums">
                            {period.actualStartDate}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Selected Active Period Exit Form */}
          {selectedRow && selectedRow.person && (
            <section className="bg-white border border-slate-200 rounded-md p-4 space-y-4">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs space-y-0.5">
                  <div className="font-bold text-slate-900 text-sm">
                    {selectedRow.person.fullNameAr}
                  </div>
                  <div className="text-slate-600 flex flex-wrap items-center gap-2">
                    <span>
                      الكود:{' '}
                      <strong className="font-mono tabular-nums text-[#14476B]">
                        {selectedRow.period.employeeCode}
                      </strong>
                    </span>
                    <span>·</span>
                    <span>القسم: {selectedRow.period.department || '—'}</span>
                    <span>·</span>
                    <span>الوظيفة: {selectedRow.period.jobTitle || '—'}</span>
                    <span>·</span>
                    <span className="tabular-nums">
                      تاريخ المباشرة: {selectedRow.period.actualStartDate}
                    </span>
                  </div>
                </div>
                <span className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded">
                  على رأس العمل
                </span>
              </div>

              <form onSubmit={handleRegisteredExitSubmit} className="space-y-3.5">
                <h3 className="text-sm font-bold text-slate-900">
                  {AR.exitScreen.exitFormTitle}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {AR.people.profile.endServiceModal.exitDateLabel}
                    </label>
                    <input
                      type="date"
                      value={exitDate}
                      disabled={isReadOnly}
                      onChange={(e) => {
                        setExitDate(e.target.value);
                        setRegError(null);
                      }}
                      className="w-full px-3 py-1.5 text-sm tabular-nums border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {AR.people.profile.endServiceModal.exitReasonLabel}
                    </label>
                    <select
                      value={exitReason}
                      disabled={isReadOnly}
                      onChange={(e) => setExitReason(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
                    >
                      {db.settings.exitReasons.map((reason) => (
                        <option key={reason} value={reason}>
                          {reason}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {AR.people.profile.endServiceModal.exitNoteLabel}
                  </label>
                  <textarea
                    rows={2}
                    value={exitNote}
                    disabled={isReadOnly}
                    onChange={(e) => setExitNote(e.target.value)}
                    placeholder={AR.people.profile.endServiceModal.exitNotePlaceholder}
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
                  />
                </div>

                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-red-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={banOnExit}
                      disabled={isReadOnly}
                      onChange={(e) => setBanOnExit(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-slate-300 text-red-700"
                    />
                    <span>{AR.people.profile.endServiceModal.banOnExitLabel}</span>
                  </label>
                  {banOnExit && (
                    <input
                      type="text"
                      value={banReason}
                      disabled={isReadOnly}
                      onChange={(e) => setBanReason(e.target.value)}
                      placeholder={
                        AR.people.profile.endServiceModal.banOnExitReasonPlaceholder
                      }
                      className="w-full px-3 py-1.5 text-sm border border-red-300 rounded focus:outline-none"
                    />
                  )}
                </div>

                {regError && (
                  <p className="text-xs font-semibold text-red-700">{regError}</p>
                )}

                {!isReadOnly && (
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedPeriodId(null)}
                      className="px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded"
                    >
                      {AR.common.cancel}
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmittingReg}
                      className="px-5 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-50 rounded transition-colors"
                    >
                      {isSubmittingReg
                        ? AR.common.saving
                        : AR.people.profile.endServiceModal.submitButton}
                    </button>
                  </div>
                )}
              </form>
            </section>
          )}
        </div>
      ) : (
        /* Tab 2: Quick Exit (for workers with no prior file) */
        <section className="bg-white border border-slate-200 rounded-md p-4 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {AR.exitScreen.quickExitTitle}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {AR.exitScreen.quickExitHint}
            </p>
          </div>

          {quickSuccess && (
            <div className="p-3.5 bg-emerald-50 border border-emerald-300 rounded-md flex items-center gap-2 text-xs font-semibold text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{quickSuccess}</span>
            </div>
          )}

          <form onSubmit={handleQuickExitSubmit} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.exitScreen.quickNameLabel}
                </label>
                <input
                  type="text"
                  value={quickName}
                  disabled={isReadOnly}
                  onChange={(e) => {
                    setQuickName(e.target.value);
                    setQuickError(null);
                  }}
                  placeholder={AR.exitScreen.quickNamePlaceholder}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.exitScreen.quickCodeLabel}
                </label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={quickCode}
                  disabled={isReadOnly}
                  onChange={(e) => {
                    setQuickCode(e.target.value);
                    setQuickError(null);
                  }}
                  placeholder={AR.exitScreen.quickCodePlaceholder}
                  className={`w-full px-3 py-1.5 text-sm font-mono tabular-nums ltr-field text-right border rounded focus:outline-none focus:border-[#14476B] ${
                    quickCodeCheck?.activeConflictPeriod
                      ? 'border-red-500 bg-red-50/40'
                      : 'border-slate-300'
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.exitScreen.quickStartDateLabel}
                </label>
                <input
                  type="date"
                  value={quickStartDate}
                  disabled={isReadOnly}
                  onChange={(e) => setQuickStartDate(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm tabular-nums border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.exitScreen.quickDeptLabel}
                </label>
                <select
                  value={quickDept}
                  disabled={isReadOnly}
                  onChange={(e) => setQuickDept(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
                >
                  <option value="">-- غير محدد --</option>
                  {db.settings.departments.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.exitScreen.quickJobLabel}
                </label>
                <select
                  value={quickJob}
                  disabled={isReadOnly}
                  onChange={(e) => setQuickJob(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
                >
                  <option value="">-- غير محدد --</option>
                  {db.settings.jobTitles.map((job) => (
                    <option key={job} value={job}>
                      {job}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.exitScreen.quickExitDateLabel}
                </label>
                <input
                  type="date"
                  value={quickExitDate}
                  disabled={isReadOnly}
                  onChange={(e) => {
                    setQuickExitDate(e.target.value);
                    setQuickError(null);
                  }}
                  className="w-full px-3 py-1.5 text-sm tabular-nums border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.exitScreen.quickExitReasonLabel}
                </label>
                <select
                  value={quickExitReason}
                  disabled={isReadOnly}
                  onChange={(e) => setQuickExitReason(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
                >
                  {db.settings.exitReasons.map((reason) => (
                    <option key={reason} value={reason}>
                      {reason}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.exitScreen.quickExitNoteLabel}
                </label>
                <input
                  type="text"
                  value={quickExitNote}
                  disabled={isReadOnly}
                  onChange={(e) => setQuickExitNote(e.target.value)}
                  placeholder={AR.people.profile.endServiceModal.exitNotePlaceholder}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
                />
              </div>
            </div>

            {quickCodeCheck?.activeConflictPeriod && (
              <div className="p-3 bg-red-50 border border-red-300 rounded flex items-start gap-2 text-xs text-red-900">
                <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <div>
                  هذا الكود يحمله حاليًا عامل على رأس العمل (
                  <strong>{quickCodeCheck.activeConflictPerson?.fullNameAr || '—'}</strong>).
                  سجّل خروجه من تبويب «{AR.exitScreen.tabRegistered}».
                </div>
              </div>
            )}

            {quickError && (
              <p className="text-xs font-semibold text-red-700">{quickError}</p>
            )}

            {!isReadOnly && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={
                    isSubmittingQuick || Boolean(quickCodeCheck?.activeConflictPeriod)
                  }
                  className="px-5 py-2 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] disabled:opacity-50 rounded transition-colors"
                >
                  {isSubmittingQuick ? AR.common.saving : AR.exitScreen.quickSubmitButton}
                </button>
              </div>
            )}
          </form>
        </section>
      )}
    </div>
  );
};

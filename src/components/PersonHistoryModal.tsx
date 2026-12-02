import React from 'react';
import { X, AlertTriangle, ShieldAlert, Briefcase, FileText } from 'lucide-react';
import {
  ApplicationRecord,
  EmploymentPeriodRecord,
  PersonRecord,
} from '../types/hr';
import { formatIdentityDisplay } from '../utils/validation';
import { AR } from '../strings/ar';

interface PersonHistoryModalProps {
  person: PersonRecord;
  applications: ApplicationRecord[];
  periods: EmploymentPeriodRecord[];
  onClose: () => void;
}

function getAppStatusBadgeClass(status: ApplicationRecord['status']): string {
  switch (status) {
    case 'باشر':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'معتمد':
      return 'bg-sky-50 text-[#14476B] border-sky-200';
    case 'مرفوض':
      return 'bg-red-50 text-red-800 border-red-200';
    case 'لم يحضر':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    default:
      return 'bg-slate-100 text-slate-800 border-slate-200';
  }
}

export const PersonHistoryModal: React.FC<PersonHistoryModalProps> = ({
  person,
  applications,
  periods,
  onClose,
}) => {
  const sortedPeriods = [...periods].sort((a, b) =>
    (b.actualStartDate || '').localeCompare(a.actualStartDate || '')
  );
  const sortedApps = [...applications].sort((a, b) =>
    (b.registrationDate || '').localeCompare(a.registrationDate || '')
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="person-history-title"
    >
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col bg-white border border-slate-300 rounded-md shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
          <div>
            <h2
              id="person-history-title"
              className="text-base font-bold text-slate-900"
            >
              {AR.historyModal.titlePrefix} {person.fullNameAr}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mt-0.5">
              {person.fullNameEn && (
                <>
                  <span className="ltr-field">{person.fullNameEn}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span className="ltr-field tabular-nums font-medium">
                {formatIdentityDisplay(person)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {AR.historyModal.periodsCountPrefix} {periods.length}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {AR.historyModal.appsCountPrefix} {applications.length}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded transition-colors"
            aria-label={AR.common.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {person.isBannedFromRehire && (
            <div className="flex items-start gap-2.5 p-3.5 bg-red-50 border border-red-300 rounded-md text-red-900">
              <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <div className="text-xs">
                <div className="font-bold">{AR.historyModal.bannedTitle}</div>
                <div className="mt-0.5 text-red-800">
                  {AR.historyModal.bannedReasonPrefix}{' '}
                  {person.banReason || AR.people.profile.bannedReasonFallback}
                </div>
              </div>
            </div>
          )}

          <section>
            <div className="flex items-center gap-2 mb-2.5">
              <Briefcase className="w-4 h-4 text-[#14476B]" />
              <h3 className="text-sm font-bold text-slate-900">
                {AR.historyModal.periodsHeading} ({sortedPeriods.length})
              </h3>
            </div>

            {sortedPeriods.length === 0 ? (
              <div className="p-3 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-md">
                {AR.historyModal.noPeriods}
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-xs text-right">
                  <thead className="bg-slate-100 border-b border-slate-200 text-slate-700">
                    <tr>
                      <th className="px-3 py-2 font-semibold">{AR.historyModal.colCode}</th>
                      <th className="px-3 py-2 font-semibold">{AR.historyModal.colDept}</th>
                      <th className="px-3 py-2 font-semibold">{AR.historyModal.colJob}</th>
                      <th className="px-3 py-2 font-semibold">{AR.historyModal.colStart}</th>
                      <th className="px-3 py-2 font-semibold">{AR.historyModal.colEnd}</th>
                      <th className="px-3 py-2 font-semibold">{AR.historyModal.colExitReason}</th>
                      <th className="px-3 py-2 font-semibold">{AR.historyModal.colStatus}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {sortedPeriods.map((period) => (
                      <tr key={period.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-mono tabular-nums font-bold text-[#14476B]">
                          {period.employeeCode}
                        </td>
                        <td className="px-3 py-2 text-slate-800">
                          {period.department || AR.common.dash}
                        </td>
                        <td className="px-3 py-2 text-slate-800">
                          {period.jobTitle || AR.common.dash}
                        </td>
                        <td className="px-3 py-2 tabular-nums text-slate-700">
                          {period.actualStartDate || AR.common.dash}
                        </td>
                        <td className="px-3 py-2 tabular-nums text-slate-700">
                          {period.endDate || AR.common.dash}
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          <div>{period.exitReason || AR.common.dash}</div>
                          {period.exitNote && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {period.exitNote}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded border ${
                              period.status === 'نشط'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {period.status === 'نشط'
                              ? AR.people.table.statusActive
                              : period.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section>
            <div className="flex items-center gap-2 mb-2.5">
              <FileText className="w-4 h-4 text-[#14476B]" />
              <h3 className="text-sm font-bold text-slate-900">
                {AR.historyModal.appsHeading} ({sortedApps.length})
              </h3>
            </div>

            {sortedApps.length === 0 ? (
              <div className="p-3 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-md">
                {AR.historyModal.noApps}
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-xs text-right">
                  <thead className="bg-slate-100 border-b border-slate-200 text-slate-700">
                    <tr>
                      <th className="px-3 py-2 font-semibold">{AR.historyModal.colAppNumber}</th>
                      <th className="px-3 py-2 font-semibold">{AR.historyModal.colRegDate}</th>
                      <th className="px-3 py-2 font-semibold">{AR.historyModal.colStatus}</th>
                      <th className="px-3 py-2 font-semibold">{AR.historyModal.colDeptJob}</th>
                      <th className="px-3 py-2 font-semibold">{AR.historyModal.colApprovalDate}</th>
                      <th className="px-3 py-2 font-semibold">{AR.historyModal.colNotes}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {sortedApps.map((app) => (
                      <tr key={app.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-mono tabular-nums font-bold text-[#14476B]">
                          {app.applicationNumber}
                        </td>
                        <td className="px-3 py-2 tabular-nums text-slate-700">
                          {app.registrationDate}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded border ${getAppStatusBadgeClass(
                              app.status
                            )}`}
                          >
                            {app.status}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-800">
                          {app.department || app.jobTitle
                            ? `${app.department || AR.common.dash} / ${app.jobTitle || AR.common.dash}`
                            : AR.common.dash}
                        </td>
                        <td className="px-3 py-2 tabular-nums text-slate-700">
                          {app.approvalDate || AR.common.dash}
                        </td>
                        <td className="px-3 py-2 text-slate-600 max-w-xs">
                          {app.rehireExceptionNote && (
                            <div className="flex items-center gap-1 text-red-700 font-medium mb-0.5">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {AR.historyModal.exceptionPrefix} {app.rehireExceptionNote}
                              </span>
                            </div>
                          )}
                          {app.applicantNotes || app.managerNotes || AR.common.dash}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100 transition-colors"
          >
            {AR.common.close}
          </button>
        </div>
      </div>
    </div>
  );
};

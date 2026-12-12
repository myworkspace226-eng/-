import React, { useMemo, useState } from 'react';
import { Search, Shield } from 'lucide-react';
import { PrintexDatabase } from '../types/hr';
import { getTrashedEntityIdSet } from '../services/hrOperations';
import { formatDateTimeArabic } from '../utils/validation';
import { displayStatus } from '../utils/printFormatters';
import { AR } from '../strings/ar';

interface AuditLogScreenProps {
  db: PrintexDatabase;
}

export const AuditLogScreen: React.FC<AuditLogScreenProps> = ({ db }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [fieldFilter, setFieldFilter] = useState('all');

  const uniqueFields = useMemo(() => {
    const set = new Set<string>();
    for (const log of db.auditLogs) {
      if (log.fieldName) set.add(log.fieldName);
    }
    return Array.from(set);
  }, [db.auditLogs]);

  const trashedEntityIds = useMemo(() => getTrashedEntityIdSet(db), [db]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...db.auditLogs]
      .filter((log) => {
        if (fieldFilter !== 'all' && log.fieldName !== fieldFilter) return false;
        if (!q) return true;
        return (
          log.entityLabel.toLowerCase().includes(q) ||
          log.fieldName.toLowerCase().includes(q) ||
          log.oldValue.toLowerCase().includes(q) ||
          log.newValue.toLowerCase().includes(q) ||
          displayStatus(log.oldValue).toLowerCase().includes(q) ||
          displayStatus(log.newValue).toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.changedAt || '').localeCompare(a.changedAt || ''));
  }, [db.auditLogs, searchQuery, fieldFilter]);

  return (
    <div className="space-y-4 max-w-6xl">
      <section className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
        <div className="flex items-start gap-2.5">
          <Shield className="w-4 h-4 text-[#14476B] shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-bold text-slate-900">{AR.auditLog.title}</h2>
            <p className="text-xs text-slate-500 mt-0.5">{AR.auditLog.subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={AR.auditLog.searchPlaceholder}
              className="w-full pr-9 pl-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
            />
          </div>

          <select
            value={fieldFilter}
            onChange={(e) => setFieldFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
          >
            <option value="all">{AR.auditLog.fieldFilterAll}</option>
            {uniqueFields.map((field) => (
              <option key={field} value={field}>
                {field}
              </option>
            ))}
          </select>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        {filteredLogs.length === 0 ? (
          <div className="p-8 text-center space-y-1.5">
            <div className="text-sm font-bold text-slate-800">
              {AR.auditLog.emptyTitle}
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {AR.auditLog.emptyHint}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-100 border-b border-slate-200 text-slate-700">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold w-36">
                    {AR.auditLog.colTimestamp}
                  </th>
                  <th className="px-3.5 py-2.5 font-semibold">
                    {AR.auditLog.colRecord}
                  </th>
                  <th className="px-3.5 py-2.5 font-semibold w-40">
                    {AR.auditLog.colField}
                  </th>
                  <th className="px-3.5 py-2.5 font-semibold">
                    {AR.auditLog.colOldValue}
                  </th>
                  <th className="px-3.5 py-2.5 font-semibold">
                    {AR.auditLog.colNewValue}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="px-3.5 py-2 font-mono tabular-nums ltr-field text-right text-slate-600">
                      {formatDateTimeArabic(log.changedAt)}
                    </td>
                    <td className="px-3.5 py-2 font-semibold text-slate-900">
                      <span>{log.entityLabel}</span>
                      {trashedEntityIds.has(log.entityId) && (
                        <span
                          title={AR.auditLog.trashedBadgeTooltip}
                          className="inline-block mr-1.5 px-1.5 py-0.5 text-[10px] font-mono font-bold bg-red-50 text-red-700 border border-red-200 rounded"
                        >
                          #
                        </span>
                      )}
                    </td>
                    <td className="px-3.5 py-2">
                      <span className="inline-block px-2 py-0.5 bg-slate-100 border border-slate-200 rounded font-medium text-slate-800">
                        {log.fieldName}
                      </span>
                    </td>
                    <td className="px-3.5 py-2 text-slate-600">
                      {displayStatus(log.oldValue)}
                    </td>
                    <td className="px-3.5 py-2 font-semibold text-[#14476B]">
                      {displayStatus(log.newValue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

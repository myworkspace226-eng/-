import React from 'react';
import { ReportPrintPayload } from '../../types/hr';
import { DEFAULT_LETTERHEAD, safePrintText } from '../../utils/printFormatters';
import { ReportCharts } from './ReportCharts';
import { AR } from '../../strings/ar';

interface ReportPrintTemplateProps {
  payload: ReportPrintPayload;
  onPersonClick?: (personIndex: number) => void;
  children?: React.ReactNode;
}

function kpiCardToneClass(tone?: 'default' | 'navy' | 'green' | 'amber' | 'red'): string {
  switch (tone) {
    case 'navy':
      return 'border-sky-200 bg-sky-50/70';
    case 'green':
      return 'border-emerald-200 bg-emerald-50/70';
    case 'amber':
      return 'border-amber-200 bg-amber-50/70';
    case 'red':
      return 'border-red-200 bg-red-50/70';
    default:
      return 'border-slate-200 bg-slate-50';
  }
}

function tableBadgeClass(tone?: 'green' | 'red' | 'amber' | 'navy' | 'gray'): string {
  switch (tone) {
    case 'green':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'red':
      return 'bg-red-50 text-red-800 border-red-200';
    case 'amber':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'navy':
      return 'bg-sky-50 text-[#14476B] border-sky-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export const ReportPrintTemplate: React.FC<ReportPrintTemplateProps> = ({
  payload,
  children,
}) => {
  const lh = {
    ...DEFAULT_LETTERHEAD,
    ...(payload.letterhead || {}),
  };

  return (
    <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
      {/* Unified Official Report Header */}
      <header className="space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-2.5 border-b-2 border-[#14476B]">
          <div className="shrink-0">
            <img
              src={lh.logoPath || DEFAULT_LETTERHEAD.logoPath}
              alt="PRINTEX Logo"
              className="h-12 w-auto max-w-[160px] object-contain"
            />
          </div>

          <div className="text-left text-xs text-slate-700 space-y-0.5">
            <div dir="ltr" className="ltr-field font-bold text-sm text-[#14476B]">
              {safePrintText(lh.nameEn)}
            </div>
            <div className="font-bold text-sm text-slate-900">
              {safePrintText(lh.nameAr)}
            </div>
            <div className="text-[11px] text-slate-600">
              {safePrintText(lh.addressAr)}
            </div>
            <div dir="ltr" className="ltr-field text-[11px] text-slate-600 tabular-nums">
              {safePrintText(lh.phoneLine)} | {safePrintText(lh.email)}
            </div>
          </div>
        </div>

        <div className="pb-2 border-b border-[#14476B]/60 text-center space-y-1">
          <h3 className="text-base font-bold text-[#14476B]">{payload.title}</h3>
          <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] text-slate-600 tabular-nums">
            <span>
              {AR.reports.periodRangeLabel} {payload.fromDate || AR.common.dash}{' '}
              {AR.reports.periodToLabel} {payload.toDate || AR.common.dash}
            </span>
            <span aria-hidden="true">|</span>
            <span>
              {AR.reports.issuedAtLabel} {payload.generatedAt}
            </span>
            {payload.filterSummary && (
              <>
                <span aria-hidden="true">|</span>
                <span>{payload.filterSummary}</span>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Formula / Notices */}
      {payload.formulaText && (
        <div className="p-2.5 bg-sky-50 border border-sky-200 rounded text-xs text-sky-950">
          <strong className="ml-1">{AR.reports.turnover.formulaTitle}</strong>
          <span>{payload.formulaText}</span>
        </div>
      )}

      {payload.notices.map((notice, idx) => (
        <div
          key={idx}
          className="p-2.5 bg-amber-50 border border-amber-300 rounded text-xs text-amber-950"
        >
          {notice}
        </div>
      ))}

      {/* 3–4 KPI Cards */}
      {payload.kpis.length > 0 && (
        <div
          className={`grid gap-2.5 text-xs ${
            payload.kpis.length === 3
              ? 'grid-cols-1 sm:grid-cols-3'
              : 'grid-cols-2 sm:grid-cols-4'
          }`}
        >
          {payload.kpis.map((kpi, idx) => (
            <div
              key={idx}
              className={`p-3 border rounded ${kpiCardToneClass(kpi.tone)}`}
            >
              <div className="text-slate-600">{kpi.label}</div>
              <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                {kpi.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Optional Pure-CSS Chart */}
      {payload.chart && <ReportCharts chart={payload.chart} />}

      {/* Custom Interactive Body or Standardized Table Sections */}
      {children ? (
        children
      ) : payload.tables.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded">
          {payload.emptyMessage || AR.reports.noDataInPeriod}
        </div>
      ) : (
        <div className="space-y-4">
          {payload.tables.map((sec, sIdx) => (
            <div key={sIdx} className="space-y-1.5">
              {sec.sectionTitle && (
                <div className="px-3 py-1.5 bg-sky-50 border border-sky-200 rounded flex items-center justify-between text-xs font-bold text-[#14476B]">
                  <span>{sec.sectionTitle}</span>
                  {sec.sectionCountLabel && (
                    <span className="tabular-nums">{sec.sectionCountLabel}</span>
                  )}
                </div>
              )}

              <div className="overflow-x-auto border border-slate-300 rounded">
                <table className="w-full text-xs text-right">
                  <thead className="bg-[#14476B] text-white">
                    <tr>
                      {sec.headers.map((h, hIdx) => (
                        <th key={hIdx} className="px-3 py-2 font-bold whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {sec.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="even:bg-slate-50/70 hover:bg-sky-50/40">
                        {row.cells.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className={`px-3 py-2 tabular-nums ${
                              cell.mono ? 'font-mono' : ''
                            } ${cell.bold ? 'font-bold text-[#14476B]' : 'text-slate-800'}`}
                          >
                            {cell.badgeTone ? (
                              <span
                                className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded border ${tableBadgeClass(
                                  cell.badgeTone
                                )}`}
                              >
                                {cell.text}
                              </span>
                            ) : cell.ltr ? (
                              <span dir="ltr" className="ltr-field inline-block">
                                {cell.text}
                              </span>
                            ) : (
                              cell.text
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Footer Approval / Internal-Only Notice */}
      {payload.footerMode === 'approvals' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
          <div className="border border-slate-300 rounded p-3 space-y-4 bg-slate-50/40">
            <div className="text-xs font-bold text-[#14476B]">
              {AR.reports.footer.hrManagerApproval}
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-600">
              <span>التوقيع: ..........................</span>
              <span>{AR.reports.footer.approvalDateLabel} .... / .... / ......</span>
            </div>
          </div>
          <div className="border border-slate-300 rounded p-3 space-y-4 bg-slate-50/40">
            <div className="text-xs font-bold text-[#14476B]">
              {AR.reports.footer.gmApproval}
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-600">
              <span>التوقيع: ..........................</span>
              <span>{AR.reports.footer.approvalDateLabel} .... / .... / ......</span>
            </div>
          </div>
        </div>
      )}

      {payload.footerMode === 'internalOnly' && (
        <div className="p-2.5 bg-red-50 border border-red-300 rounded text-center text-xs font-bold text-red-800">
          {AR.reports.footer.internalOnlyNotice}
        </div>
      )}

      <footer className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>{AR.reports.footer.createdBy}</span>
        <span>{AR.reports.footer.confidential}</span>
      </footer>
    </div>
  );
};

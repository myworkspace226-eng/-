import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  FileDown,
  FileSpreadsheet,
  Filter,
  Printer,
} from 'lucide-react';
import {
  NationalityType,
  PrintexDatabase,
  ReportPrintKpi,
  ReportPrintPayload,
  ReportPrintTableSection,
} from '../types/hr';
import {
  computeMissingFilesReport,
  computeReportChartsData,
  computeReportsData,
} from '../services/hrOperations';
import { importService } from '../services/importService';
import { storageService } from '../services/storageService';
import {
  buildReportPdfFileName,
  DEFAULT_LETTERHEAD,
  displayStatus,
  formatDateTimeDDMMYYYYHHMM,
  getPresetDateRange,
  ReportDatePreset,
} from '../utils/printFormatters';
import { ReportPrintTemplate } from './reports/ReportPrintTemplate';
import { religionBase } from '../utils/validation';
import { AR } from '../strings/ar';

interface ReportsScreenProps {
  db: PrintexDatabase;
  isReadOnly?: boolean;
  onOpenPersonProfile?: (personId: string) => void;
}

type ActiveReportTab =
  | 'newHires'
  | 'leavers'
  | 'turnover'
  | 'returning'
  | 'missingSalary'
  | 'byReligion'
  | 'missingFiles';

function exportSheetsToExcel(
  sheets: Array<{ name: string; rows: Array<Record<string, string | number>> }>,
  fileName: string
) {
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const ws =
      sheet.rows.length > 0
        ? XLSX.utils.json_to_sheet(sheet.rows)
        : XLSX.utils.aoa_to_sheet([[AR.reports.noDataInPeriod]]);
    ws['!views'] = [{ rightToLeft: true }];
    const keys = sheet.rows.length > 0 ? Object.keys(sheet.rows[0]) : [];
    if (keys.length > 0) {
      ws['!cols'] = keys.map((k) => {
        const maxVal = Math.max(
          k.length,
          ...sheet.rows.map((r) => String(r[k] ?? '').length)
        );
        return { wch: Math.min(40, Math.max(12, maxVal + 4)) };
      });
    }
    XLSX.utils.book_append_sheet(wb, ws, sheet.name.slice(0, 31));
  }
  XLSX.writeFile(wb, fileName);
}

export const ReportsScreen: React.FC<ReportsScreenProps> = ({
  db,
  isReadOnly = false,
  onOpenPersonProfile,
}) => {
  const initialRange = useMemo(() => getPresetDateRange('currentMonth'), []);
  const [preset, setPreset] = useState<ReportDatePreset>('currentMonth');
  const [fromDate, setFromDate] = useState(initialRange.fromDate);
  const [toDate, setToDate] = useState(initialRange.toDate);

  const [religion, setReligion] = useState<string>('all');
  const [gender, setGender] = useState<string>('all');
  const [category, setCategory] = useState<string>('all');
  const [department, setDepartment] = useState<string>('all');
  const [station, setStation] = useState<string>('all');
  const [nationality, setNationality] = useState<'all' | NationalityType>('all');
  const [returning, setReturning] = useState<'all' | 'returning' | 'new'>('all');

  const [activeTab, setActiveTab] = useState<ActiveReportTab>('newHires');
  const [busyAction, setBusyAction] = useState<
    'print' | 'pdf' | 'export-workers' | null
  >(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleSelectPreset = (nextPreset: ReportDatePreset) => {
    setPreset(nextPreset);
    if (nextPreset !== 'custom') {
      const range = getPresetDateRange(nextPreset);
      setFromDate(range.fromDate);
      setToDate(range.toDate);
    }
  };

  const query = useMemo(
    () => ({
      fromDate,
      toDate,
      religion,
      gender,
      category,
      department,
      station,
      nationality,
      returning,
    }),
    [
      fromDate,
      toDate,
      religion,
      gender,
      category,
      department,
      station,
      nationality,
      returning,
    ]
  );

  const reports = useMemo(() => computeReportsData(db, query), [db, query]);
  const missingFiles = useMemo(() => computeMissingFilesReport(db, query), [db, query]);
  const chartsBundle = useMemo(
    () => computeReportChartsData(db, query, reports),
    [db, query, reports]
  );

  const dualNewHiresSeries = useMemo(() => {
    const bucketMap = new Map<string, { newCount: number; returnCount: number }>();

    const fromMatch = /^(\d{4})-(\d{2})/.exec((fromDate || '').trim());
    const toMatch = /^(\d{4})-(\d{2})/.exec((toDate || '').trim());
    if (fromMatch && toMatch) {
      let y = Number(fromMatch[1]);
      let m = Number(fromMatch[2]);
      const endY = Number(toMatch[1]);
      const endM = Number(toMatch[2]);
      let guard = 0;
      while ((y < endY || (y === endY && m <= endM)) && guard < 24) {
        bucketMap.set(`${y}-${String(m).padStart(2, '0')}`, {
          newCount: 0,
          returnCount: 0,
        });
        m += 1;
        if (m > 12) {
          m = 1;
          y += 1;
        }
        guard += 1;
      }
    }

    for (const hire of reports.newHires) {
      const ym = (hire.actualStartDate || '').slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(ym)) continue;
      if (!bucketMap.has(ym)) {
        if (bucketMap.size >= 24) continue;
        bucketMap.set(ym, { newCount: 0, returnCount: 0 });
      }
      const entry = bucketMap.get(ym)!;
      if (hire.isReturning) {
        entry.returnCount += 1;
      } else {
        entry.newCount += 1;
      }
    }

    return Array.from(bucketMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([ym, counts]) => ({
        key: ym,
        label: `${ym.slice(5, 7)}/${ym.slice(2, 4)}`,
        newCount: counts.newCount,
        returnCount: counts.returnCount,
      }));
  }, [fromDate, toDate, reports.newHires]);

  const filterSummary = useMemo(() => {
    const parts: string[] = [];
    if (religion !== 'all') parts.push(`${AR.reports.filters.religion}: ${religion}`);
    if (gender !== 'all') parts.push(`${AR.reports.filters.gender}: ${gender}`);
    if (category !== 'all') parts.push(`${AR.reports.filters.category}: ${category}`);
    if (department !== 'all') parts.push(`${AR.reports.filters.department}: ${department}`);
    if (station !== 'all') parts.push(`${AR.reports.filters.station}: ${station}`);
    if (nationality !== 'all') {
      parts.push(
        `${AR.reports.filters.nationality}: ${
          nationality === 'egyptian'
            ? AR.reports.filters.egyptian
            : AR.reports.filters.foreign
        }`
      );
    }
    if (returning !== 'all') {
      parts.push(
        `${AR.reports.filters.returningOnly}: ${
          returning === 'returning'
            ? AR.reports.filters.returningYes
            : AR.reports.filters.returningNo
        }`
      );
    }
    return parts.length > 0
      ? `${AR.reports.filtersSummaryLabel} ${parts.join(' | ')}`
      : `${AR.reports.filtersSummaryLabel} ${AR.reports.filtersNone}`;
  }, [religion, gender, category, department, station, nationality, returning]);

  const currentReportPayload = useMemo<ReportPrintPayload>(() => {
    const letterhead = {
      ...DEFAULT_LETTERHEAD,
      ...(db.settings.letterhead || {}),
    };
    const generatedAt = formatDateTimeDDMMYYYYHHMM();
    const c = AR.reports.columns;

    switch (activeTab) {
      case 'newHires': {
        const firstTime = reports.newHires.length - reports.returningHiresCount;
        const kpis: ReportPrintKpi[] = [
          {
            label: AR.reports.kpis.newHiresOnly,
            value: firstTime,
            tone: 'green',
          },
          {
            label: AR.reports.kpis.returningHiresCard,
            value: reports.returningHiresCount,
            tone: 'amber',
          },
          {
            label: AR.reports.kpis.totalHiresCard,
            value: reports.newHires.length,
            tone: 'navy',
          },
        ];
        const tables: ReportPrintTableSection[] =
          reports.newHires.length === 0
            ? []
            : [
                {
                  headers: [
                    c.code,
                    c.name,
                    c.identity,
                    c.startDate,
                    c.department,
                    c.jobTitle,
                    c.category,
                    c.religion,
                    c.hireType,
                    c.previousPeriodsCount,
                  ],
                  rows: reports.newHires.map((r) => ({
                    cells: [
                      { text: String(r.employeeCode), mono: true, bold: true },
                      { text: r.fullNameAr, bold: true },
                      { text: r.identityDisplay, mono: true, ltr: true },
                      { text: r.actualStartDate },
                      { text: r.department || AR.common.dash },
                      { text: r.jobTitle || AR.common.dash },
                      { text: r.category || AR.common.dash },
                      { text: r.religion || AR.common.dash },
                      {
                        text: r.isReturning
                          ? AR.reports.charts.dualReturnLabel
                          : AR.reports.charts.dualNewLabel,
                        badgeTone: r.isReturning ? 'amber' : 'green',
                      },
                      {
                        text: String(r.previousPeriodsCount),
                        mono: true,
                      },
                    ],
                  })),
                },
              ];

        return {
          reportKey: 'newHires',
          title: AR.reports.tabs.newHires,
          fromDate,
          toDate,
          generatedAt,
          filterSummary,
          letterhead,
          notices: [],
          kpis,
          chart: undefined,
          tables,
          footerMode: 'approvals',
          suggestedFileName: buildReportPdfFileName('التعيينات-الجديدة', fromDate, toDate),
        };
      }

      case 'leavers': {
        const topGroup = reports.leaversByReason[0];
        const kpis: ReportPrintKpi[] = [
          {
            label: AR.reports.summaryLabels.totalLeavers.replace(':', ''),
            value: reports.leavers.length,
            tone: 'red',
          },
          {
            label: AR.reports.kpis.topExitReason,
            value: topGroup?.reason || AR.common.dash,
          },
          {
            label: AR.reports.kpis.topExitShare,
            value: topGroup ? `${topGroup.percentage}%` : AR.common.dash,
            tone: 'amber',
          },
          {
            label: AR.reports.kpis.exitReasonsCount,
            value: reports.leaversByReason.length,
          },
        ];
        const tables: ReportPrintTableSection[] = reports.leaversByReason.map((g) => ({
          sectionTitle: g.reason,
          sectionCountLabel: `${g.count} (${g.percentage}%)`,
          headers: [
            c.code,
            c.name,
            c.identity,
            c.endDate,
            c.department,
            c.jobTitle,
            c.exitNote,
          ],
          rows: g.rows.map((r) => ({
            cells: [
              { text: String(r.employeeCode), mono: true, bold: true },
              { text: r.fullNameAr, bold: true },
              { text: r.identityDisplay, mono: true, ltr: true },
              { text: r.endDate },
              { text: r.department || AR.common.dash },
              { text: r.jobTitle || AR.common.dash },
              { text: r.exitNote || AR.common.dash },
            ],
          })),
        }));

        return {
          reportKey: 'leavers',
          title: AR.reports.tabs.leavers,
          fromDate,
          toDate,
          generatedAt,
          filterSummary,
          letterhead,
          notices: [],
          kpis,
          chart: chartsBundle.leaversChart,
          tables,
          footerMode: 'approvals',
          suggestedFileName: buildReportPdfFileName('المغادرون', fromDate, toDate),
        };
      }

      case 'turnover': {
        const t = reports.turnover;
        const notices: string[] = [];
        if (!t.hasBaseDate) notices.push(AR.reports.turnover.baseDateMissingNotice);
        if (t.rangeStartsBeforeBaseDate) notices.push(AR.reports.turnover.beforeBaseDateNotice);

        const rateTone: ReportPrintKpi['tone'] =
          t.turnoverRatePercent < 1.5
            ? 'green'
            : t.turnoverRatePercent <= 3
              ? 'amber'
              : 'red';

        const kpis: ReportPrintKpi[] = [
          { label: AR.reports.turnover.startCountLabel, value: t.startCount },
          {
            label: AR.reports.turnover.hiresInRangeLabel,
            value: `+${t.hiresInRange}`,
            tone: 'green',
          },
          {
            label: AR.reports.turnover.leaversInRangeLabel,
            value: `−${t.leaversInRange}`,
            tone: 'red',
          },
          {
            label: AR.reports.turnover.rateLabel,
            value: `${t.turnoverRatePercent}%`,
            tone: rateTone,
          },
        ];

        const tables: ReportPrintTableSection[] = [
          {
            headers: ['البند', 'القيمة'],
            rows: [
              {
                cells: [
                  { text: AR.reports.turnover.baseHeadcountLabel },
                  { text: String(t.initialHeadcount), bold: true },
                ],
              },
              {
                cells: [
                  { text: AR.reports.turnover.baseDateLabel },
                  { text: t.baseDate || AR.common.dash },
                ],
              },
              {
                cells: [
                  { text: AR.reports.turnover.startCountLabel },
                  { text: String(t.startCount), bold: true },
                ],
              },
              {
                cells: [
                  { text: AR.reports.turnover.hiresInRangeLabel },
                  { text: `+${t.hiresInRange}`, badgeTone: 'green' },
                ],
              },
              {
                cells: [
                  { text: AR.reports.turnover.leaversInRangeLabel },
                  { text: `−${t.leaversInRange}`, badgeTone: 'red' },
                ],
              },
              {
                cells: [
                  { text: AR.reports.turnover.endCountLabel },
                  { text: String(t.endCount), bold: true },
                ],
              },
              {
                cells: [
                  { text: AR.reports.turnover.avgCountLabel },
                  { text: String(t.averageCount), bold: true },
                ],
              },
              {
                cells: [
                  { text: AR.reports.turnover.rateLabel, bold: true },
                  { text: `${t.turnoverRatePercent}%`, badgeTone: rateTone },
                ],
              },
            ],
          },
        ];

        return {
          reportKey: 'turnover',
          title: AR.reports.tabs.turnover,
          fromDate,
          toDate,
          generatedAt,
          filterSummary,
          letterhead,
          formulaText: AR.reports.turnover.formulaText,
          notices,
          kpis,
          chart: chartsBundle.turnoverChart,
          tables,
          footerMode: 'approvals',
          suggestedFileName: buildReportPdfFileName('معدل-الدوران', fromDate, toDate),
        };
      }

      case 'returning': {
        const activeCount = reports.workedMoreThanOnce.filter(
          (r) => r.hasActivePeriod
        ).length;
        const totalPeriods = reports.workedMoreThanOnce.reduce(
          (acc, r) => acc + r.periodsCount,
          0
        );
        const maxPeriods = reports.workedMoreThanOnce.reduce(
          (m, r) => Math.max(m, r.periodsCount),
          0
        );
        const kpis: ReportPrintKpi[] = [
          {
            label: AR.reports.summaryLabels.totalReturningWorkers.replace(':', ''),
            value: reports.workedMoreThanOnce.length,
            tone: 'navy',
          },
          { label: AR.reports.kpis.activeNow, value: activeCount, tone: 'green' },
          { label: AR.reports.kpis.totalPeriods, value: totalPeriods },
          { label: AR.reports.kpis.maxPeriods, value: maxPeriods },
        ];
        const tables: ReportPrintTableSection[] =
          reports.workedMoreThanOnce.length === 0
            ? []
            : [
                {
                  headers: [
                    c.name,
                    c.identity,
                    c.periodsCount,
                    c.codes,
                    c.department,
                    c.status,
                  ],
                  rows: reports.workedMoreThanOnce.map((r) => ({
                    cells: [
                      { text: r.fullNameAr, bold: true },
                      { text: r.identityDisplay, mono: true, ltr: true },
                      { text: String(r.periodsCount), bold: true },
                      { text: r.codesLabel, mono: true },
                      { text: r.department || AR.common.dash },
                      {
                        text: r.hasActivePeriod ? AR.people.table.statusActive : 'سابق',
                        badgeTone: r.hasActivePeriod ? 'green' : 'gray',
                      },
                    ],
                  })),
                },
              ];

        return {
          reportKey: 'returning',
          title: AR.reports.tabs.returning,
          fromDate,
          toDate,
          generatedAt,
          filterSummary,
          letterhead,
          notices: [],
          kpis,
          tables,
          footerMode: 'standard',
          suggestedFileName: buildReportPdfFileName('العائدون', fromDate, toDate),
        };
      }

      case 'missingSalary': {
        const startedCount = reports.missingSalary.filter(
          (r) => r.status === 'باشر'
        ).length;
        const approvedCount = reports.missingSalary.length - startedCount;
        const kpis: ReportPrintKpi[] = [
          {
            label: AR.reports.summaryLabels.totalMissingSalary.replace(':', ''),
            value: reports.missingSalary.length,
            tone: 'amber',
          },
          {
            label: AR.reports.kpis.startedMissingSalary,
            value: startedCount,
            tone: 'red',
          },
          { label: AR.reports.kpis.approvedWaitingSalary, value: approvedCount },
        ];
        const tables: ReportPrintTableSection[] =
          reports.missingSalary.length === 0
            ? []
            : [
                {
                  headers: [
                    c.appNumber,
                    c.code,
                    c.name,
                    c.identity,
                    c.status,
                    c.department,
                    c.jobTitle,
                    c.approvalDate,
                    c.startDate,
                  ],
                  rows: reports.missingSalary.map((r) => ({
                    cells: [
                      { text: r.applicationNumber, mono: true, bold: true },
                      {
                        text: r.employeeCode !== undefined ? String(r.employeeCode) : AR.common.dash,
                        mono: true,
                      },
                      { text: r.fullNameAr, bold: true },
                      { text: r.identityDisplay, mono: true, ltr: true },
                      { text: displayStatus(r.status), badgeTone: 'amber' },
                      { text: r.department || AR.common.dash },
                      { text: r.jobTitle || AR.common.dash },
                      { text: r.approvalDate || AR.common.dash },
                      { text: r.actualStartDate || AR.common.dash },
                    ],
                  })),
                },
              ];

        return {
          reportKey: 'missingSalary',
          title: AR.reports.tabs.missingSalary,
          fromDate,
          toDate,
          generatedAt,
          filterSummary,
          letterhead,
          notices: [],
          kpis,
          tables,
          footerMode: 'standard',
          suggestedFileName: buildReportPdfFileName('بدون-راتب', fromDate, toDate),
        };
      }

      case 'byReligion': {
        const muslimGroup = reports.hiresByReligion.find(
          (g) => religionBase(g.religion) === 'مسلم'
        );
        const otherCount = reports.newHires.length - (muslimGroup?.count || 0);
        const topReligion = reports.hiresByReligion[0]?.religion || AR.common.dash;
        const kpis: ReportPrintKpi[] = [
          {
            label: AR.reports.summaryLabels.totalHires.replace(':', ''),
            value: reports.newHires.length,
            tone: 'navy',
          },
          { label: AR.reports.kpis.topReligion, value: topReligion },
          { label: AR.reports.kpis.muslimCount, value: muslimGroup?.count || 0 },
          { label: AR.reports.kpis.otherReligionsCount, value: otherCount },
        ];
        const tables: ReportPrintTableSection[] =
          reports.hiresByReligion.length === 0
            ? []
            : [
                {
                  sectionTitle: 'ملخص التوزيع حسب الديانة',
                  headers: [c.religion, c.count, c.percentage],
                  rows: reports.hiresByReligion.map((g) => ({
                    cells: [
                      { text: g.religion, bold: true },
                      { text: String(g.count), bold: true },
                      { text: `${g.percentage}%` },
                    ],
                  })),
                },
                ...reports.hiresByReligion.map((g) => ({
                  sectionTitle: `${c.religion}: ${g.religion}`,
                  sectionCountLabel: `${g.count} (${g.percentage}%)`,
                  headers: [c.code, c.name, c.identity, c.startDate, c.department, c.jobTitle],
                  rows: g.hires.map((h) => ({
                    cells: [
                      { text: String(h.employeeCode), mono: true, bold: true },
                      { text: h.fullNameAr, bold: true },
                      { text: h.identityDisplay, mono: true, ltr: true },
                      { text: h.actualStartDate },
                      { text: h.department || AR.common.dash },
                      { text: h.jobTitle || AR.common.dash },
                    ],
                  })),
                })),
              ];

        return {
          reportKey: 'byReligion',
          title: AR.reports.tabs.byReligion,
          fromDate,
          toDate,
          generatedAt,
          filterSummary,
          letterhead,
          notices: [],
          kpis,
          tables,
          footerMode: 'internalOnly',
          suggestedFileName: buildReportPdfFileName('التعيينات-بالديانة', fromDate, toDate),
        };
      }

      case 'missingFiles': {
        const missingIdentity = missingFiles.filter((r) =>
          r.missingLabels.includes('الرقم القومي / الجواز')
        ).length;
        const missingStartDate = missingFiles.filter((r) =>
          r.missingLabels.includes('تاريخ بدء العمل')
        ).length;
        const totalMissingFields = missingFiles.reduce(
          (acc, r) => acc + r.missingCount,
          0
        );
        const kpis: ReportPrintKpi[] = [
          {
            label: AR.reports.summaryLabels.totalMissingFiles.replace(':', ''),
            value: missingFiles.length,
            tone: 'amber',
          },
          {
            label: AR.reports.kpis.missingIdentityCount,
            value: missingIdentity,
            tone: 'red',
          },
          { label: AR.reports.kpis.missingStartDateCount, value: missingStartDate },
          { label: AR.reports.kpis.totalMissingFields, value: totalMissingFields },
        ];
        const tables: ReportPrintTableSection[] =
          missingFiles.length === 0
            ? []
            : [
                {
                  headers: [
                    c.code,
                    c.name,
                    c.identity,
                    c.department,
                    c.jobTitle,
                    c.missingCount,
                    c.missingFields,
                  ],
                  rows: missingFiles.map((r) => ({
                    cells: [
                      {
                        text:
                          r.employeeCode !== undefined ? String(r.employeeCode) : AR.common.dash,
                        mono: true,
                        bold: true,
                      },
                      { text: r.fullNameAr, bold: true },
                      { text: r.identityDisplay, mono: true, ltr: true },
                      { text: r.department || AR.common.dash },
                      { text: r.jobTitle || AR.common.dash },
                      { text: String(r.missingCount), badgeTone: 'amber' },
                      { text: r.missingSummary },
                    ],
                  })),
                },
              ];

        return {
          reportKey: 'missingFiles',
          title: AR.reports.tabs.missingFiles,
          fromDate,
          toDate,
          generatedAt,
          filterSummary,
          letterhead,
          notices: [],
          kpis,
          tables,
          footerMode: 'standard',
          suggestedFileName: buildReportPdfFileName('الملفات-الناقصة', fromDate, toDate),
        };
      }
    }
  }, [
    activeTab,
    db.settings.letterhead,
    fromDate,
    toDate,
    filterSummary,
    reports,
    missingFiles,
    chartsBundle,
  ]);

  const dateTag = `${fromDate || 'start'}_${toDate || 'end'}`;

  const handleExportCurrentReport = () => {
    const c = AR.reports.columns;
    switch (activeTab) {
      case 'newHires': {
        const rows = reports.newHires.map((r) => ({
          [c.code]: r.employeeCode,
          [c.name]: r.fullNameAr,
          [c.identity]: r.identityDisplay,
          [c.startDate]: r.actualStartDate,
          [c.department]: r.department || AR.common.dash,
          [c.jobTitle]: r.jobTitle || AR.common.dash,
          [c.category]: r.category || AR.common.dash,
          [c.station]: r.station || AR.common.dash,
          [c.religion]: r.religion || AR.common.dash,
          [c.gender]: r.gender || AR.common.dash,
          [c.nationality]: r.nationalityLabel,
          [c.hireType]: r.isReturning
            ? AR.reports.charts.dualReturnLabel
            : AR.reports.charts.dualNewLabel,
          [c.previousPeriodsCount]: r.previousPeriodsCount,
        }));
        exportSheetsToExcel(
          [{ name: 'التعيينات الجديدة', rows }],
          `PRINTEX-التعيينات-الجديدة-${dateTag}.xlsx`
        );
        break;
      }
      case 'leavers': {
        const summaryRows = reports.leaversByReason.map((g) => ({
          [c.exitReason]: g.reason,
          [c.count]: g.count,
          [c.percentage]: `${g.percentage}%`,
        }));
        const detailRows = reports.leavers.map((r) => ({
          [c.code]: r.employeeCode,
          [c.name]: r.fullNameAr,
          [c.identity]: r.identityDisplay,
          [c.endDate]: r.endDate,
          [c.exitReason]: r.exitReason,
          [c.department]: r.department || AR.common.dash,
          [c.jobTitle]: r.jobTitle || AR.common.dash,
          [c.exitNote]: r.exitNote || AR.common.dash,
        }));
        exportSheetsToExcel(
          [
            { name: 'ملخص حسب السبب', rows: summaryRows },
            { name: 'تفاصيل المغادرين', rows: detailRows },
          ],
          `PRINTEX-المغادرون-${dateTag}.xlsx`
        );
        break;
      }
      case 'turnover': {
        const t = reports.turnover;
        const rows = [
          {
            'البند': AR.reports.turnover.baseHeadcountLabel,
            'القيمة': t.initialHeadcount,
          },
          {
            'البند': AR.reports.turnover.baseDateLabel,
            'القيمة': t.baseDate || AR.common.dash,
          },
          {
            'البند': AR.reports.turnover.startCountLabel,
            'القيمة': t.startCount,
          },
          {
            'البند': AR.reports.turnover.hiresInRangeLabel,
            'القيمة': t.hiresInRange,
          },
          {
            'البند': AR.reports.turnover.leaversInRangeLabel,
            'القيمة': t.leaversInRange,
          },
          {
            'البند': AR.reports.turnover.endCountLabel,
            'القيمة': t.endCount,
          },
          {
            'البند': AR.reports.turnover.avgCountLabel,
            'القيمة': t.averageCount,
          },
          {
            'البند': AR.reports.turnover.rateLabel,
            'القيمة': `${t.turnoverRatePercent}%`,
          },
        ];
        exportSheetsToExcel(
          [{ name: 'معدل الدوران', rows }],
          `PRINTEX-معدل-الدوران-${dateTag}.xlsx`
        );
        break;
      }
      case 'returning': {
        const rows = reports.workedMoreThanOnce.map((r) => ({
          [c.name]: r.fullNameAr,
          [c.identity]: r.identityDisplay,
          [c.periodsCount]: r.periodsCount,
          [c.codes]: r.codesLabel,
          [c.department]: r.department || AR.common.dash,
          [c.station]: r.station || AR.common.dash,
          [c.status]: r.hasActivePeriod
            ? AR.people.table.statusActive
            : AR.common.dash,
        }));
        exportSheetsToExcel(
          [{ name: 'من عملوا أكثر من مرة', rows }],
          `PRINTEX-العائدون-${dateTag}.xlsx`
        );
        break;
      }
      case 'missingSalary': {
        const rows = reports.missingSalary.map((r) => ({
          [c.appNumber]: r.applicationNumber,
          [c.code]: r.employeeCode ?? AR.common.dash,
          [c.name]: r.fullNameAr,
          [c.identity]: r.identityDisplay,
          [c.status]: displayStatus(r.status),
          [c.department]: r.department || AR.common.dash,
          [c.jobTitle]: r.jobTitle || AR.common.dash,
          [c.category]: r.category || AR.common.dash,
          [c.approvalDate]: r.approvalDate || AR.common.dash,
          [c.startDate]: r.actualStartDate || AR.common.dash,
        }));
        exportSheetsToExcel(
          [{ name: 'بدون راتب معتمد', rows }],
          `PRINTEX-بدون-راتب-${dateTag}.xlsx`
        );
        break;
      }
      case 'byReligion': {
        const summaryRows = reports.hiresByReligion.map((g) => ({
          [c.religion]: g.religion,
          [c.count]: g.count,
          [c.percentage]: `${g.percentage}%`,
        }));
        const detailRows = reports.newHires.map((r) => ({
          [c.religion]: r.religion || 'غير محدد',
          [c.code]: r.employeeCode,
          [c.name]: r.fullNameAr,
          [c.identity]: r.identityDisplay,
          [c.startDate]: r.actualStartDate,
          [c.department]: r.department || AR.common.dash,
        }));
        exportSheetsToExcel(
          [
            { name: 'توزيع الديانة', rows: summaryRows },
            { name: 'التعيينات التفصيلية', rows: detailRows },
          ],
          `PRINTEX-التعيينات-بالديانة-${dateTag}.xlsx`
        );
        break;
      }
      case 'missingFiles': {
        const rows = missingFiles.map((r) => ({
          [c.code]: r.employeeCode ?? AR.common.dash,
          [c.name]: r.fullNameAr,
          [c.identity]: r.identityDisplay,
          [c.department]: r.department || AR.common.dash,
          [c.jobTitle]: r.jobTitle || AR.common.dash,
          [c.missingCount]: r.missingCount,
          [c.missingFields]: r.missingSummary,
        }));
        exportSheetsToExcel(
          [{ name: 'الملفات الناقصة', rows }],
          `PRINTEX-الملفات-الناقصة-${dateTag}.xlsx`
        );
        break;
      }
    }
  };

  const handlePrintReport = async () => {
    setBusyAction('print');
    setActionMessage(null);
    setActionError(null);
    try {
      const res = await importService.printReport(currentReportPayload);
      if (res.status === 'printed') {
        setActionMessage(AR.reports.printedSuccess);
      } else if (res.status === 'busy' || res.status === 'error') {
        setActionError(res.message || AR.reports.printErrorFallback);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportPdf = async () => {
    setBusyAction('pdf');
    setActionMessage(null);
    setActionError(null);
    try {
      const res = await importService.exportReportPdf(currentReportPayload);
      if (res.status === 'saved') {
        setActionMessage(`${AR.reports.pdfSavedPrefix} ${res.filePath}`);
      } else if (res.status === 'busy' || res.status === 'error') {
        setActionError(res.message || AR.reports.printErrorFallback);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportActiveWorkers = async () => {
    setActionMessage(null);
    setActionError(null);
    if (isReadOnly) {
      setActionError(AR.reports.exportReadOnlyError);
      return;
    }
    setBusyAction('export-workers');
    try {
      const res = await storageService.exportActiveWorkersXlsx();
      if (res.status === 'saved') {
        setActionMessage(
          `${AR.reports.exportActiveWorkersSavedPrefix} ${res.filePath} (${res.rowCount} ${AR.reports.exportActiveWorkersRowsSuffix})`
        );
      } else if (res.status === 'error') {
        setActionError(res.message || AR.reports.exportReadOnlyError);
      }
    } catch (err) {
      setActionError(
        err instanceof Error && err.message
          ? err.message
          : AR.reports.exportReadOnlyError
      );
    } finally {
      setBusyAction(null);
    }
  };

  const tabs: Array<{ id: ActiveReportTab; label: string; badge: string | number }> = [
    {
      id: 'newHires',
      label: AR.reports.tabs.newHires,
      badge: reports.newHires.length,
    },
    {
      id: 'leavers',
      label: AR.reports.tabs.leavers,
      badge: reports.leavers.length,
    },
    {
      id: 'turnover',
      label: AR.reports.tabs.turnover,
      badge: `${reports.turnover.turnoverRatePercent}%`,
    },
    {
      id: 'returning',
      label: AR.reports.tabs.returning,
      badge: reports.workedMoreThanOnce.length,
    },
    {
      id: 'missingSalary',
      label: AR.reports.tabs.missingSalary,
      badge: reports.missingSalary.length,
    },
    {
      id: 'byReligion',
      label: AR.reports.tabs.byReligion,
      badge: reports.newHires.length,
    },
    {
      id: 'missingFiles',
      label: AR.reports.tabs.missingFiles,
      badge: missingFiles.length,
    },
  ];

  const renderPersonNameCell = (personId: string, fullNameAr: string) =>
    onOpenPersonProfile ? (
      <button
        type="button"
        onClick={() => onOpenPersonProfile(personId)}
        className="text-[#14476B] hover:underline text-right font-semibold"
      >
        {fullNameAr}
      </button>
    ) : (
      <span className="font-semibold text-slate-900">{fullNameAr}</span>
    );

  return (
    <div className="space-y-4 max-w-6xl">
      {/* Shared Date Presets & Multi-Filters */}
      <section className="bg-white border border-slate-200 rounded-md p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded">
            {(
              [
                { id: 'today', label: AR.reports.presets.today },
                { id: 'lastWeek', label: AR.reports.presets.lastWeek },
                { id: 'currentMonth', label: AR.reports.presets.currentMonth },
                { id: 'custom', label: AR.reports.presets.custom },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => handleSelectPreset(btn.id)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                  preset === btn.id
                    ? 'bg-white text-[#14476B] shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="inline-flex items-center gap-1.5 text-slate-700 font-semibold">
              <span>{AR.reports.filters.fromDate}:</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPreset('custom');
                }}
                className="px-2.5 py-1 border border-slate-300 rounded tabular-nums focus:outline-none focus:border-[#14476B]"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 text-slate-700 font-semibold">
              <span>{AR.reports.filters.toDate}:</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPreset('custom');
                }}
                className="px-2.5 py-1 border border-slate-300 rounded tabular-nums focus:outline-none focus:border-[#14476B]"
              />
            </label>
          </div>
        </div>

        {/* 7 Report Filters */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs">
          <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />

          <select
            aria-label={AR.reports.filters.religion}
            value={religion}
            onChange={(e) => setReligion(e.target.value)}
            className="px-2 py-1 bg-white border border-slate-300 rounded text-slate-800"
          >
            <option value="all">
              {AR.reports.filters.religion}: {AR.reports.filters.all}
            </option>
            {AR.hiring.religionOptions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>

          <select
            aria-label={AR.reports.filters.gender}
            value={gender}
            onChange={(e) => setGender(e.target.value)}
            className="px-2 py-1 bg-white border border-slate-300 rounded text-slate-800"
          >
            <option value="all">
              {AR.reports.filters.gender}: {AR.reports.filters.all}
            </option>
            {AR.hiring.genderOptions.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>

          <select
            aria-label={AR.reports.filters.category}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-2 py-1 bg-white border border-slate-300 rounded text-slate-800"
          >
            <option value="all">
              {AR.reports.filters.category}: {AR.reports.filters.all}
            </option>
            {AR.hiring.categoryOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label={AR.reports.filters.department}
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="px-2 py-1 bg-white border border-slate-300 rounded text-slate-800"
          >
            <option value="all">
              {AR.reports.filters.department}: {AR.reports.filters.all}
            </option>
            {db.settings.departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            aria-label={AR.reports.filters.station}
            value={station}
            onChange={(e) => setStation(e.target.value)}
            className="px-2 py-1 bg-white border border-slate-300 rounded text-slate-800"
          >
            <option value="all">
              {AR.reports.filters.station}: {AR.reports.filters.all}
            </option>
            {db.settings.stations.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            aria-label={AR.reports.filters.nationality}
            value={nationality}
            onChange={(e) =>
              setNationality(e.target.value as 'all' | NationalityType)
            }
            className="px-2 py-1 bg-white border border-slate-300 rounded text-slate-800"
          >
            <option value="all">
              {AR.reports.filters.nationality}: {AR.reports.filters.all}
            </option>
            <option value="egyptian">{AR.reports.filters.egyptian}</option>
            <option value="foreign">{AR.reports.filters.foreign}</option>
          </select>

          <select
            aria-label={AR.reports.filters.returningOnly}
            value={returning}
            onChange={(e) =>
              setReturning(e.target.value as 'all' | 'returning' | 'new')
            }
            className="px-2 py-1 bg-white border border-slate-300 rounded text-slate-800"
          >
            <option value="all">
              {AR.reports.filters.returningOnly}: {AR.reports.filters.all}
            </option>
            <option value="returning">{AR.reports.filters.returningYes}</option>
            <option value="new">{AR.reports.filters.returningNo}</option>
          </select>
        </div>
      </section>

      {/* Report Tabs + Excel / Print / PDF Actions */}
      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setActionMessage(null);
                  setActionError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded border transition-colors ${
                  activeTab === tab.id
                    ? 'bg-[#14476B] text-white border-[#14476B]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded text-[11px] tabular-nums ${
                    activeTab === tab.id
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {tab.badge}
                </span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handlePrintReport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] rounded transition-colors disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>
                {busyAction === 'print' ? AR.reports.preparingPrint : AR.reports.printButton}
              </span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#14476B] bg-white border border-[#14476B] hover:bg-sky-50 rounded transition-colors disabled:opacity-50"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>
                {busyAction === 'pdf' ? AR.reports.preparingPdf : AR.reports.savePdfButton}
              </span>
            </button>

            <button
              type="button"
              onClick={handleExportCurrentReport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{AR.reports.exportExcel}</span>
            </button>

            <button
              type="button"
              data-export-active-workers="true"
              disabled={isReadOnly || busyAction !== null}
              title={isReadOnly ? AR.reports.exportReadOnlyError : undefined}
              onClick={handleExportActiveWorkers}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-300 hover:bg-emerald-100 rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>
                {busyAction === 'export-workers'
                  ? AR.reports.exportingActiveWorkers
                  : AR.reports.exportActiveWorkersExcel}
              </span>
            </button>
          </div>
        </div>

        {(actionMessage || actionError) && (
          <div className="px-4 pt-3">
            {actionMessage && (
              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded flex items-center gap-2 text-xs text-emerald-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span className="break-all">{actionMessage}</span>
              </div>
            )}
            {actionError && (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded flex items-center gap-2 text-xs text-red-900">
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                <span>{actionError}</span>
              </div>
            )}
          </div>
        )}

        {/* Report Body inside Unified Official Visual Template */}
        <div className="p-4">
          <ReportPrintTemplate payload={currentReportPayload}>
            {/* أ. التعيينات الجديدة */}
            {activeTab === 'newHires' && (
              <div className="space-y-4">
                {/* Inline Hiring Kind Quick Filter */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded text-xs">
                    {(
                      [
                        { id: 'all', label: AR.reports.filters.all },
                        { id: 'new', label: AR.reports.filters.returningNo },
                        { id: 'returning', label: AR.reports.filters.returningYes },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setReturning(opt.id)}
                        className={`px-3 py-1 rounded font-semibold transition-colors ${
                          returning === opt.id
                            ? 'bg-[#14476B] text-white'
                            : 'text-slate-700 hover:bg-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Dual-Bar Monthly Chart: جديد vs عودة */}
                {dualNewHiresSeries.length > 0 && reports.newHires.length > 0 && (
                  <section className="border border-slate-200 rounded-md p-3.5 bg-white space-y-2.5 print-avoid-break">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-bold text-[#14476B]">
                        {AR.reports.charts.dualNewHiresTitle}
                      </h4>
                      <div className="flex items-center gap-3 text-[11px] font-semibold">
                        <span className="inline-flex items-center gap-1.5 text-emerald-800">
                          <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
                          <span>{AR.reports.charts.dualNewLabel}</span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-amber-800">
                          <span className="w-2.5 h-2.5 rounded-xs bg-amber-600 inline-block" />
                          <span>{AR.reports.charts.dualReturnLabel}</span>
                        </span>
                      </div>
                    </div>

                    {(() => {
                      const maxVal = Math.max(
                        1,
                        ...dualNewHiresSeries.flatMap((pt) => [
                          pt.newCount,
                          pt.returnCount,
                        ])
                      );
                      return (
                        <div className="h-36 pt-5 border-b border-slate-300 flex items-end gap-2">
                          {dualNewHiresSeries.map((pt) => {
                            const newPct =
                              pt.newCount <= 0
                                ? 2
                                : Math.max(
                                    6,
                                    Math.min(100, Math.round((pt.newCount / maxVal) * 100))
                                  );
                            const retPct =
                              pt.returnCount <= 0
                                ? 2
                                : Math.max(
                                    6,
                                    Math.min(100, Math.round((pt.returnCount / maxVal) * 100))
                                  );
                            return (
                              <div
                                key={pt.key}
                                className="flex-1 min-w-0 h-full flex flex-col items-center justify-end"
                                title={`${pt.label}: ${AR.reports.charts.dualNewLabel} ${pt.newCount} / ${AR.reports.charts.dualReturnLabel} ${pt.returnCount}`}
                              >
                                <div className="w-full max-w-[44px] h-28 flex items-end justify-center gap-1">
                                  <div className="flex-1 h-full flex flex-col items-center justify-end">
                                    <span className="text-[10px] font-bold tabular-nums text-emerald-800 mb-0.5">
                                      {pt.newCount}
                                    </span>
                                    <div
                                      className="w-full rounded-t-xs bg-emerald-600"
                                      style={{ height: `${newPct}%` }}
                                    />
                                  </div>
                                  <div className="flex-1 h-full flex flex-col items-center justify-end">
                                    <span className="text-[10px] font-bold tabular-nums text-amber-800 mb-0.5">
                                      {pt.returnCount}
                                    </span>
                                    <div
                                      className="w-full rounded-t-xs bg-amber-600"
                                      style={{ height: `${retPct}%` }}
                                    />
                                  </div>
                                </div>
                                <div className="text-[10px] text-slate-600 tabular-nums mt-1 truncate max-w-full">
                                  {pt.label}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </section>
                )}

                {reports.newHires.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded">
                    {AR.reports.noDataInPeriod}
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-slate-300 rounded">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-[#14476B] text-white">
                        <tr>
                          <th className="px-3 py-2 font-bold">{AR.reports.columns.code}</th>
                          <th className="px-3 py-2 font-bold">{AR.reports.columns.name}</th>
                          <th className="px-3 py-2 font-bold">{AR.reports.columns.identity}</th>
                          <th className="px-3 py-2 font-bold">{AR.reports.columns.startDate}</th>
                          <th className="px-3 py-2 font-bold">{AR.reports.columns.department}</th>
                          <th className="px-3 py-2 font-bold">{AR.reports.columns.jobTitle}</th>
                          <th className="px-3 py-2 font-bold">{AR.reports.columns.category}</th>
                          <th className="px-3 py-2 font-bold">{AR.reports.columns.religion}</th>
                          <th className="px-3 py-2 font-bold">{AR.reports.columns.hireType}</th>
                          <th className="px-3 py-2 font-bold">
                            {AR.reports.columns.previousPeriodsCount}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {reports.newHires.map((row) => (
                          <tr key={row.periodId} className="even:bg-slate-50/70 hover:bg-sky-50/40">
                            <td className="px-3 py-2 font-mono font-bold text-[#14476B] tabular-nums">
                              {row.employeeCode}
                            </td>
                            <td className="px-3 py-2">
                              {renderPersonNameCell(row.personId, row.fullNameAr)}
                            </td>
                            <td className="px-3 py-2 font-mono tabular-nums text-slate-600">
                              <span className="ltr-field">{row.identityDisplay}</span>
                            </td>
                            <td className="px-3 py-2 tabular-nums">{row.actualStartDate}</td>
                            <td className="px-3 py-2">{row.department || AR.common.dash}</td>
                            <td className="px-3 py-2">{row.jobTitle || AR.common.dash}</td>
                            <td className="px-3 py-2">{row.category || AR.common.dash}</td>
                            <td className="px-3 py-2">{row.religion || AR.common.dash}</td>
                            <td className="px-3 py-2">
                              {row.isReturning ? (
                                <span className="px-2 py-0.5 text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded">
                                  {AR.reports.charts.dualReturnLabel}
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded">
                                  {AR.reports.charts.dualNewLabel}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 tabular-nums font-semibold text-slate-700">
                              {row.previousPeriodsCount}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ب. المغادرون حسب السبب (مجمعة حسب سبب الترك) */}
            {activeTab === 'leavers' &&
              (reports.leavers.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded">
                  {AR.reports.noDataInPeriod}
                </div>
              ) : (
                <div className="space-y-4">
                  {reports.leaversByReason.map((group) => (
                    <div key={group.reason} className="space-y-1.5">
                      <div className="px-3 py-1.5 bg-sky-50 border border-sky-200 rounded flex items-center justify-between text-xs font-bold text-[#14476B]">
                        <span>{group.reason}</span>
                        <span className="tabular-nums">
                          {group.count} ({group.percentage}%)
                        </span>
                      </div>

                      <div className="overflow-x-auto border border-slate-300 rounded">
                        <table className="w-full text-xs text-right">
                          <thead className="bg-[#14476B] text-white">
                            <tr>
                              <th className="px-3 py-2 font-bold">{AR.reports.columns.code}</th>
                              <th className="px-3 py-2 font-bold">{AR.reports.columns.name}</th>
                              <th className="px-3 py-2 font-bold">{AR.reports.columns.identity}</th>
                              <th className="px-3 py-2 font-bold">{AR.reports.columns.endDate}</th>
                              <th className="px-3 py-2 font-bold">{AR.reports.columns.department}</th>
                              <th className="px-3 py-2 font-bold">{AR.reports.columns.jobTitle}</th>
                              <th className="px-3 py-2 font-bold">{AR.reports.columns.exitNote}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {group.rows.map((row) => (
                              <tr key={row.periodId} className="even:bg-slate-50/70 hover:bg-sky-50/40">
                                <td className="px-3 py-2 font-mono font-bold text-[#14476B] tabular-nums">
                                  {row.employeeCode}
                                </td>
                                <td className="px-3 py-2">
                                  {renderPersonNameCell(row.personId, row.fullNameAr)}
                                </td>
                                <td className="px-3 py-2 font-mono tabular-nums text-slate-600">
                                  <span className="ltr-field">{row.identityDisplay}</span>
                                </td>
                                <td className="px-3 py-2 tabular-nums">{row.endDate}</td>
                                <td className="px-3 py-2">{row.department || AR.common.dash}</td>
                                <td className="px-3 py-2">{row.jobTitle || AR.common.dash}</td>
                                <td className="px-3 py-2 text-slate-600">
                                  {row.exitNote || AR.common.dash}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>
              ))}

            {/* ج. معدل الدوران الشهري */}
            {activeTab === 'turnover' && (
              <div className="overflow-x-auto border border-slate-300 rounded">
                <table className="w-full text-xs text-right">
                  <thead className="bg-[#14476B] text-white">
                    <tr>
                      <th className="px-3 py-2 font-bold">البند</th>
                      <th className="px-3 py-2 font-bold">القيمة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 tabular-nums">
                    <tr className="even:bg-slate-50/70">
                      <td className="px-3 py-2 font-semibold text-slate-700">
                        {AR.reports.turnover.baseHeadcountLabel}
                      </td>
                      <td className="px-3 py-2 font-bold text-slate-900">
                        {reports.turnover.initialHeadcount}
                      </td>
                    </tr>
                    <tr className="even:bg-slate-50/70">
                      <td className="px-3 py-2 font-semibold text-slate-700">
                        {AR.reports.turnover.baseDateLabel}
                      </td>
                      <td className="px-3 py-2 text-slate-800">
                        {reports.turnover.baseDate || AR.common.dash}
                      </td>
                    </tr>
                    <tr className="even:bg-slate-50/70">
                      <td className="px-3 py-2 font-semibold text-slate-700">
                        {AR.reports.turnover.startCountLabel}
                      </td>
                      <td className="px-3 py-2 font-bold text-slate-900">
                        {reports.turnover.startCount}
                      </td>
                    </tr>
                    <tr className="even:bg-slate-50/70">
                      <td className="px-3 py-2 font-semibold text-slate-700">
                        {AR.reports.turnover.hiresInRangeLabel}
                      </td>
                      <td className="px-3 py-2 font-bold text-emerald-700">
                        +{reports.turnover.hiresInRange}
                      </td>
                    </tr>
                    <tr className="even:bg-slate-50/70">
                      <td className="px-3 py-2 font-semibold text-slate-700">
                        {AR.reports.turnover.leaversInRangeLabel}
                      </td>
                      <td className="px-3 py-2 font-bold text-red-700">
                        −{reports.turnover.leaversInRange}
                      </td>
                    </tr>
                    <tr className="even:bg-slate-50/70">
                      <td className="px-3 py-2 font-semibold text-slate-700">
                        {AR.reports.turnover.endCountLabel}
                      </td>
                      <td className="px-3 py-2 font-bold text-slate-900">
                        {reports.turnover.endCount}
                      </td>
                    </tr>
                    <tr className="even:bg-slate-50/70">
                      <td className="px-3 py-2 font-semibold text-slate-700">
                        {AR.reports.turnover.avgCountLabel}
                      </td>
                      <td className="px-3 py-2 font-bold text-slate-900">
                        {reports.turnover.averageCount}
                      </td>
                    </tr>
                    <tr className="bg-sky-50/70">
                      <td className="px-3 py-2 font-bold text-[#14476B]">
                        {AR.reports.turnover.rateLabel}
                      </td>
                      <td className="px-3 py-2 font-bold text-[#14476B]">
                        {reports.turnover.turnoverRatePercent}%
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}

            {/* د. من عملوا أكثر من مرة */}
            {activeTab === 'returning' &&
              (reports.workedMoreThanOnce.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded">
                  {AR.reports.noDataInPeriod}
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-300 rounded">
                  <table className="w-full text-xs text-right">
                    <thead className="bg-[#14476B] text-white">
                      <tr>
                        <th className="px-3 py-2 font-bold">{AR.reports.columns.name}</th>
                        <th className="px-3 py-2 font-bold">{AR.reports.columns.identity}</th>
                        <th className="px-3 py-2 font-bold">{AR.reports.columns.periodsCount}</th>
                        <th className="px-3 py-2 font-bold">{AR.reports.columns.codes}</th>
                        <th className="px-3 py-2 font-bold">{AR.reports.columns.department}</th>
                        <th className="px-3 py-2 font-bold">{AR.reports.columns.status}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {reports.workedMoreThanOnce.map((row) => (
                        <tr key={row.personId} className="even:bg-slate-50/70 hover:bg-sky-50/40">
                          <td className="px-3 py-2">
                            {renderPersonNameCell(row.personId, row.fullNameAr)}
                          </td>
                          <td className="px-3 py-2 font-mono tabular-nums text-slate-600">
                            <span className="ltr-field">{row.identityDisplay}</span>
                          </td>
                          <td className="px-3 py-2 font-bold text-[#14476B] tabular-nums">
                            {row.periodsCount}
                          </td>
                          <td className="px-3 py-2 font-mono tabular-nums text-slate-800">
                            {row.codesLabel}
                          </td>
                          <td className="px-3 py-2">{row.department || AR.common.dash}</td>
                          <td className="px-3 py-2">
                            {row.hasActivePeriod ? (
                              <span className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded">
                                {AR.people.table.statusActive}
                              </span>
                            ) : (
                              <span className="text-slate-500">سابق</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}

            {/* هـ. بدون راتب معتمد */}
            {activeTab === 'missingSalary' &&
              (reports.missingSalary.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded">
                  {AR.reports.noDataInPeriod}
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-300 rounded">
                  <table className="w-full text-xs text-right">
                    <thead className="bg-[#14476B] text-white">
                      <tr>
                        <th className="px-3 py-2 font-bold">{AR.reports.columns.appNumber}</th>
                        <th className="px-3 py-2 font-bold">{AR.reports.columns.code}</th>
                        <th className="px-3 py-2 font-bold">{AR.reports.columns.name}</th>
                        <th className="px-3 py-2 font-bold">{AR.reports.columns.identity}</th>
                        <th className="px-3 py-2 font-bold">{AR.reports.columns.status}</th>
                        <th className="px-3 py-2 font-bold">{AR.reports.columns.department}</th>
                        <th className="px-3 py-2 font-bold">{AR.reports.columns.jobTitle}</th>
                        <th className="px-3 py-2 font-bold">{AR.reports.columns.approvalDate}</th>
                        <th className="px-3 py-2 font-bold">{AR.reports.columns.startDate}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {reports.missingSalary.map((row) => (
                        <tr key={row.applicationId} className="even:bg-slate-50/70 hover:bg-sky-50/40">
                          <td className="px-3 py-2 font-mono tabular-nums font-semibold text-[#14476B]">
                            {row.applicationNumber}
                          </td>
                          <td className="px-3 py-2 font-mono tabular-nums font-bold text-slate-800">
                            {row.employeeCode ?? AR.common.dash}
                          </td>
                          <td className="px-3 py-2">
                            {renderPersonNameCell(row.personId, row.fullNameAr)}
                          </td>
                          <td className="px-3 py-2 font-mono tabular-nums text-slate-600">
                            <span className="ltr-field">{row.identityDisplay}</span>
                          </td>
                          <td className="px-3 py-2">
                            <span className="px-2 py-0.5 text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded">
                              {displayStatus(row.status)}
                            </span>
                          </td>
                          <td className="px-3 py-2">{row.department || AR.common.dash}</td>
                          <td className="px-3 py-2">{row.jobTitle || AR.common.dash}</td>
                          <td className="px-3 py-2 tabular-nums">
                            {row.approvalDate || AR.common.dash}
                          </td>
                          <td className="px-3 py-2 tabular-nums">
                            {row.actualStartDate || AR.common.dash}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}

            {/* و. تعيينات الفترة مجمعة بالديانة */}
            {activeTab === 'byReligion' &&
              (reports.hiresByReligion.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded">
                  {AR.reports.noDataInPeriod}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="overflow-x-auto border border-slate-300 rounded">
                    <table className="w-full text-xs text-right">
                      <thead className="bg-[#14476B] text-white">
                        <tr>
                          <th className="px-3 py-2 font-bold">{AR.reports.columns.religion}</th>
                          <th className="px-3 py-2 font-bold">{AR.reports.columns.count}</th>
                          <th className="px-3 py-2 font-bold">{AR.reports.columns.percentage}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {reports.hiresByReligion.map((group) => (
                          <tr key={group.religion} className="even:bg-slate-50/70">
                            <td className="px-3 py-2 font-bold text-slate-900">
                              {group.religion}
                            </td>
                            <td className="px-3 py-2 font-bold text-[#14476B] tabular-nums">
                              {group.count}
                            </td>
                            <td className="px-3 py-2 tabular-nums text-slate-700">
                              {group.percentage}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {reports.hiresByReligion.map((group) => (
                    <div key={group.religion} className="space-y-1.5">
                      <div className="px-3 py-1.5 bg-sky-50 border border-sky-200 rounded flex items-center justify-between text-xs font-bold text-[#14476B]">
                        <span>
                          {AR.reports.columns.religion}: {group.religion}
                        </span>
                        <span className="tabular-nums">
                          {group.count} ({group.percentage}%)
                        </span>
                      </div>

                      <div className="overflow-x-auto border border-slate-300 rounded">
                        <table className="w-full text-xs text-right">
                          <thead className="bg-[#14476B] text-white">
                            <tr>
                              <th className="px-3 py-2 font-bold">{AR.reports.columns.code}</th>
                              <th className="px-3 py-2 font-bold">{AR.reports.columns.name}</th>
                              <th className="px-3 py-2 font-bold">{AR.reports.columns.identity}</th>
                              <th className="px-3 py-2 font-bold">{AR.reports.columns.startDate}</th>
                              <th className="px-3 py-2 font-bold">{AR.reports.columns.department}</th>
                              <th className="px-3 py-2 font-bold">{AR.reports.columns.jobTitle}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {group.hires.map((h) => (
                              <tr key={h.periodId} className="even:bg-slate-50/70 hover:bg-sky-50/40">
                                <td className="px-3 py-2 font-mono font-bold text-[#14476B] tabular-nums">
                                  {h.employeeCode}
                                </td>
                                <td className="px-3 py-2">
                                  {renderPersonNameCell(h.personId, h.fullNameAr)}
                                </td>
                                <td className="px-3 py-2 font-mono tabular-nums text-slate-600">
                                  <span className="ltr-field">{h.identityDisplay}</span>
                                </td>
                                <td className="px-3 py-2 tabular-nums">{h.actualStartDate}</td>
                                <td className="px-3 py-2">{h.department || AR.common.dash}</td>
                                <td className="px-3 py-2">{h.jobTitle || AR.common.dash}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>
              ))}

            {/* ز. الملفات الناقصة */}
            {activeTab === 'missingFiles' &&
              (missingFiles.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded">
                  {AR.reports.noDataInPeriod}
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-300 rounded">
                  <table className="w-full text-xs text-right">
                    <thead className="bg-[#14476B] text-white">
                      <tr>
                        <th className="px-3 py-2 font-bold">{AR.reports.columns.code}</th>
                        <th className="px-3 py-2 font-bold">{AR.reports.columns.name}</th>
                        <th className="px-3 py-2 font-bold">{AR.reports.columns.identity}</th>
                        <th className="px-3 py-2 font-bold">{AR.reports.columns.department}</th>
                        <th className="px-3 py-2 font-bold">{AR.reports.columns.jobTitle}</th>
                        <th className="px-3 py-2 font-bold">{AR.reports.columns.missingCount}</th>
                        <th className="px-3 py-2 font-bold">{AR.reports.columns.missingFields}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {missingFiles.map((row) => (
                        <tr key={row.personId} className="even:bg-slate-50/70 hover:bg-sky-50/40">
                          <td className="px-3 py-2 font-mono font-bold text-[#14476B] tabular-nums">
                            {row.employeeCode ?? AR.common.dash}
                          </td>
                          <td className="px-3 py-2">
                            {renderPersonNameCell(row.personId, row.fullNameAr)}
                          </td>
                          <td className="px-3 py-2 font-mono tabular-nums text-slate-600">
                            <span className="ltr-field">{row.identityDisplay}</span>
                          </td>
                          <td className="px-3 py-2">{row.department || AR.common.dash}</td>
                          <td className="px-3 py-2">{row.jobTitle || AR.common.dash}</td>
                          <td className="px-3 py-2 tabular-nums">
                            <span className="px-2 py-0.5 text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded">
                              {row.missingCount}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-slate-700">{row.missingSummary}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
          </ReportPrintTemplate>
        </div>
      </section>
    </div>
  );
};

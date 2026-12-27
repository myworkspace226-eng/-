import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ApplicationRecord,
  CustomField,
  CustomSection,
  EmploymentPeriodRecord,
  LetterheadSettings,
  PersonRecord,
  PrintTheme,
} from '../../types/hr';
import {
  buildPrintThemeCssVars,
  sanitizeCustomValues,
  sanitizePrintSections,
  sanitizePrintTheme,
} from '../../services/storageService';
import {
  formatApplicationKindBadge,
  PRACTICAL_TEST_OPTIONS,
} from '../../services/hrOperations';
import {
  normalizeMaritalForGender,
  normalizeReligionForGender,
  parseEgyptianNationalId,
  pickGendered,
} from '../../utils/validation';
import {
  formatDateDDMMYYYY,
  formatDateTimeDDMMYYYYHHMM,
  formatSalaryEgp,
  resolveMilitaryStatusDisplay,
  resolvePersonGender,
  safePrintText,
} from '../../utils/printFormatters';
import { AR } from '../../strings/ar';
import {
  FormLetterhead,
  PrintValue,
} from './FormLetterhead';

// 297mm A4 minus 20mm (top+bottom 10mm @page margin) = 277mm at 96dpi (~1046.9px)
const A4_PRINTABLE_HEIGHT_PX = (277 * 96) / 25.4 - 2;
const MIN_READABLE_SCALE = 0.70;

async function waitForFontsAndImages(root: HTMLElement): Promise<void> {
  try {
    if (document.fonts?.ready) {
      await document.fonts.ready;
    }
  } catch {
    // ignore font API edge cases
  }

  const imgs = Array.from(root.querySelectorAll('img'));
  if (imgs.length === 0) return;

  await Promise.all(
    imgs.map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise<void>((res) => {
        const timer = setTimeout(res, 2500);
        img.addEventListener(
          'load',
          () => {
            clearTimeout(timer);
            res();
          },
          { once: true }
        );
        img.addEventListener(
          'error',
          () => {
            clearTimeout(timer);
            res();
          },
          { once: true }
        );
      });
    })
  );
}

export interface FormHiringProps {
  person: PersonRecord;
  application: ApplicationRecord;
  period?: EmploymentPeriodRecord;
  letterhead?: LetterheadSettings;
  printedAt?: string;
  theme?: PrintTheme;
  customSections?: CustomSection[];
  previousPeriodsCount?: number;
}

export const FormHiring: React.FC<FormHiringProps> = ({
  person,
  application,
  period,
  letterhead,
  printedAt,
  theme,
  customSections,
  previousPeriodsCount,
}) => {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const isPrintRoute =
    typeof window !== 'undefined' &&
    window.location.hash.startsWith('#/print');

  const [fitScale, setFitScale] = useState<number>(1);
  const [extraCompact, setExtraCompact] = useState<boolean>(false);
  const [printMeasured, setPrintMeasured] = useState<boolean>(!isPrintRoute);
  const [resizeTick, setResizeTick] = useState<number>(0);

  const stamp = useMemo(() => printedAt || formatDateTimeDDMMYYYYHHMM(), [printedAt]);
  const currentYear = useMemo(() => String(new Date().getFullYear()), []);

  const birthDateFormatted = useMemo(() => {
    if (safePrintText(person.birthDate)) {
      return formatDateDDMMYYYY(person.birthDate);
    }
    if (person.nationalityType === 'egyptian' && safePrintText(person.nationalId)) {
      const parsed = parseEgyptianNationalId(person.nationalId || '');
      if (parsed.valid) {
        return formatDateDDMMYYYY(parsed.data.birthDate);
      }
    }
    return '';
  }, [person.birthDate, person.nationalityType, person.nationalId]);

  const resolvedGender = useMemo(() => resolvePersonGender(person), [person]);
  const resolvedMilitary = useMemo(
    () => resolveMilitaryStatusDisplay(person),
    [person]
  );

  const educationValue =
    safePrintText(application.educationLevel) || safePrintText(person.educationLevel);
  const stationValue =
    safePrintText(application.stationAtApplication) || safePrintText(person.station);
  const lastSalaryFormatted = formatSalaryEgp(person.lastSalary);

  const approvedSalary =
    application.monthlySalary !== undefined
      ? application.monthlySalary
      : period?.monthlySalary;
  const approvedSalaryFormatted = formatSalaryEgp(approvedSalary);

  const resolvedHiringKind = application.kind === 'return' ? 'return' : 'new';
  const resolvedPreviousPeriodsCount =
    previousPeriodsCount ?? application.previousPeriodsCount ?? 0;
  const hiringKindBadgeText = formatApplicationKindBadge(
    resolvedHiringKind,
    resolvedPreviousPeriodsCount
  );

  const combinedNotes = useMemo(() => {
    const parts = [
      safePrintText(application.managerNotes),
      safePrintText(application.applicantNotes),
      safePrintText(application.rehireExceptionNote)
        ? `موافقة استثنائية: ${safePrintText(application.rehireExceptionNote)}`
        : '',
      safePrintText(person.notes),
    ].filter(Boolean);
    return parts.join(' — ');
  }, [
    application.managerNotes,
    application.applicantNotes,
    application.rehireExceptionNote,
    person.notes,
  ]);

  const mergedTheme = useMemo(() => sanitizePrintTheme(theme), [theme]);
  const themeVars = useMemo(() => buildPrintThemeCssVars(mergedTheme), [mergedTheme]);
  const themeKey = useMemo(() => JSON.stringify(mergedTheme), [mergedTheme]);

  const safeCustomSections = useMemo(
    () => sanitizePrintSections(customSections).filter((s) => s.fields.length > 0),
    [customSections]
  );
  const safeCustomValues = useMemo(
    () => sanitizeCustomValues(application.customValues),
    [application.customValues]
  );
  const customKey = useMemo(
    () => `${JSON.stringify(safeCustomSections)}:${JSON.stringify(safeCustomValues)}`,
    [safeCustomSections, safeCustomValues]
  );

  const resetKey = `${application.id}:${period?.id || ''}:${resolvedHiringKind}:${resolvedPreviousPeriodsCount}:${combinedNotes.length}:${person.fullNameEn}:${themeKey}:${customKey}`;

  // Re-measure when preview window resizes (guarded & debounced to avoid loops)
  useEffect(() => {
    if (typeof window === 'undefined' || isPrintRoute) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onResize = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        setResizeTick((t) => t + 1);
      }, 120);
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (timer) clearTimeout(timer);
    };
  }, [isPrintRoute]);

  useLayoutEffect(() => {
    let cancelled = false;

    setFitScale(1);
    setExtraCompact(false);
    setPrintMeasured(!isPrintRoute);

    const measureAndFit = async () => {
      const el = sheetRef.current;
      if (!el) {
        if (!cancelled) setPrintMeasured(true);
        return;
      }

      await waitForFontsAndImages(el);
      if (cancelled) return;

      requestAnimationFrame(() => {
        if (cancelled) return;
        const currentEl = sheetRef.current;
        if (!currentEl) {
          setPrintMeasured(true);
          return;
        }

        const contentHeight = currentEl.scrollHeight;
        const naturalScale = Math.min(1, A4_PRINTABLE_HEIGHT_PX / Math.max(1, contentHeight));

        if (naturalScale >= MIN_READABLE_SCALE) {
          setFitScale(Number(naturalScale.toFixed(4)));
          setExtraCompact(false);
          setPrintMeasured(true);
          return;
        }

        // scale < 0.75: activate extra print compaction and re-measure ONCE
        setExtraCompact(true);
        requestAnimationFrame(() => {
          if (cancelled) return;
          const compactedEl = sheetRef.current;
          if (!compactedEl) {
            setPrintMeasured(true);
            return;
          }
          const compactedHeight = compactedEl.scrollHeight;
          const compactedScale = Math.min(
            1,
            A4_PRINTABLE_HEIGHT_PX / Math.max(1, compactedHeight)
          );
          const finalScale = Math.max(MIN_READABLE_SCALE, compactedScale);
          setFitScale(Number(finalScale.toFixed(4)));
          setPrintMeasured(true);
        });
      });
    };

    measureAndFit();

    return () => {
      cancelled = true;
    };
  }, [resetKey, resizeTick, isPrintRoute]);

  const metaBar = (
    <div className="inline-flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 px-3 py-1 bg-slate-100 border border-slate-300 rounded-xs text-[9pt] text-slate-700">
      <span>
        {AR.forms.fields.applicationNumber}:{' '}
        <strong dir="ltr" className="ltr-field font-mono tabular-nums hr-navy-text">
          {safePrintText(application.applicationNumber) || '—'}
        </strong>
      </span>
      <span aria-hidden="true">•</span>
      <span>
        {AR.forms.fields.category}:{' '}
        <strong className="text-slate-900">
          {safePrintText(application.category) || '—'}
        </strong>
      </span>
      <span aria-hidden="true">•</span>
      <span>
        {AR.forms.fields.printedAt}:{' '}
        <strong dir="ltr" className="ltr-field tabular-nums text-slate-900">
          {stamp}
        </strong>
      </span>
    </div>
  );

  const notesBlock = (
    <section className="hr-form-section">
      <table className="hr-form-table">
        <tbody>
          <tr>
            <th className="w-[28mm] align-top">{AR.forms.sections.notes}</th>
            <td className="align-top h-[14mm]">
              {combinedNotes ? (
                <div className="hr-notes-content min-h-[12mm] align-top whitespace-pre-wrap break-words leading-snug">
                  {combinedNotes}
                </div>
              ) : (
                <div className="min-h-[12mm] align-top" aria-label="فراغ للملاحظات">
                  <div className="h-[6mm] border-b border-dotted border-slate-400" />
                  <div className="h-[6mm]" />
                </div>
              )}
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  );

  const signaturesBlock = (
    <section className="hr-signatures-section mt-auto">
      <div className="hr-form-section-bar">{AR.forms.sections.signatures}</div>

      <div className="hr-sig-grid grid grid-cols-3 gap-2">
        <div className="hr-sig-box">
          <div className="hr-sig-title font-bold leading-tight">
            {AR.forms.signatures.gmApproval}
          </div>
          <div className="flex-1" />
          <div className="pt-1 border-t border-dotted border-slate-300 text-[9pt] text-slate-500 flex items-center justify-between">
            <span>{AR.forms.signatureDateLabel}</span>
            <span dir="ltr" className="ltr-field tracking-wider text-slate-400">
              .... / .... / ........
            </span>
          </div>
        </div>

        <div className="hr-sig-box">
          <div className="hr-sig-title font-bold leading-tight">
            {AR.forms.signatures.deptManagerTest}
          </div>
          <div className="flex-1" />
          <div className="pt-0.5 border-t border-dotted border-slate-300 text-[9pt] text-slate-500 flex items-center justify-between">
            <span>{AR.forms.signatureDateLabel}</span>
            <span dir="ltr" className="ltr-field tracking-wider text-slate-400">
              .... / .... / ........
            </span>
          </div>
        </div>

        <div className="hr-sig-box">
          <div className="hr-sig-title font-bold leading-tight">
            {AR.forms.signatures.hrManagerStart}
          </div>
          <div className="flex-1" />
          <div className="pt-0.5 border-t border-dotted border-slate-300 text-[9pt] text-slate-500 flex items-center justify-between">
            <span>{AR.forms.signatureDateLabel}</span>
            <span dir="ltr" className="ltr-field tracking-wider text-slate-400">
              .... / .... / ........
            </span>
          </div>
        </div>
      </div>

      {/* Single-line Worker / Applicant Signature */}
      <div className="hr-worker-sig-box border border-slate-400 rounded-xs flex items-center justify-between gap-3 bg-white">
        <span className="hr-worker-sig-title font-bold shrink-0">
          {pickGendered('signatureLine', resolvedGender)}
        </span>
        <div className="hr-worker-sig-line flex-1 h-[4.5mm] border-b border-dotted border-slate-400" />
        <span className="text-[9pt] text-slate-500 shrink-0">
          {AR.forms.signatureDateLabel}{' '}
          <span dir="ltr" className="ltr-field tracking-wider text-slate-400">
            .... / .... / ........
          </span>
        </span>
      </div>
    </section>
  );

  const controlFooter = (
    <footer className="hr-control-footer pt-2 border-t border-slate-300 flex items-center justify-between text-slate-500">
      <div>
        {AR.forms.controlFooterCodePrefix}{' '}
        <span dir="ltr" className="ltr-field tabular-nums">
          {currentYear}
        </span>{' '}
        — {AR.forms.controlFooterVersionPrefix}{' '}
        <span dir="ltr" className="ltr-field tabular-nums">
          {AR.forms.versionLabel}
        </span>{' '}

      </div>
      <div dir="ltr" className="ltr-field font-semibold text-slate-400">
        PRINTEX HR
      </div>
    </footer>
  );

  const scaledSheetStyle = useMemo<React.CSSProperties>(
    () => ({
      ...(themeVars as React.CSSProperties),
      ...(fitScale < 1 ? { zoom: fitScale } : {}),
    }),
    [themeVars, fitScale]
  );

  return (
    <div
      data-print-ready={printMeasured ? 'true' : undefined}
      className={`text-slate-900 hr-print-context${extraCompact ? ' hr-print-extra-compact' : ''}`}
    >
      <div ref={sheetRef} className="a4-sheet" style={scaledSheetStyle}>
        <FormLetterhead
          letterhead={letterhead}
          formTitle={AR.forms.titles.hiring}
          formSubtitleEn={AR.forms.subtitleEn}
          metaBar={metaBar}
        />

        {/* ① البيانات الشخصية */}
        <section className="hr-form-section">
          <div className="hr-form-section-bar">{AR.forms.sections.personal}</div>
          <table className="hr-form-table">
            <tbody>
              <tr>
                <th className="w-[29mm]">{AR.forms.fields.fullNameAr}</th>
                <td>
                  <PrintValue value={person.fullNameAr} bold />
                </td>
                <th className="w-[29mm]">{AR.forms.fields.fullNameEn}</th>
                <td>
                  <span className="text-[8.5pt] text-slate-700">
                    <PrintValue value={person.fullNameEn} ltr />
                  </span>
                </td>
              </tr>

              <tr>
                <th>
                  {person.nationalityType === 'egyptian'
                    ? AR.forms.fields.nationalId
                    : AR.forms.fields.passportWithCountry}
                </th>
                <td>
                  {person.nationalityType === 'egyptian' ? (
                    <PrintValue value={person.nationalId} ltr mono bold />
                  ) : (
                    <div className="flex flex-wrap items-center gap-x-1.5">
                      <PrintValue value={person.passportNumber} ltr mono bold />
                      {safePrintText(person.passportCountry) && (
                        <span>— {safePrintText(person.passportCountry)}</span>
                      )}
                    </div>
                  )}
                </td>
                <th>{AR.forms.fields.nationality}</th>
                <td>
                  <PrintValue
                    value={
                      person.nationalityType === 'egyptian'
                        ? pickGendered('nationalityEgyptian', resolvedGender)
                        : pickGendered('nationalityForeignShort', resolvedGender)
                    }
                  />
                </td>
              </tr>

              <tr>
                <th>{AR.forms.fields.birthDate}</th>
                <td>
                  <PrintValue value={birthDateFormatted} ltr />
                </td>
                <th>{AR.forms.fields.gender}</th>
                <td>
                  <PrintValue value={resolvedGender} />
                </td>
              </tr>

              <tr>
                <th>{AR.forms.fields.maritalStatus}</th>
                <td>
                  <PrintValue
                    value={normalizeMaritalForGender(person.maritalStatus, resolvedGender)}
                  />
                </td>
                <th>{AR.forms.fields.religion}</th>
                <td>
                  <PrintValue value={normalizeReligionForGender(person.religion, resolvedGender)} />
                </td>
              </tr>

              <tr>
                <th>{AR.forms.fields.militaryStatus}</th>
                <td>
                  <PrintValue value={resolvedMilitary} />
                </td>
                <th>{AR.forms.fields.phone}</th>
                <td>
                  <PrintValue value={person.phone} ltr mono bold />
                </td>
              </tr>

              <tr>
                <th>{AR.forms.fields.address}</th>
                <td>
                  <PrintValue value={person.address} />
                </td>
                <th>{AR.forms.fields.station}</th>
                <td>
                  <PrintValue value={stationValue} />
                </td>
              </tr>

              <tr>
                <th>{pickGendered('lastSalaryField', resolvedGender)}</th>
                <td colSpan={3}>
                  <PrintValue value={lastSalaryFormatted} />
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        {/* ② بيانات التعليم */}
        <section className="hr-form-section">
          <div className="hr-form-section-bar">② بيانات التعليم</div>
          <table className="hr-form-table">
            <tbody>
              <tr>
                <th className="w-[29mm]">{AR.forms.fields.educationLevel}</th>
                <td>
                  <PrintValue value={educationValue} />
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        {/* ③ بيانات التعيين (عمودان بالكامل) */}
        <section className="hr-form-section">
          <div className="hr-form-section-bar">{AR.forms.sections.employment}</div>
          <table className="hr-form-table">
            <tbody>
              <tr>
                <th className="w-[29mm]">{AR.forms.fields.category}</th>
                <td>
                  <PrintValue value={application.category} bold />
                </td>
                <th className="w-[29mm]">{AR.forms.fields.department}</th>
                <td>
                  <PrintValue
                    value={period?.department || application.department}
                    bold
                  />
                </td>
              </tr>

              <tr>
                <th>{AR.forms.fields.jobTitleAssigned}</th>
                <td>
                  <PrintValue value={period?.jobTitle || application.jobTitle} bold />
                </td>
                <th>{AR.forms.fields.practicalTest}</th>
                <td>
                  <PrintValue
                    value={
                      PRACTICAL_TEST_OPTIONS.find(
                        (opt) => opt === safePrintText(application.practicalTest)
                      ) || safePrintText(application.practicalTest)
                    }
                  />
                </td>
              </tr>

              <tr>
                <th>{AR.forms.fields.approvalDate}</th>
                <td>
                  <PrintValue
                    value={formatDateDDMMYYYY(application.approvalDate)}
                    ltr
                    bold
                  />
                </td>
                <th>{AR.forms.fields.actualStartDate}</th>
                <td>
                  <PrintValue
                    value={formatDateDDMMYYYY(period?.actualStartDate)}
                    ltr
                    bold
                  />
                </td>
              </tr>

              <tr>
                <th>{AR.forms.fields.employeeCode}</th>
                <td colSpan={3}>
                  <PrintValue value={period?.employeeCode} ltr mono bold />
                </td>
              </tr>
            </tbody>
          </table>

          {/* Isolated Salary & GM Salary Approval Signature Box */}
          <div className="hr-salary-isolated-box grid grid-cols-2 gap-4 items-center">
            <div className="flex items-baseline gap-2 text-[9pt]">
              <span className="font-bold text-slate-900 shrink-0">
                {AR.forms.fields.salary}:
              </span>
              {approvedSalaryFormatted ? (
                <strong className="hr-navy-text tabular-nums">
                  {approvedSalaryFormatted}
                </strong>
              ) : (
                <span className="print-blank-line flex-1 max-w-none" />
              )}
            </div>
            <div className="flex items-baseline gap-2 text-[8.5pt]">
              <span className="font-bold text-slate-800 shrink-0">
                {AR.forms.fields.gmSalaryApproval}:
              </span>
              <span className="print-blank-line flex-1 max-w-none" />
            </div>
          </div>

          <div className="hr-salary-isolated-box flex items-center justify-start gap-2 text-[9pt]">
            <span className="font-bold text-slate-900 shrink-0">
              {AR.forms.fields.applicationKind}:
            </span>
            <span className="inline-block px-2 py-0.5 text-[8.5pt] font-bold rounded-xs border border-[#14476B] bg-sky-50 hr-navy-text">
              {hiringKindBadgeText}
            </span>
          </div>
        </section>

        {/* الأقسام المخصصة الإضافية */}
        {safeCustomSections.map((section) => {
          const rows: CustomField[][] = [];
          if (section.columns === 2) {
            for (const field of section.fields) {
              rows.push([field]);
            }
          } else {
            for (let i = 0; i < section.fields.length; i += 2) {
              rows.push(section.fields.slice(i, i + 2));
            }
          }

          const formatFieldVal = (field: CustomField): string => {
            const raw = safePrintText(safeCustomValues[field.id]);
            if (!raw) return '';
            if (field.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
              return formatDateDDMMYYYY(raw);
            }
            return raw;
          };

          return (
            <section key={section.id} className="hr-form-section">
              <div className="hr-form-section-bar">{section.title}</div>
              <table className="hr-form-table">
                <tbody>
                  {rows.map((pair, rIdx) =>
                    section.columns === 2 || pair.length === 1 ? (
                      <tr key={pair[0].id}>
                        <th className={rIdx === 0 ? 'w-[29mm]' : undefined}>
                          {pair[0].label}
                        </th>
                        <td colSpan={section.columns === 4 ? 3 : undefined}>
                          <PrintValue
                            value={formatFieldVal(pair[0])}
                            ltr={pair[0].type !== 'text'}
                            mono={pair[0].type === 'number'}
                          />
                        </td>
                      </tr>
                    ) : (
                      <tr key={`${pair[0].id}_${pair[1].id}`}>
                        <th className={rIdx === 0 ? 'w-[29mm]' : undefined}>
                          {pair[0].label}
                        </th>
                        <td>
                          <PrintValue
                            value={formatFieldVal(pair[0])}
                            ltr={pair[0].type !== 'text'}
                            mono={pair[0].type === 'number'}
                          />
                        </td>
                        <th className={rIdx === 0 ? 'w-[29mm]' : undefined}>
                          {pair[1].label}
                        </th>
                        <td>
                          <PrintValue
                            value={formatFieldVal(pair[1])}
                            ltr={pair[1].type !== 'text'}
                            mono={pair[1].type === 'number'}
                          />
                        </td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </section>
          );
        })}

        {notesBlock}
        {signaturesBlock}
        {controlFooter}
      </div>
    </div>
  );
};

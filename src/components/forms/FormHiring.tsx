import React, { useMemo, useRef } from 'react';
import {
  ApplicationRecord,
  EmploymentPeriodRecord,
  LetterheadSettings,
  PersonRecord,
} from '../../types/hr';
import { parseEgyptianNationalId } from '../../utils/validation';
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
  MiniContinuationHeader,
  PrintValue,
  useA4OverflowSplit,
} from './FormLetterhead';

export interface FormHiringProps {
  person: PersonRecord;
  application: ApplicationRecord;
  period?: EmploymentPeriodRecord;
  letterhead?: LetterheadSettings;
  printedAt?: string;
}

export const FormHiring: React.FC<FormHiringProps> = ({
  person,
  application,
  period,
  letterhead,
  printedAt,
}) => {
  const sheetRef = useRef<HTMLDivElement | null>(null);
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

  const splitToSecondPage = useA4OverflowSplit(
    sheetRef,
    `${application.id}:${period?.id || ''}:${combinedNotes.length}:${person.fullNameEn}`
  );

  const metaBar = (
    <div className="inline-flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 px-3 py-1 bg-slate-100 border border-slate-300 rounded-xs text-[8pt] text-slate-700">
      <span>
        {AR.forms.fields.applicationNumber}:{' '}
        <strong dir="ltr" className="ltr-field font-mono tabular-nums text-[#14476B]">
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
    <section className="print-avoid-break mt-1.5">
      <table className="hr-form-table">
        <tbody>
          <tr>
            <th className="w-[28mm] align-top">{AR.forms.sections.notes}</th>
            <td className="align-top">
              {combinedNotes ? (
                <div className="whitespace-pre-wrap break-words leading-snug text-[8.2pt]">
                  {combinedNotes}
                </div>
              ) : (
                <div className="py-0.5">
                  <div className="border-b border-dotted border-slate-400 h-[4mm]" />
                </div>
              )}
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  );

  const signaturesBlock = (
    <section className="print-avoid-break mt-2">
      <div className="hr-form-section-bar">{AR.forms.sections.signatures}</div>

      <div className="grid grid-cols-2 gap-2">
        {/* Top Right */}
        <div className="hr-sig-box">
          <div className="text-[8.2pt] font-bold text-[#14476B]">
            {AR.forms.signatures.gmApproval}
          </div>
          <div className="h-[6.5mm]" />
          <div className="pt-0.5 border-t border-dotted border-slate-300 text-[7.5pt] text-slate-500 flex items-center justify-between">
            <span>{AR.forms.signatureDateLabel}</span>
            <span dir="ltr" className="ltr-field tracking-wider text-slate-400">
              .... / .... / ........
            </span>
          </div>
        </div>

        {/* Top Left */}
        <div className="hr-sig-box">
          <div className="text-[8.2pt] font-bold text-[#14476B]">
            {AR.forms.signatures.deptManagerTest}
          </div>
          <div className="h-[6.5mm]" />
          <div className="pt-0.5 border-t border-dotted border-slate-300 text-[7.5pt] text-slate-500 flex items-center justify-between">
            <span>{AR.forms.signatureDateLabel}</span>
            <span dir="ltr" className="ltr-field tracking-wider text-slate-400">
              .... / .... / ........
            </span>
          </div>
        </div>

        {/* Bottom Right */}
        <div className="hr-sig-box">
          <div className="text-[8.2pt] font-bold text-[#14476B]">
            {AR.forms.signatures.hrManagerStart}
          </div>
          <div className="h-[6.5mm]" />
          <div className="pt-0.5 border-t border-dotted border-slate-300 text-[7.5pt] text-slate-500 flex items-center justify-between">
            <span>{AR.forms.signatureDateLabel}</span>
            <span dir="ltr" className="ltr-field tracking-wider text-slate-400">
              .... / .... / ........
            </span>
          </div>
        </div>

        {/* Bottom Left */}
        <div className="hr-sig-box">
          <div className="text-[8.2pt] font-bold text-[#14476B]">
            {AR.forms.signatures.hrStamp}
          </div>
          <div className="h-[8.5mm] flex items-center justify-center text-[7.5pt] text-slate-300">
            —
          </div>
        </div>
      </div>

      {/* Full-width Worker / Applicant Signature */}
      <div className="mt-1.5 border border-slate-400 rounded-xs px-3 py-1.5 min-h-[12mm] flex flex-col justify-between bg-white">
        <div className="flex items-center justify-between gap-4">
          <span className="text-[8.2pt] font-bold text-slate-800">
            {AR.forms.signatures.workerSignature}
          </span>
          <span className="text-[7.5pt] text-slate-500">
            {AR.forms.signatureDateLabel}{' '}
            <span dir="ltr" className="ltr-field tracking-wider text-slate-400">
              .... / .... / ........
            </span>
          </span>
        </div>
        <div className="h-[5mm] border-b border-dotted border-slate-400" />
      </div>
    </section>
  );

  const controlFooter = (
    <footer className="print-avoid-break pt-1.5 mt-2 border-t border-slate-300 flex items-center justify-between text-[7.5pt] text-slate-500">
      <div>
        {AR.forms.controlFooterCodePrefix}{' '}
        <span dir="ltr" className="ltr-field tabular-nums">
          {currentYear}
        </span>{' '}
        — {AR.forms.controlFooterVersionPrefix}{' '}
        <span dir="ltr" className="ltr-field tabular-nums">
          {AR.forms.versionLabel}
        </span>{' '}
        — <strong className="text-slate-700">{AR.forms.controlFooterApprovalNotice}</strong>
      </div>
      <div dir="ltr" className="ltr-field font-semibold text-slate-400">
        PRINTEX HR
      </div>
    </footer>
  );

  return (
    <div data-print-ready="true" className="text-slate-900">
      <div ref={sheetRef} className="a4-sheet">
        <div>
          <FormLetterhead
            letterhead={letterhead}
            formTitle={AR.forms.titles.hiring}
            formSubtitleEn={AR.forms.subtitleEn}
            metaBar={metaBar}
          />

          {/* ① البيانات الشخصية */}
          <section className="print-avoid-break">
            <div className="hr-form-section-bar">{AR.forms.sections.personal}</div>
            <table className="hr-form-table">
              <tbody>
                <tr>
                  <th className="w-[30mm]">{AR.forms.fields.fullNameAr}</th>
                  <td className="w-[63mm]">
                    <PrintValue value={person.fullNameAr} bold />
                  </td>
                  <th className="w-[30mm]">{AR.forms.fields.fullNameEn}</th>
                  <td>
                    <span className="text-[7.8pt] text-slate-700">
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
                          ? AR.forms.nationalityEgyptian
                          : AR.forms.nationalityForeign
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
                    <PrintValue value={person.maritalStatus} />
                  </td>
                  <th>{AR.forms.fields.religion}</th>
                  <td>
                    <PrintValue value={person.religion} />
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
                  <th>{AR.forms.fields.lastSalary}</th>
                  <td colSpan={3}>
                    <PrintValue value={lastSalaryFormatted} />
                  </td>
                </tr>
              </tbody>
            </table>
          </section>

          {/* ② التعليم */}
          <section className="print-avoid-break mt-1.5">
            <div className="hr-form-section-bar">{AR.forms.sections.education}</div>
            <table className="hr-form-table">
              <tbody>
                <tr>
                  <th className="w-[30mm]">{AR.forms.fields.educationLevel}</th>
                  <td>
                    <PrintValue value={educationValue} />
                  </td>
                </tr>
              </tbody>
            </table>
          </section>

          {/* ③ بيانات التعيين */}
          <section className="print-avoid-break mt-1.5">
            <div className="hr-form-section-bar">{AR.forms.sections.employment}</div>
            <table className="hr-form-table">
              <tbody>
                <tr>
                  <th className="w-[30mm]">{AR.forms.fields.category}</th>
                  <td className="w-[63mm]">
                    <PrintValue value={application.category} bold />
                  </td>
                  <th className="w-[30mm]">{AR.forms.fields.department}</th>
                  <td>
                    <PrintValue
                      value={period?.department || application.department}
                      bold
                    />
                  </td>
                </tr>

                <tr>
                  <th>{AR.forms.fields.jobTitleAssigned}</th>
                  <td colSpan={3}>
                    <PrintValue value={period?.jobTitle || application.jobTitle} bold />
                  </td>
                </tr>

                <tr>
                  <th>{AR.forms.fields.practicalTest}</th>
                  <td>
                    <PrintValue value={application.practicalTest} />
                  </td>
                  <th>{AR.forms.fields.approvalDate}</th>
                  <td>
                    <PrintValue
                      value={formatDateDDMMYYYY(application.approvalDate)}
                      ltr
                      bold
                    />
                  </td>
                </tr>

                <tr>
                  <th>{AR.forms.fields.actualStartDate}</th>
                  <td>
                    <PrintValue
                      value={formatDateDDMMYYYY(period?.actualStartDate)}
                      ltr
                      bold
                    />
                  </td>
                  <th>{AR.forms.fields.employeeCode}</th>
                  <td>
                    <PrintValue value={period?.employeeCode} ltr mono bold />
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Isolated Salary & GM Salary Approval Signature Box */}
            <div className="hr-salary-isolated-box grid grid-cols-2 gap-4 items-end">
              <div className="flex items-baseline gap-2 text-[9pt]">
                <span className="font-bold text-slate-900 shrink-0">
                  {AR.forms.fields.salary}:
                </span>
                {approvedSalaryFormatted ? (
                  <strong className="text-[#14476B] tabular-nums">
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
          </section>

          {!splitToSecondPage && notesBlock}
        </div>

        <div>
          {!splitToSecondPage && signaturesBlock}
          {controlFooter}
        </div>
      </div>

      {splitToSecondPage && (
        <div className="a4-sheet print-page-break-before mt-4 print:mt-0">
          <div>
            <MiniContinuationHeader
              formTitle={AR.forms.titles.hiring}
              applicationNumber={application.applicationNumber}
            />
            {notesBlock}
          </div>

          <div>
            {signaturesBlock}
            {controlFooter}
          </div>
        </div>
      )}
    </div>
  );
};

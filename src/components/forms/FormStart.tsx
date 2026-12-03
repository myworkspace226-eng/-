import React, { useMemo, useRef } from 'react';
import {
  ApplicationRecord,
  EmploymentPeriodRecord,
  LetterheadSettings,
  PersonRecord,
} from '../../types/hr';
import {
  formatDateDDMMYYYY,
  formatDateTimeDDMMYYYYHHMM,
  formatSalaryEgp,
  safePrintText,
} from '../../utils/printFormatters';
import { AR } from '../../strings/ar';
import {
  FormControlFooter,
  FormLetterhead,
  MiniContinuationHeader,
  PrintValue,
  SignatureBlock,
  useA4OverflowSplit,
} from './FormLetterhead';

export interface FormStartProps {
  person: PersonRecord;
  application?: ApplicationRecord | null;
  period: EmploymentPeriodRecord;
  letterhead?: LetterheadSettings;
  printedAt?: string;
}

export const FormStart: React.FC<FormStartProps> = ({
  person,
  application,
  period,
  letterhead,
  printedAt,
}) => {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const stamp = useMemo(() => printedAt || formatDateTimeDDMMYYYYHHMM(), [printedAt]);

  // Salary is read from Manager Decision (application.monthlySalary), falling back to period.monthlySalary
  const approvedSalary =
    application?.monthlySalary !== undefined
      ? application.monthlySalary
      : period.monthlySalary;

  const startNotes = useMemo(() => {
    const parts = [
      safePrintText(application?.managerNotes),
      safePrintText(application?.applicantNotes),
    ].filter(Boolean);
    return parts.join(' — ');
  }, [application?.managerNotes, application?.applicantNotes]);

  const splitToSecondPage = useA4OverflowSplit(
    sheetRef,
    `${period.id}:${startNotes.length}:${person.fullNameEn}`
  );

  const notesBlock = (
    <table className="w-full border-collapse table-fixed text-[9.5pt] mt-2">
      <tbody>
        <tr className="print-avoid-break">
          <th className="w-[40mm] bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800 align-top">
            {AR.forms.fields.notes}
          </th>
          <td className="border border-slate-300 px-2.5 py-2 text-slate-900 align-top">
            {startNotes ? (
              <div className="whitespace-pre-wrap break-words leading-relaxed">
                {startNotes}
              </div>
            ) : (
              <div className="space-y-2 py-1">
                <div className="border-b border-dotted border-slate-400 h-[4.5mm]" />
                <div className="border-b border-dotted border-slate-400 h-[4.5mm]" />
              </div>
            )}
          </td>
        </tr>
      </tbody>
    </table>
  );

  const signatures = (
    <SignatureBlock
      rightBoxLabel={AR.forms.signatures.hrOfficer}
      leftBoxLabel={AR.forms.signatures.generalApproval}
    />
  );

  return (
    <div data-print-ready="true" className="text-slate-900">
      <div ref={sheetRef} className="a4-sheet">
        <div>
          <FormLetterhead
            letterhead={letterhead}
            formTitle={AR.forms.titles.start}
          />

          {/* Prominent New Employee Code Banner */}
          <div className="print-avoid-break mb-3 px-4 py-2.5 border-2 border-[#14476B] bg-slate-50 rounded-xs flex items-center justify-between gap-4">
            <div className="text-[11pt] font-bold text-[#14476B]">
              {AR.forms.fields.employeeCode}
            </div>
            <div
              dir="ltr"
              className="ltr-field font-mono tabular-nums text-[20pt] leading-none font-bold text-[#14476B] px-3 py-1 bg-white border border-[#14476B] rounded-xs"
            >
              {safePrintText(period.employeeCode) || '—'}
            </div>
          </div>

          <table className="w-full border-collapse table-fixed text-[9.5pt]">
            <tbody>
              <tr className="print-avoid-break">
                <th className="w-[40mm] bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                  {AR.forms.fields.fullNameAr}
                </th>
                <td colSpan={3} className="border border-slate-300 px-2.5 py-2 text-slate-900">
                  <PrintValue value={person.fullNameAr} bold />
                </td>
              </tr>

              <tr className="print-avoid-break">
                <th className="bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                  {AR.forms.fields.fullNameEn}
                </th>
                <td colSpan={3} className="border border-slate-300 px-2.5 py-2 text-slate-900">
                  <PrintValue value={person.fullNameEn} ltr />
                </td>
              </tr>

              <tr className="print-avoid-break">
                <th className="bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                  {AR.forms.fields.nationality}
                </th>
                <td className="border border-slate-300 px-2.5 py-2 text-slate-900">
                  <PrintValue
                    value={
                      person.nationalityType === 'egyptian'
                        ? AR.forms.nationalityEgyptian
                        : AR.forms.nationalityForeign
                    }
                  />
                </td>
                <th className="w-[38mm] bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                  {person.nationalityType === 'egyptian'
                    ? AR.forms.fields.nationalId
                    : AR.forms.fields.passportWithCountry}
                </th>
                <td className="border border-slate-300 px-2.5 py-2 text-slate-900">
                  {person.nationalityType === 'egyptian' ? (
                    <PrintValue value={person.nationalId} ltr mono bold />
                  ) : (
                    <div className="flex flex-wrap items-center gap-x-2">
                      <PrintValue value={person.passportNumber} ltr mono bold />
                      {safePrintText(person.passportCountry) && (
                        <span>— {safePrintText(person.passportCountry)}</span>
                      )}
                    </div>
                  )}
                </td>
              </tr>

              <tr className="print-avoid-break">
                <th className="bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                  {AR.forms.fields.department}
                </th>
                <td className="border border-slate-300 px-2.5 py-2 text-slate-900">
                  <PrintValue
                    value={period.department || application?.department}
                    bold
                  />
                </td>
                <th className="bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                  {AR.forms.fields.jobTitle}
                </th>
                <td className="border border-slate-300 px-2.5 py-2 text-slate-900">
                  <PrintValue value={period.jobTitle || application?.jobTitle} bold />
                </td>
              </tr>

              <tr className="print-avoid-break">
                <th className="bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                  {AR.forms.fields.actualStartDate}
                </th>
                <td className="border border-slate-300 px-2.5 py-2 text-slate-900">
                  <PrintValue
                    value={formatDateDDMMYYYY(period.actualStartDate)}
                    ltr
                    bold
                  />
                </td>
                <th className="bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                  {AR.forms.fields.referenceApplicationNumber}
                </th>
                <td className="border border-slate-300 px-2.5 py-2 text-slate-900">
                  <PrintValue value={application?.applicationNumber} ltr mono bold />
                </td>
              </tr>

              <tr className="print-avoid-break">
                <th className="bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                  {AR.forms.fields.monthlySalary}
                </th>
                <td colSpan={3} className="border border-slate-300 px-2.5 py-2 text-slate-900">
                  <PrintValue value={formatSalaryEgp(approvedSalary)} bold />
                </td>
              </tr>
            </tbody>
          </table>

          {!splitToSecondPage && notesBlock}
        </div>

        <div>
          {!splitToSecondPage && signatures}
          <FormControlFooter formNumber="3" printedAt={stamp} />
        </div>
      </div>

      {splitToSecondPage && (
        <div className="a4-sheet print-page-break-before mt-4 print:mt-0">
          <div>
            <MiniContinuationHeader
              formTitle={AR.forms.titles.start}
              applicationNumber={application?.applicationNumber}
            />
            {notesBlock}
          </div>

          <div>
            {signatures}
            <FormControlFooter formNumber="3" printedAt={stamp} />
          </div>
        </div>
      )}
    </div>
  );
};

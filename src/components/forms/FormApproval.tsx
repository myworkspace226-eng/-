import React, { useMemo, useRef } from 'react';
import {
  ApplicationRecord,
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

export interface FormApprovalProps {
  person: PersonRecord;
  application: ApplicationRecord;
  letterhead?: LetterheadSettings;
  printedAt?: string;
}

export const FormApproval: React.FC<FormApprovalProps> = ({
  person,
  application,
  letterhead,
  printedAt,
}) => {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const stamp = useMemo(() => printedAt || formatDateTimeDDMMYYYYHHMM(), [printedAt]);

  const isApproved =
    application.status === 'معتمد' || application.status === 'باشر';
  const decisionDisplay = isApproved
    ? AR.forms.fields.approvedStatusLabel
    : application.status;

  const managerNotesText = safePrintText(application.managerNotes);

  const splitToSecondPage = useA4OverflowSplit(
    sheetRef,
    `${application.id}:${application.status}:${managerNotesText.length}:${person.fullNameEn}`
  );

  const managerNotesBlock = (
    <table className="w-full border-collapse table-fixed text-[9.5pt] mt-2">
      <tbody>
        <tr className="print-avoid-break">
          <th className="w-[40mm] bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800 align-top">
            {AR.forms.fields.managerNotes}
          </th>
          <td className="border border-slate-300 px-2.5 py-2 text-slate-900 align-top">
            {managerNotesText ? (
              <div className="whitespace-pre-wrap break-words leading-relaxed">
                {managerNotesText}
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

  const explicitNotice = (
    <div className="print-avoid-break mt-3 px-3 py-2 border-2 border-[#14476B] bg-slate-50 rounded-xs text-center text-[10pt] font-bold text-[#14476B]">
      {AR.forms.approvalNotStartNotice}
    </div>
  );

  const signatures = (
    <SignatureBlock
      rightBoxLabel={AR.forms.signatures.factoryManager}
      leftBoxLabel={AR.forms.signatures.hrApproval}
    />
  );

  return (
    <div data-print-ready="true" className="text-slate-900">
      <div ref={sheetRef} className="a4-sheet">
        <div>
          <FormLetterhead
            letterhead={letterhead}
            formTitle={AR.forms.titles.approval}
          />

          <table className="w-full border-collapse table-fixed text-[9.5pt]">
            <tbody>
              <tr className="print-avoid-break">
                <th className="w-[40mm] bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                  {AR.forms.fields.applicationNumber}
                </th>
                <td className="border border-slate-300 px-2.5 py-2 text-slate-900">
                  <PrintValue value={application.applicationNumber} ltr mono bold />
                </td>
                <th className="w-[38mm] bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                  {AR.forms.fields.registrationDate}
                </th>
                <td className="border border-slate-300 px-2.5 py-2 text-slate-900">
                  <PrintValue
                    value={formatDateDDMMYYYY(application.registrationDate)}
                    ltr
                    bold
                  />
                </td>
              </tr>

              <tr className="print-avoid-break">
                <th className="bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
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
                <th className="bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                  {AR.forms.fields.interviewDate}
                </th>
                <td className="border border-slate-300 px-2.5 py-2 text-slate-900">
                  {safePrintText(application.interviewDate) ? (
                    <PrintValue
                      value={formatDateDDMMYYYY(application.interviewDate)}
                      ltr
                    />
                  ) : (
                    <span className="text-slate-600">{AR.forms.fields.notRecorded}</span>
                  )}
                </td>
              </tr>

              <tr className="print-avoid-break">
                <th className="bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                  {AR.forms.fields.decisionStatus}
                </th>
                <td
                  colSpan={isApproved ? 1 : 3}
                  className="border border-slate-300 px-2.5 py-2 text-slate-900"
                >
                  <span
                    className={`inline-block px-2.5 py-0.5 text-[9.5pt] font-bold border rounded-xs ${
                      isApproved
                        ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                        : application.status === 'مرفوض'
                          ? 'bg-red-50 border-red-400 text-red-900'
                          : 'bg-amber-50 border-amber-400 text-amber-900'
                    }`}
                  >
                    {decisionDisplay}
                  </span>
                </td>

                {isApproved && (
                  <>
                    <th className="bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                      {AR.forms.fields.approvalDate}
                    </th>
                    <td className="border border-slate-300 px-2.5 py-2 text-slate-900">
                      <PrintValue
                        value={formatDateDDMMYYYY(application.approvalDate)}
                        ltr
                        bold
                      />
                    </td>
                  </>
                )}
              </tr>

              {isApproved ? (
                <>
                  <tr className="print-avoid-break">
                    <th className="bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                      {AR.forms.fields.department}
                    </th>
                    <td className="border border-slate-300 px-2.5 py-2 text-slate-900">
                      <PrintValue value={application.department} bold />
                    </td>
                    <th className="bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                      {AR.forms.fields.jobTitle}
                    </th>
                    <td className="border border-slate-300 px-2.5 py-2 text-slate-900">
                      <PrintValue value={application.jobTitle} bold />
                    </td>
                  </tr>

                  <tr className="print-avoid-break">
                    <th className="bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                      {AR.forms.fields.monthlySalary}
                    </th>
                    <td colSpan={3} className="border border-slate-300 px-2.5 py-2 text-slate-900">
                      <PrintValue
                        value={formatSalaryEgp(application.monthlySalary)}
                        bold
                      />
                    </td>
                  </tr>
                </>
              ) : (
                <tr className="print-avoid-break">
                  <th className="bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800 align-top">
                    {AR.forms.fields.rejectionOrNoShowReason}
                  </th>
                  <td colSpan={3} className="border border-slate-300 px-2.5 py-2 text-slate-900">
                    <PrintValue
                      value={application.rejectionOrNoShowReason}
                      multiline
                      bold
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          {!splitToSecondPage && managerNotesBlock}
          {!splitToSecondPage && explicitNotice}
        </div>

        <div>
          {!splitToSecondPage && signatures}
          <FormControlFooter formNumber="2" printedAt={stamp} />
        </div>
      </div>

      {splitToSecondPage && (
        <div className="a4-sheet print-page-break-before mt-4 print:mt-0">
          <div>
            <MiniContinuationHeader
              formTitle={AR.forms.titles.approval}
              applicationNumber={application.applicationNumber}
            />
            {managerNotesBlock}
            {explicitNotice}
          </div>

          <div>
            {signatures}
            <FormControlFooter formNumber="2" printedAt={stamp} />
          </div>
        </div>
      )}
    </div>
  );
};

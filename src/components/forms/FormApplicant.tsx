import React, { useMemo, useRef } from 'react';
import {
  ApplicationRecord,
  LetterheadSettings,
  PersonRecord,
} from '../../types/hr';
import { parseEgyptianNationalId } from '../../utils/validation';
import {
  formatDateDDMMYYYY,
  formatDateTimeDDMMYYYYHHMM,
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

export interface FormApplicantProps {
  person: PersonRecord;
  application: ApplicationRecord;
  letterhead?: LetterheadSettings;
  printedAt?: string;
}

export const FormApplicant: React.FC<FormApplicantProps> = ({
  person,
  application,
  letterhead,
  printedAt,
}) => {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const stamp = useMemo(() => printedAt || formatDateTimeDDMMYYYYHHMM(), [printedAt]);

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

  const combinedNotes = useMemo(() => {
    const parts = [
      safePrintText(person.notes),
      safePrintText(application.applicantNotes),
      safePrintText(application.rehireExceptionNote)
        ? `موافقة استثنائية: ${safePrintText(application.rehireExceptionNote)}`
        : '',
    ].filter(Boolean);
    return parts.join(' — ');
  }, [person.notes, application.applicantNotes, application.rehireExceptionNote]);

  const educationValue =
    safePrintText(application.educationLevel) || safePrintText(person.educationLevel);
  const stationValue =
    safePrintText(application.stationAtApplication) || safePrintText(person.station);
  const previousJobValue =
    safePrintText(application.previousJobAtApplication) || safePrintText(person.previousJob);

  const splitToSecondPage = useA4OverflowSplit(
    sheetRef,
    `${application.id}:${combinedNotes.length}:${person.fullNameEn}`
  );

  const notesBlock = (
    <table className="w-full border-collapse table-fixed text-[9.5pt] mt-2">
      <tbody>
        <tr className="print-avoid-break">
          <th className="w-[36mm] bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800 align-top">
            {AR.forms.fields.notes}
          </th>
          <td className="border border-slate-300 px-2.5 py-2 text-slate-900 align-top min-h-[16mm]">
            {combinedNotes ? (
              <div className="whitespace-pre-wrap break-words leading-relaxed">
                {combinedNotes}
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
      rightBoxLabel={AR.forms.signatures.applicant}
      leftBoxLabel={AR.forms.signatures.hrOfficer}
    />
  );

  return (
    <div data-print-ready="true" className="text-slate-900">
      <div ref={sheetRef} className="a4-sheet">
        <div>
          <FormLetterhead
            letterhead={letterhead}
            formTitle={AR.forms.titles.applicant}
          />

          <table className="w-full border-collapse table-fixed text-[9.5pt]">
            <tbody>
              <tr className="print-avoid-break">
                <th className="w-[36mm] bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                  {AR.forms.fields.applicationNumber}
                </th>
                <td className="border border-slate-300 px-2.5 py-2 text-slate-900">
                  <PrintValue value={application.applicationNumber} ltr mono bold />
                </td>
                <th className="w-[36mm] bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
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
                <th className="bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                  {person.nationalityType === 'egyptian'
                    ? AR.forms.fields.nationalId
                    : AR.forms.fields.passportWithCountry}
                </th>
                <td className="border border-slate-300 px-2.5 py-2 text-slate-900">
                  {person.nationalityType === 'egyptian' ? (
                    <PrintValue value={person.nationalId} ltr mono bold />
                  ) : (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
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
                  {AR.forms.fields.birthDate}
                </th>
                <td className="border border-slate-300 px-2.5 py-2 text-slate-900">
                  <PrintValue value={birthDateFormatted} ltr />
                </td>
                <th className="bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                  {AR.forms.fields.phone}
                </th>
                <td className="border border-slate-300 px-2.5 py-2 text-slate-900">
                  <PrintValue value={person.phone} ltr mono bold />
                </td>
              </tr>

              <tr className="print-avoid-break">
                <th className="bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                  {AR.forms.fields.address}
                </th>
                <td colSpan={3} className="border border-slate-300 px-2.5 py-2 text-slate-900">
                  <PrintValue value={person.address} />
                </td>
              </tr>

              <tr className="print-avoid-break">
                <th className="bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                  {AR.forms.fields.educationLevel}
                </th>
                <td className="border border-slate-300 px-2.5 py-2 text-slate-900">
                  <PrintValue value={educationValue} />
                </td>
                <th className="bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                  {AR.forms.fields.station}
                </th>
                <td className="border border-slate-300 px-2.5 py-2 text-slate-900">
                  <PrintValue value={stationValue} />
                </td>
              </tr>

              <tr className="print-avoid-break">
                <th className="bg-slate-100 border border-slate-300 px-2.5 py-2 text-right font-bold text-slate-800">
                  {AR.forms.fields.previousJob}
                </th>
                <td colSpan={3} className="border border-slate-300 px-2.5 py-2 text-slate-900">
                  <PrintValue value={previousJobValue} />
                </td>
              </tr>
            </tbody>
          </table>

          {!splitToSecondPage && notesBlock}
        </div>

        <div>
          {!splitToSecondPage && signatures}
          <FormControlFooter formNumber="1" printedAt={stamp} />
        </div>
      </div>

      {splitToSecondPage && (
        <div className="a4-sheet print-page-break-before mt-4 print:mt-0">
          <div>
            <MiniContinuationHeader
              formTitle={AR.forms.titles.applicant}
              applicationNumber={application.applicationNumber}
            />
            {notesBlock}
          </div>

          <div>
            {signatures}
            <FormControlFooter formNumber="1" printedAt={stamp} />
          </div>
        </div>
      )}
    </div>
  );
};

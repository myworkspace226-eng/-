import React from 'react';
import {
  ApplicationRecord,
  CustomSection,
  EmploymentPeriodRecord,
  FormId,
  PersonRecord,
  PrintTheme,
  PrintexDatabase,
} from '../../types/hr';
import { AR } from '../../strings/ar';
import { FormHiring } from './FormHiring';

export interface ResolvedFormRecords {
  person: PersonRecord;
  application: ApplicationRecord;
  period?: EmploymentPeriodRecord;
}

export function resolveFormRecords(
  db: PrintexDatabase,
  formId: FormId | string,
  recordId: string
): { ok: true; data: ResolvedFormRecords } | { ok: false; error: string } {
  if (!recordId || (formId !== 'hiring' && formId !== 'approval')) {
    return { ok: false, error: AR.forms.preview.invalidRouteError };
  }

  let application = db.applications.find((a) => a.id === recordId);
  let period: EmploymentPeriodRecord | undefined;

  if (!application) {
    period = db.employmentPeriods.find((p) => p.id === recordId);
    if (period?.applicationId) {
      application = db.applications.find((a) => a.id === period!.applicationId);
    }
  }

  if (!application) {
    return { ok: false, error: AR.forms.disabledReasons.saveApplicationFirst };
  }

  if (application.status === 'جديد') {
    return {
      ok: false,
      error: AR.forms.disabledReasons.recordManagerDecisionFirst,
    };
  }

  if (application.status === 'مرفوض' || application.status === 'لم يحضر') {
    return {
      ok: false,
      error: AR.forms.disabledReasons.rejectedOrNoShowBlocked,
    };
  }

  if (!period && application.employmentPeriodId) {
    period = db.employmentPeriods.find(
      (p) => p.id === application!.employmentPeriodId
    );
  }

  const person = db.people.find((p) => p.id === application!.personId);
  if (!person) {
    return { ok: false, error: AR.forms.preview.invalidRouteError };
  }

  return {
    ok: true,
    data: {
      person,
      application,
      period,
    },
  };
}

interface FormPrintRendererProps {
  db: PrintexDatabase;
  formId: FormId | string;
  recordId: string;
  printedAt?: string;
  theme?: PrintTheme;
  customSections?: CustomSection[];
}

export const FormPrintRenderer: React.FC<FormPrintRendererProps> = ({
  db,
  formId,
  recordId,
  printedAt,
  theme,
  customSections,
}) => {
  const resolved = resolveFormRecords(db, formId, recordId);

  if (!resolved.ok) {
    return (
      <div
        data-print-error="true"
        data-error-message={resolved.error}
        className="p-8 bg-white text-center text-sm font-semibold text-red-800"
      >
        {resolved.error}
      </div>
    );
  }

  const { person, application, period } = resolved.data;
  const letterhead = db.settings.letterhead;

  return (
    <FormHiring
      person={person}
      application={application}
      period={period}
      letterhead={letterhead}
      printedAt={printedAt}
      theme={theme ?? db.settings.printTheme}
      customSections={customSections ?? db.settings.customSections}
    />
  );
};


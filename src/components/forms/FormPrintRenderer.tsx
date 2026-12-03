import React from 'react';
import {
  ApplicationRecord,
  EmploymentPeriodRecord,
  FormId,
  PersonRecord,
  PrintexDatabase,
} from '../../types/hr';
import { AR } from '../../strings/ar';
import { FormApplicant } from './FormApplicant';
import { FormApproval } from './FormApproval';
import { FormStart } from './FormStart';

export interface ResolvedFormRecords {
  person: PersonRecord;
  application: ApplicationRecord;
  period?: EmploymentPeriodRecord;
}

export function resolveFormRecords(
  db: PrintexDatabase,
  formId: FormId,
  recordId: string
): { ok: true; data: ResolvedFormRecords } | { ok: false; error: string } {
  if (!recordId) {
    return { ok: false, error: AR.forms.preview.invalidRouteError };
  }

  let application: ApplicationRecord | undefined;
  let period: EmploymentPeriodRecord | undefined;

  if (formId === 'start') {
    period = db.employmentPeriods.find((p) => p.id === recordId);
    if (period?.applicationId) {
      application = db.applications.find((a) => a.id === period!.applicationId);
    }
    if (!application) {
      application = db.applications.find((a) => a.id === recordId);
      if (application?.employmentPeriodId) {
        period = db.employmentPeriods.find(
          (p) => p.id === application!.employmentPeriodId
        );
      }
    }
    if (!application || !period || application.status !== 'باشر') {
      return { ok: false, error: AR.forms.disabledReasons.recordStartWorkFirst };
    }
  } else {
    application = db.applications.find((a) => a.id === recordId);
    if (!application) {
      return { ok: false, error: AR.forms.disabledReasons.saveApplicationFirst };
    }
    if (formId === 'approval' && application.status === 'جديد') {
      return {
        ok: false,
        error: AR.forms.disabledReasons.recordManagerDecisionFirst,
      };
    }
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
  formId: FormId;
  recordId: string;
  printedAt?: string;
}

export const FormPrintRenderer: React.FC<FormPrintRendererProps> = ({
  db,
  formId,
  recordId,
  printedAt,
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

  switch (formId) {
    case 'applicant':
      return (
        <FormApplicant
          person={person}
          application={application}
          letterhead={letterhead}
          printedAt={printedAt}
        />
      );
    case 'approval':
      return (
        <FormApproval
          person={person}
          application={application}
          letterhead={letterhead}
          printedAt={printedAt}
        />
      );
    case 'start':
      return (
        <FormStart
          person={person}
          application={application}
          period={period!}
          letterhead={letterhead}
          printedAt={printedAt}
        />
      );
  }
};

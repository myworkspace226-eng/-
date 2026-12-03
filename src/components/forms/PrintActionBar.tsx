import React, { useState } from 'react';
import { Printer } from 'lucide-react';
import {
  ApplicationRecord,
  EmploymentPeriodRecord,
  FormId,
  PrintexDatabase,
} from '../../types/hr';
import { AR } from '../../strings/ar';
import { PrintPreviewModal } from '../PrintPreviewModal';

interface PrintActionBarProps {
  db: PrintexDatabase;
  application?: ApplicationRecord | null;
  period?: EmploymentPeriodRecord | null;
  isReadOnly: boolean;
  onCommitDatabase: (nextDb: PrintexDatabase) => Promise<void>;
  compact?: boolean;
}

export const PrintActionBar: React.FC<PrintActionBarProps> = ({
  db,
  application,
  period,
  isReadOnly,
  onCommitDatabase,
  compact = false,
}) => {
  const [previewTarget, setPreviewTarget] = useState<{
    formId: FormId;
    recordId: string;
  } | null>(null);

  const canPrintForm1 = Boolean(application?.id);
  const canPrintForm2 = Boolean(application?.id && application.status !== 'جديد');

  const resolvedPeriod =
    period ||
    (application?.employmentPeriodId
      ? db.employmentPeriods.find((p) => p.id === application.employmentPeriodId)
      : undefined);

  const canPrintForm3 = Boolean(
    application?.id && application.status === 'باشر' && resolvedPeriod?.id
  );

  const items: Array<{
    formId: FormId;
    label: string;
    enabled: boolean;
    disabledReason: string;
    recordId: string;
  }> = [
    {
      formId: 'applicant',
      label: AR.forms.buttons.applicant,
      enabled: canPrintForm1,
      disabledReason: AR.forms.disabledReasons.saveApplicationFirst,
      recordId: application?.id || '',
    },
    {
      formId: 'approval',
      label: AR.forms.buttons.approval,
      enabled: canPrintForm2,
      disabledReason: !canPrintForm1
        ? AR.forms.disabledReasons.saveApplicationFirst
        : AR.forms.disabledReasons.recordManagerDecisionFirst,
      recordId: application?.id || '',
    },
    {
      formId: 'start',
      label: AR.forms.buttons.start,
      enabled: canPrintForm3,
      disabledReason: !canPrintForm1
        ? AR.forms.disabledReasons.saveApplicationFirst
        : !canPrintForm2
          ? AR.forms.disabledReasons.recordManagerDecisionFirst
          : AR.forms.disabledReasons.recordStartWorkFirst,
      recordId: resolvedPeriod?.id || '',
    },
  ];

  return (
    <>
      <div
        className={`${
          compact
            ? 'p-2.5 bg-slate-50 border border-slate-200 rounded'
            : 'p-3.5 bg-white border border-slate-200 rounded-md'
        } space-y-2`}
      >
        <div className="flex items-center gap-1.5 text-xs font-bold text-[#14476B]">
          <Printer className="w-3.5 h-3.5 shrink-0" />
          <span>{AR.forms.buttons.barTitle}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          {items.map((item) => (
            <div key={item.formId} className="space-y-1">
              <button
                type="button"
                disabled={!item.enabled}
                title={item.enabled ? item.label : item.disabledReason}
                onClick={() => {
                  if (!item.enabled || !item.recordId) return;
                  setPreviewTarget({
                    formId: item.formId,
                    recordId: item.recordId,
                  });
                }}
                className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border transition-colors whitespace-nowrap ${
                  item.enabled
                    ? 'bg-[#14476B] text-white border-[#14476B] hover:bg-[#0F3856]'
                    : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                }`}
              >
                <Printer className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
              {!item.enabled && (
                <div className="text-[11px] text-slate-500 leading-snug">
                  {item.disabledReason}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {previewTarget && (
        <PrintPreviewModal
          db={db}
          formId={previewTarget.formId}
          recordId={previewTarget.recordId}
          isReadOnly={isReadOnly}
          onCommitDatabase={onCommitDatabase}
          onClose={() => setPreviewTarget(null)}
        />
      )}
    </>
  );
};

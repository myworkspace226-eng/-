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
  isReadOnly,
  onCommitDatabase,
  compact = false,
}) => {
  const [previewTarget, setPreviewTarget] = useState<{
    formId: FormId;
    recordId: string;
  } | null>(null);

  const isSaved = Boolean(application?.id);
  const isApprovedOrStarted =
    isSaved && (application?.status === 'معتمد' || application?.status === 'باشر');

  let disabledReason = '';
  if (!isSaved) {
    disabledReason = AR.forms.disabledReasons.saveApplicationFirst;
  } else if (application?.status === 'جديد') {
    disabledReason = AR.forms.disabledReasons.recordManagerDecisionFirst;
  } else if (application?.status === 'مرفوض' || application?.status === 'لم يحضر') {
    disabledReason = AR.forms.disabledReasons.rejectedOrNoShowBlocked;
  }

  return (
    <>
      <div
        className={`${
          compact
            ? 'p-2.5 bg-slate-50 border border-slate-200 rounded'
            : 'p-3.5 bg-white border border-slate-200 rounded-md'
        } flex flex-wrap items-center justify-between gap-3`}
      >
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#14476B]">
            <Printer className="w-3.5 h-3.5 shrink-0" />
            <span>{AR.forms.buttons.barTitle}</span>
          </div>
          {!isApprovedOrStarted && disabledReason && (
            <div className="text-[11px] text-slate-500 leading-snug">
              {disabledReason}
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={!isApprovedOrStarted}
          title={isApprovedOrStarted ? AR.forms.buttons.hiring : disabledReason}
          onClick={() => {
            if (!isApprovedOrStarted || !application?.id) return;
            setPreviewTarget({
              formId: 'hiring',
              recordId: application.id,
            });
          }}
          className={`inline-flex items-center justify-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded border transition-colors whitespace-nowrap ${
            isApprovedOrStarted
              ? 'bg-[#14476B] text-white border-[#14476B] hover:bg-[#0F3856]'
              : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
          }`}
        >
          <Printer className="w-3.5 h-3.5 shrink-0" />
          <span>{AR.forms.buttons.hiring}</span>
        </button>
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


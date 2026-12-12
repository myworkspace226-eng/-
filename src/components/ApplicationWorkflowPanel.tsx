import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  UserCheck,
  Briefcase,
  XCircle,
  Clock,
  Layers,
  Save,
  FileCheck2,
  Trash2,
} from 'lucide-react';
import {
  ApplicationCategory,
  ApplicationKind,
  ApplicationRecord,
  AttachmentRecord,
  DocumentChecklistItem,
  PracticalTestStatus,
  PrintexDatabase,
} from '../types/hr';
import {
  applyManagerDecision,
  formatApplicationKindBadge,
  inspectEmployeeCode,
  resolveApplicationKind,
  softDeleteApplication,
  startEmploymentPeriod,
  updateApplicationKind,
  updateApplicationSalary,
} from '../services/hrOperations';
import {
  MAX_CUSTOM_VALUE_LEN,
  sanitizeCustomValues,
  sanitizePrintSections,
  storageService,
} from '../services/storageService';
import {
  getTodayISO,
  pickGendered,
  suggestNextEmployeeCode,
} from '../utils/validation';
import { displayStatus, resolvePersonGender } from '../utils/printFormatters';
import { PrintActionBar } from './forms/PrintActionBar';
import {
  DocumentsEditor,
  PendingAttachment,
  applyApplicationDocumentsUpdate,
  deleteAttachmentFileBridge,
  normalizeDocumentsChecklist,
  summarizeDocumentsChanges,
} from './DocumentsEditor';
import { DeleteConfirmationModal } from './TrashSection';
import { AR } from '../strings/ar';

export function updateApplicationCustomValues(
  db: PrintexDatabase,
  applicationId: string,
  displayedFieldIds: string[],
  draftValues: Record<string, string>
): PrintexDatabase {
  const existingApp = db.applications.find((a) => a.id === applicationId);
  if (!existingApp) {
    throw new Error('الطلب المطلوب غير موجود.');
  }

  const merged: Record<string, string> = {
    ...sanitizeCustomValues(existingApp.customValues),
  };

  for (const fieldId of displayedFieldIds) {
    const raw = draftValues[fieldId] ?? '';
    const cleaned = raw.trim().slice(0, MAX_CUSTOM_VALUE_LEN);
    if (cleaned) {
      merged[fieldId] = cleaned;
    } else {
      delete merged[fieldId];
    }
  }

  const now = new Date().toISOString();
  return {
    ...db,
    lastModified: now,
    applications: db.applications.map((a) =>
      a.id === applicationId
        ? {
            ...a,
            customValues: merged,
            updatedAt: now,
          }
        : a
    ),
  };
}

interface ApplicationWorkflowPanelProps {
  db: PrintexDatabase;
  applicationId: string;
  isReadOnly: boolean;
  onCommitDatabase: (nextDb: PrintexDatabase) => Promise<void>;
  showPrintBar?: boolean;
}

export const ApplicationWorkflowPanel: React.FC<ApplicationWorkflowPanelProps> = ({
  db,
  applicationId,
  isReadOnly,
  onCommitDatabase,
  showPrintBar = true,
}) => {
  const application = useMemo(
    () => db.applications.find((a) => a.id === applicationId) || null,
    [db.applications, applicationId]
  );

  const person = useMemo(
    () => (application ? db.people.find((p) => p.id === application.personId) || null : null),
    [db.people, application]
  );

  const linkedPeriod = useMemo(
    () =>
      application?.employmentPeriodId
        ? db.employmentPeriods.find((p) => p.id === application.employmentPeriodId) || null
        : null,
    [db.employmentPeriods, application]
  );

  const personActivePeriod = useMemo(() => {
    if (!person) return null;
    return (
      db.employmentPeriods.find(
        (p) => !p.archived && p.personId === person.id && p.status === 'نشط'
      ) || null
    );
  }, [db.employmentPeriods, person]);

  // Manager Decision Form State
  const [decision, setDecision] = useState<'معتمد' | 'مرفوض' | 'لم يحضر'>('معتمد');
  const [category, setCategory] = useState<ApplicationCategory | ''>('');
  const [practicalTest, setPracticalTest] = useState<PracticalTestStatus | ''>('');
  const [interviewDate, setInterviewDate] = useState('');
  const [department, setDepartment] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [monthlySalary, setMonthlySalary] = useState('');
  const [approvalDate, setApprovalDate] = useState(getTodayISO());
  const [managerNotes, setManagerNotes] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [decisionErrors, setDecisionErrors] = useState<Record<string, string>>({});
  const [decisionSavedMsg, setDecisionSavedMsg] = useState(false);
  const [isSavingDecision, setIsSavingDecision] = useState(false);

  // Independent Salary Update State (editable anytime, including after started)
  const [salaryEditInput, setSalaryEditInput] = useState('');
  const [salaryEditError, setSalaryEditError] = useState<string | null>(null);
  const [salaryEditSavedMsg, setSalaryEditSavedMsg] = useState(false);
  const [isSavingSalary, setIsSavingSalary] = useState(false);

  // Start Work Form State
  const suggestedCode = useMemo(() => suggestNextEmployeeCode(db), [db]);
  const [actualStartDate, setActualStartDate] = useState(getTodayISO());
  const [employeeCodeInput, setEmployeeCodeInput] = useState(String(suggestedCode));
  const [startError, setStartError] = useState<string | null>(null);
  const [isStartingWork, setIsStartingWork] = useState(false);

  // Custom Sections Values State
  const safeCustomSections = useMemo(
    () =>
      sanitizePrintSections(db.settings.customSections).filter(
        (s) => s.fields.length > 0
      ),
    [db.settings.customSections]
  );
  const displayedFieldIds = useMemo(
    () => safeCustomSections.flatMap((s) => s.fields.map((f) => f.id)),
    [safeCustomSections]
  );
  const [customValuesDraft, setCustomValuesDraft] = useState<Record<string, string>>({});
  const [isSavingCustomValues, setIsSavingCustomValues] = useState(false);
  const [customValuesSavedMsg, setCustomValuesSavedMsg] = useState(false);
  const [customValuesErr, setCustomValuesErr] = useState<string | null>(null);

  const kindMeta = useMemo(
    () =>
      application
        ? resolveApplicationKind(db, application, person || undefined)
        : { kind: 'new' as ApplicationKind, previousPeriodsCount: 0, isInferred: true },
    [db, application, person]
  );
  const [isEditingKind, setIsEditingKind] = useState(false);
  const [kindDraft, setKindDraft] = useState<ApplicationKind>('new');
  const [isSavingKind, setIsSavingKind] = useState(false);
  const [kindEditErr, setKindEditErr] = useState<string | null>(null);

  // Documents Checklist & Attachments Post-Registration Editor State
  const [isEditingDocs, setIsEditingDocs] = useState(false);
  const [docsChecklistDraft, setDocsChecklistDraft] = useState<DocumentChecklistItem[]>([]);
  const [docsMarkedForDeleteIds, setDocsMarkedForDeleteIds] = useState<string[]>([]);
  const [docsPendingAttachments, setDocsPendingAttachments] = useState<PendingAttachment[]>([]);
  const [isCompressingDocs, setIsCompressingDocs] = useState(false);
  const [isSavingDocs, setIsSavingDocs] = useState(false);
  const [docsSaveError, setDocsSaveError] = useState<string | null>(null);
  const [docsSavedMsg, setDocsSavedMsg] = useState<string | null>(null);

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isDeletingApp, setIsDeletingApp] = useState(false);
  const [deleteAppError, setDeleteAppError] = useState<string | null>(null);

  useEffect(() => {
    setIsEditingDocs(false);
    setDocsMarkedForDeleteIds([]);
    setDocsPendingAttachments([]);
    setDocsSaveError(null);
    setDocsSavedMsg(null);
    setIsDeleteModalOpen(false);
    setDeleteAppError(null);
  }, [application?.id]);

  useEffect(() => {
    if (!application) return;
    if (application.status === 'مرفوض' || application.status === 'لم يحضر') {
      setDecision(application.status);
    } else {
      setDecision('معتمد');
    }
    setCategory(application.category || '');
    setPracticalTest(application.practicalTest || '');
    setInterviewDate(application.interviewDate || '');
    setDepartment(application.department || db.settings.departments[0] || '');
    setJobTitle(application.jobTitle || db.settings.jobTitles[0] || '');
    const initialSalaryStr =
      application.monthlySalary !== undefined ? String(application.monthlySalary) : '';
    setMonthlySalary(initialSalaryStr);
    setSalaryEditInput(initialSalaryStr);
    setApprovalDate(application.approvalDate || getTodayISO());
    setManagerNotes(application.managerNotes || '');
    setRejectionReason(application.rejectionOrNoShowReason || '');
    setDecisionErrors({});
    setDecisionSavedMsg(false);
    setSalaryEditError(null);
    setSalaryEditSavedMsg(false);
    setStartError(null);
    setCustomValuesDraft(sanitizeCustomValues(application.customValues));
    setCustomValuesSavedMsg(false);
    setCustomValuesErr(null);
    setIsEditingKind(false);
    setKindDraft(kindMeta.kind);
    setKindEditErr(null);
    setDocsChecklistDraft(
      normalizeDocumentsChecklist(
        db.settings.documentItems,
        application.documentsChecklist
      )
    );
  }, [
    application?.id,
    application?.status,
    application?.monthlySalary,
    application?.customValues,
    application?.documentsChecklist,
    db.settings.documentItems,
    kindMeta.kind,
  ]);

  useEffect(() => {
    setEmployeeCodeInput(String(suggestedCode));
  }, [suggestedCode, applicationId]);

  const docsHasUnsavedChanges = useMemo(() => {
    if (!application) return false;
    if (docsMarkedForDeleteIds.length > 0 || docsPendingAttachments.length > 0) {
      return true;
    }
    const baseChecklist = normalizeDocumentsChecklist(
      db.settings.documentItems,
      application.documentsChecklist
    );
    const nextChecklist = normalizeDocumentsChecklist(
      db.settings.documentItems,
      docsChecklistDraft
    ).map((item) => ({
      ...item,
      note: item.note.trim(),
    }));
    const existingAttachments = Array.isArray(application.attachments)
      ? application.attachments
      : [];
    return summarizeDocumentsChanges(
      baseChecklist,
      nextChecklist,
      existingAttachments,
      existingAttachments
    ).changed;
  }, [
    application,
    db.settings.documentItems,
    docsChecklistDraft,
    docsMarkedForDeleteIds,
    docsPendingAttachments,
  ]);

  const personGender = person ? resolvePersonGender(person) : undefined;

  if (!application || !person) {
    return null;
  }

  const parsedCode = Number(employeeCodeInput.trim());
  const codeInspection = useMemo(() => {
    if (!employeeCodeInput.trim() || !Number.isInteger(parsedCode) || parsedCode <= 0) {
      return null;
    }
    return inspectEmployeeCode(db, parsedCode);
  }, [db, employeeCodeInput, parsedCode]);

  const handleSaveDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;

    const errs: Record<string, string> = {};
    if (decision === 'معتمد') {
      if (!department.trim()) errs.department = 'اختر القسم المطلوب.';
      if (!jobTitle.trim()) errs.jobTitle = 'اختر الوظيفة المطلوبة.';
      if (monthlySalary.trim()) {
        const salaryNum = Number(monthlySalary.trim());
        if (!Number.isFinite(salaryNum) || salaryNum <= 0) {
          errs.monthlySalary = AR.workflow.salaryInvalidError;
        }
      }
      if (!approvalDate) errs.approvalDate = 'تاريخ الموافقة مطلوب.';
    } else {
      if (!rejectionReason.trim()) {
        errs.rejectionReason = 'ملاحظة السبب إلزامية عند الرفض أو عدم الحضور.';
      }
    }

    if (Object.keys(errs).length > 0) {
      setDecisionErrors(errs);
      setDecisionSavedMsg(false);
      return;
    }

    setIsSavingDecision(true);
    setDecisionErrors({});
    try {
      const nextDb = applyManagerDecision(db, {
        applicationId: application.id,
        decision,
        category: category || undefined,
        practicalTest: practicalTest || undefined,
        interviewDate: interviewDate || undefined,
        department,
        jobTitle,
        monthlySalary:
          decision === 'معتمد' && monthlySalary.trim()
            ? Number(monthlySalary.trim())
            : undefined,
        approvalDate: decision === 'معتمد' ? approvalDate : undefined,
        managerNotes,
        rejectionOrNoShowReason: decision !== 'معتمد' ? rejectionReason : undefined,
      });
      await onCommitDatabase(nextDb);
      setDecisionSavedMsg(true);
    } catch (err) {
      setDecisionErrors({
        general: err instanceof Error ? err.message : 'تعذر حفظ قرار المدير.',
      });
    } finally {
      setIsSavingDecision(false);
    }
  };

  const handleSaveIndependentSalary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;

    let parsedSalary: number | undefined;
    if (salaryEditInput.trim()) {
      const num = Number(salaryEditInput.trim());
      if (!Number.isFinite(num) || num <= 0) {
        setSalaryEditError(AR.workflow.salaryInvalidError);
        setSalaryEditSavedMsg(false);
        return;
      }
      parsedSalary = num;
    }

    setIsSavingSalary(true);
    setSalaryEditError(null);
    setSalaryEditSavedMsg(false);
    try {
      const nextDb = updateApplicationSalary(db, {
        applicationId: application.id,
        monthlySalary: parsedSalary,
      });
      await onCommitDatabase(nextDb);
      setSalaryEditSavedMsg(true);
    } catch (err) {
      setSalaryEditError(
        err instanceof Error ? err.message : 'تعذر حفظ الراتب.'
      );
    } finally {
      setIsSavingSalary(false);
    }
  };

  const handleStartWork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;

    if (personActivePeriod) {
      setStartError(
        `${pickGendered('workflowActiveConflictPrefix', personGender)} (${personActivePeriod.employeeCode}) ${pickGendered('workflowActiveConflictSuffix', personGender)}`
      );
      return;
    }
    if (!actualStartDate) {
      setStartError('تاريخ بدء العمل الفعلي مطلوب.');
      return;
    }
    if (!Number.isInteger(parsedCode) || parsedCode <= 0) {
      setStartError(AR.workflow.codeInvalidError);
      return;
    }
    if (codeInspection?.activeConflictPeriod) {
      setStartError(
        `${AR.workflow.codeActiveConflictPrefix} ${
          codeInspection.activeConflictPerson?.fullNameAr || '—'
        }`
      );
      return;
    }

    setIsStartingWork(true);
    setStartError(null);
    try {
      const nextDb = startEmploymentPeriod(db, {
        applicationId: application.id,
        actualStartDate,
        employeeCode: parsedCode,
      });
      await onCommitDatabase(nextDb);
    } catch (err) {
      setStartError(
        err instanceof Error ? err.message : 'تعذر تسجيل بدء العمل وفتح فترة العمل.'
      );
    } finally {
      setIsStartingWork(false);
    }
  };

  const commitCustomValues = async (draftToCommit: Record<string, string>) => {
    if (isReadOnly || isSavingCustomValues) return;
    setIsSavingCustomValues(true);
    setCustomValuesErr(null);
    setCustomValuesSavedMsg(false);
    try {
      const nextDb = updateApplicationCustomValues(
        db,
        application.id,
        displayedFieldIds,
        draftToCommit
      );
      await onCommitDatabase(nextDb);
      setCustomValuesSavedMsg(true);
    } catch (err) {
      setCustomValuesErr(
        err instanceof Error ? err.message : 'تعذر حفظ القيم المخصصة.'
      );
    } finally {
      setIsSavingCustomValues(false);
    }
  };

  const handleSaveCustomValuesSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await commitCustomValues(customValuesDraft);
  };

  const handleCustomFieldBlur = async (fieldId: string) => {
    if (isReadOnly || isSavingCustomValues) return;
    const savedVal = (application.customValues?.[fieldId] ?? '').trim();
    const draftVal = (customValuesDraft[fieldId] ?? '').trim().slice(0, MAX_CUSTOM_VALUE_LEN);
    if (savedVal !== draftVal) {
      await commitCustomValues(customValuesDraft);
    }
  };

  const getStatusBadge = (status: ApplicationRecord['status']) => {
    switch (status) {
      case 'باشر':
        return 'bg-emerald-50 text-emerald-800 border-emerald-200';
      case 'معتمد':
        return 'bg-sky-50 text-[#14476B] border-sky-200';
      case 'مرفوض':
        return 'bg-red-50 text-red-800 border-red-200';
      case 'لم يحضر':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      default:
        return 'bg-slate-100 text-slate-800 border-slate-200';
    }
  };

  const handleConfirmKindUpdate = async () => {
    if (isReadOnly || isSavingKind) return;
    setIsSavingKind(true);
    setKindEditErr(null);
    try {
      const nextDb = updateApplicationKind(db, {
        applicationId: application.id,
        kind: kindDraft,
      });
      await onCommitDatabase(nextDb);
      setIsEditingKind(false);
    } catch (err) {
      setKindEditErr(
        err instanceof Error ? err.message : 'تعذر تحديث نوع التعيين.'
      );
    } finally {
      setIsSavingKind(false);
    }
  };

  const resetDocsDraftFromApplication = () => {
    setDocsChecklistDraft(
      normalizeDocumentsChecklist(
        db.settings.documentItems,
        application.documentsChecklist
      )
    );
    setDocsMarkedForDeleteIds([]);
    setDocsPendingAttachments([]);
    setDocsSaveError(null);
    setDocsSavedMsg(null);
  };

  const handleToggleDocsEditor = () => {
    if (isEditingDocs) {
      resetDocsDraftFromApplication();
      setIsEditingDocs(false);
    } else {
      resetDocsDraftFromApplication();
      setIsEditingDocs(true);
    }
  };

  const handleCancelDocsEditor = () => {
    resetDocsDraftFromApplication();
    setIsEditingDocs(false);
  };

  const handleSaveDocumentsEdit = async () => {
    if (isReadOnly || isSavingDocs || isCompressingDocs) return;
    setIsSavingDocs(true);
    setDocsSaveError(null);
    setDocsSavedMsg(null);
    try {
      const now = new Date().toISOString();
      const existingAttachments = Array.isArray(application.attachments)
        ? application.attachments
        : [];
      const markedSet = new Set(docsMarkedForDeleteIds);
      const remainingExisting = existingAttachments.filter(
        (att) => !markedSet.has(att.id)
      );
      const toRemove = existingAttachments.filter((att) =>
        markedSet.has(att.id)
      );

      const newlySaved: AttachmentRecord[] = [];
      for (const pending of docsPendingAttachments) {
        const stored = await storageService.saveAttachment(
          pending.fileName,
          pending.dataUrl
        );
        newlySaved.push({
          id: pending.id,
          fileName: pending.fileName,
          relativePath: stored.relativePath,
          mimeType: 'image/jpeg',
          sizeBytes: stored.sizeBytes,
          addedAt: now,
        });
      }

      const remainingPathSet = new Set(
        remainingExisting.map((att) => att.relativePath)
      );
      for (const removedAtt of toRemove) {
        if (!remainingPathSet.has(removedAtt.relativePath)) {
          await deleteAttachmentFileBridge(
            removedAtt.relativePath,
            application.id
          );
        }
      }

      const nextAttachments = [...remainingExisting, ...newlySaved];
      const { nextDb } = applyApplicationDocumentsUpdate(db, {
        applicationId: application.id,
        checklist: docsChecklistDraft,
        nextAttachments,
      });
      await onCommitDatabase(nextDb);

      setDocsPendingAttachments([]);
      setDocsMarkedForDeleteIds([]);
      setDocsSavedMsg(AR.workflow.docsSavedNotice);
    } catch (err) {
      setDocsSaveError(
        err instanceof Error ? err.message : AR.hiring.errors.saveFallback
      );
    } finally {
      setIsSavingDocs(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Workflow Header */}
      <div className="bg-white border border-slate-200 rounded-md p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-bold text-slate-900">
              {AR.workflow.sectionTitlePrefix}{' '}
              <span className="font-mono tabular-nums text-[#14476B]">
                {application.applicationNumber}
              </span>
            </div>
            <div className="text-xs text-slate-600 mt-0.5 flex flex-wrap items-center gap-2">
              <span>
                {pickGendered('workflowApplicantLabel', personGender)}{' '}
                <strong>{person.fullNameAr}</strong> · تاريخ التقديم:{' '}
                <span className="tabular-nums">{application.registrationDate}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <span>{AR.workflow.kindLabel}</span>
                <span className="px-2 py-0.5 text-[11px] font-bold rounded border border-[#14476B]/30 bg-sky-50 text-[#14476B]">
                  {formatApplicationKindBadge(kindMeta.kind, kindMeta.previousPeriodsCount)}
                </span>
              </span>
              {!isReadOnly && !isEditingKind && (
                <button
                  type="button"
                  onClick={() => {
                    setKindDraft(kindMeta.kind);
                    setIsEditingKind(true);
                    setKindEditErr(null);
                  }}
                  className="text-[11px] font-semibold text-[#14476B] hover:underline"
                >
                  {AR.workflow.kindEditButton}
                </button>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleDocsEditor}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded border transition-colors ${
                isEditingDocs
                  ? 'bg-[#14476B] text-white border-[#14476B]'
                  : 'bg-slate-50 text-[#14476B] border-slate-300 hover:bg-slate-100'
              }`}
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>
                {isEditingDocs
                  ? AR.workflow.docsHideButton
                  : AR.workflow.docsEditButton}
              </span>
            </button>
            {!isReadOnly && (
              <button
                type="button"
                onClick={() => {
                  setDeleteAppError(null);
                  setIsDeleteModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{AR.workflow.deleteAppButton}</span>
              </button>
            )}
            <span
              className={`px-2.5 py-1 text-xs font-bold rounded border ${getStatusBadge(
                application.status
              )}`}
            >
              {displayStatus(application.status)}
            </span>
          </div>
        </div>

        {isEditingKind && !isReadOnly && (
          <div className="pt-2.5 border-t border-slate-200 flex flex-wrap items-center gap-2.5 text-xs bg-slate-50 px-3 py-2 rounded">
            <span className="font-semibold text-slate-700">
              {AR.workflow.kindLabel}
            </span>
            <select
              aria-label={AR.workflow.kindLabel}
              value={kindDraft}
              onChange={(e) => setKindDraft(e.target.value as ApplicationKind)}
              className="px-2.5 py-1 bg-white border border-slate-300 rounded text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#14476B]"
            >
              <option value="new">{AR.workflow.kindNewLabel}</option>
              <option value="return">{AR.workflow.kindReturnLabel}</option>
            </select>
            <span className="text-slate-600">{AR.workflow.kindConfirmHint}</span>
            <button
              type="button"
              disabled={isSavingKind}
              onClick={handleConfirmKindUpdate}
              className="px-3 py-1 font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] disabled:opacity-50 rounded"
            >
              {isSavingKind ? AR.common.saving : AR.workflow.kindConfirmButton}
            </button>
            <button
              type="button"
              disabled={isSavingKind}
              onClick={() => {
                setIsEditingKind(false);
                setKindEditErr(null);
              }}
              className="px-2.5 py-1 font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded"
            >
              {AR.common.cancel}
            </button>
            {kindEditErr && (
              <span className="text-red-700 font-semibold">{kindEditErr}</span>
            )}
          </div>
        )}
      </div>

      {isEditingDocs && (
        <DocumentsEditor
          mode="standalone-edit"
          title={AR.workflow.docsEditButton}
          documentItems={db.settings.documentItems}
          checklist={docsChecklistDraft}
          onChecklistChange={(nextChecklist) => {
            setDocsChecklistDraft(nextChecklist);
            setDocsSavedMsg(null);
            setDocsSaveError(null);
          }}
          existingAttachments={application.attachments || []}
          markedForDeleteIds={docsMarkedForDeleteIds}
          onToggleDeleteExistingAttachment={(attachmentId) => {
            setDocsMarkedForDeleteIds((prev) =>
              prev.includes(attachmentId) ? prev : [...prev, attachmentId]
            );
            setDocsSavedMsg(null);
            setDocsSaveError(null);
          }}
          pendingAttachments={docsPendingAttachments}
          onAddPendingAttachments={(added) => {
            setDocsPendingAttachments((prev) => [...prev, ...added]);
            setDocsSavedMsg(null);
            setDocsSaveError(null);
          }}
          onRemovePendingAttachment={(pendingId) => {
            setDocsPendingAttachments((prev) =>
              prev.filter((item) => item.id !== pendingId)
            );
            setDocsSavedMsg(null);
            setDocsSaveError(null);
          }}
          isReadOnly={isReadOnly}
          isCompressing={isCompressingDocs}
          onCompressingChange={setIsCompressingDocs}
          onSave={handleSaveDocumentsEdit}
          onCancel={handleCancelDocsEditor}
          isSaving={isSavingDocs}
          saveError={docsSaveError}
          saveSuccessMessage={docsSavedMsg}
          hasUnsavedChanges={docsHasUnsavedChanges}
        />
      )}

      {showPrintBar && (
        <PrintActionBar
          db={db}
          application={application}
          period={linkedPeriod}
          isReadOnly={isReadOnly}
          onCommitDatabase={onCommitDatabase}
          compact
        />
      )}

      {/* Custom Hiring Form Sections Inputs (when defined in Settings) */}
      {safeCustomSections.length > 0 && (
        <form
          onSubmit={handleSaveCustomValuesSubmit}
          className="bg-white border border-slate-200 rounded-md p-4 space-y-3"
        >
          <div className="flex items-center gap-2 pb-2 border-b border-slate-200">
            <Layers className="w-4 h-4 text-[#14476B]" />
            <h3 className="text-sm font-bold text-slate-900">
              {AR.workflow.customSectionsTitle}
            </h3>
          </div>

          <div className="space-y-3">
            {safeCustomSections.map((section) => (
              <div
                key={section.id}
                className="border border-slate-200 rounded overflow-hidden"
              >
                <div className="bg-[#14476B] text-white px-3 py-1.5 text-xs font-bold">
                  {section.title}
                </div>
                <div
                  className={`p-3 grid gap-3 ${
                    section.columns === 4 ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
                  }`}
                >
                  {section.fields.map((field) => {
                    const inputId = `custom-field-${application.id}-${field.id}`;
                    const fieldVal = customValuesDraft[field.id] ?? '';
                    return (
                      <div key={field.id}>
                        <label
                          htmlFor={inputId}
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          {field.label}
                        </label>
                        <input
                          id={inputId}
                          type={field.type}
                          maxLength={MAX_CUSTOM_VALUE_LEN}
                          value={fieldVal}
                          disabled={isReadOnly}
                          placeholder={
                            field.type === 'text'
                              ? AR.workflow.customSectionsEmptyPlaceholder
                              : undefined
                          }
                          onChange={(e) => {
                            const nextVal = e.target.value.slice(0, MAX_CUSTOM_VALUE_LEN);
                            setCustomValuesDraft((prev) => ({
                              ...prev,
                              [field.id]: nextVal,
                            }));
                            setCustomValuesSavedMsg(false);
                            setCustomValuesErr(null);
                          }}
                          onBlur={() => handleCustomFieldBlur(field.id)}
                          className={`w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] disabled:bg-slate-100 disabled:text-slate-500 ${
                            field.type === 'number'
                              ? 'tabular-nums ltr-field text-right'
                              : field.type === 'date'
                                ? 'tabular-nums'
                                : ''
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {customValuesErr && (
            <p className="text-xs font-medium text-red-700">{customValuesErr}</p>
          )}
          {customValuesSavedMsg && (
            <div className="px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded text-xs font-semibold text-emerald-800">
              {AR.workflow.customSectionsSavedNotice}
            </div>
          )}

          {!isReadOnly && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isSavingCustomValues}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] disabled:opacity-50 rounded transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {isSavingCustomValues
                    ? AR.common.saving
                    : AR.workflow.customSectionsSaveButton}
                </span>
              </button>
            </div>
          )}
        </form>
      )}

      {/* Already Started State + Editable Salary Anytime */}
      {application.status === 'باشر' && linkedPeriod && (
        <section className="p-4 bg-emerald-50 border border-emerald-300 rounded-md space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-emerald-950">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
            <span>{AR.workflow.startedSuccessTitle}</span>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-emerald-900">
            <span>
              {AR.workflow.startedPeriodCodeLabel}{' '}
              <strong className="font-mono tabular-nums text-sm">
                {linkedPeriod.employeeCode}
              </strong>
            </span>
            <span>
              {AR.workflow.startedPeriodDateLabel}{' '}
              <strong className="tabular-nums">{linkedPeriod.actualStartDate}</strong>
            </span>
            <span>
              القسم: <strong>{linkedPeriod.department}</strong>
            </span>
            <span>
              الوظيفة: <strong>{linkedPeriod.jobTitle}</strong>
            </span>
            {(application.monthlySalary ?? linkedPeriod.monthlySalary) !== undefined && (
              <span className="tabular-nums">
                {AR.workflow.salaryLabel}:{' '}
                <strong>{application.monthlySalary ?? linkedPeriod.monthlySalary}</strong>{' '}
                {AR.common.egp}
              </span>
            )}
          </div>

          {!isReadOnly && (
            <form
              onSubmit={handleSaveIndependentSalary}
              className="pt-2.5 border-t border-emerald-200 flex flex-wrap items-end gap-2.5"
            >
              <div className="min-w-[200px]">
                <label className="block text-xs font-semibold text-emerald-950 mb-1">
                  {AR.workflow.updateSalarySectionTitle} ({AR.common.egp})
                </label>
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={salaryEditInput}
                  onChange={(e) => {
                    setSalaryEditInput(e.target.value);
                    setSalaryEditError(null);
                    setSalaryEditSavedMsg(false);
                  }}
                  placeholder={AR.workflow.salaryPlaceholder}
                  className="w-full px-3 py-1.5 text-sm bg-white tabular-nums ltr-field text-right border border-emerald-300 rounded focus:outline-none focus:border-[#14476B]"
                />
              </div>
              <button
                type="submit"
                disabled={isSavingSalary}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] disabled:opacity-50 rounded transition-colors whitespace-nowrap"
              >
                {isSavingSalary ? AR.common.saving : AR.workflow.updateSalaryButton}
              </button>
              {salaryEditError && (
                <span className="text-xs font-medium text-red-700">
                  {salaryEditError}
                </span>
              )}
              {salaryEditSavedMsg && (
                <span className="text-xs font-semibold text-emerald-800">
                  {AR.workflow.salarySavedNotice}
                </span>
              )}
            </form>
          )}
        </section>
      )}

      {/* Manager Decision Form (Editable when not started yet) */}
      {application.status !== 'باشر' && (
        <section className="bg-white border border-slate-200 rounded-md p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#14476B]" />
              <h3 className="text-sm font-bold text-slate-900">
                {AR.workflow.managerSectionTitle}
              </h3>
            </div>
            {(application.status === 'مرفوض' || application.status === 'لم يحضر') && (
              <span className="text-xs font-semibold text-slate-600">
                {AR.workflow.rejectedOrNoShowBannerPrefix} {displayStatus(application.status)}
              </span>
            )}
          </div>

          <form onSubmit={handleSaveDecision} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {AR.workflow.decisionLabel}
              </label>
              <div className="inline-flex p-0.5 bg-slate-100 rounded border border-slate-200">
                <button
                  type="button"
                  disabled={isReadOnly}
                  onClick={() => {
                    setDecision('معتمد');
                    setDecisionErrors({});
                    setDecisionSavedMsg(false);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded transition-colors ${
                    decision === 'معتمد'
                      ? 'bg-[#14476B] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{AR.workflow.decisionApprove}</span>
                </button>
                <button
                  type="button"
                  disabled={isReadOnly}
                  onClick={() => {
                    setDecision('مرفوض');
                    setDecisionErrors({});
                    setDecisionSavedMsg(false);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded transition-colors ${
                    decision === 'مرفوض'
                      ? 'bg-red-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>{AR.workflow.decisionReject}</span>
                </button>
                <button
                  type="button"
                  disabled={isReadOnly}
                  onClick={() => {
                    setDecision('لم يحضر');
                    setDecisionErrors({});
                    setDecisionSavedMsg(false);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded transition-colors ${
                    decision === 'لم يحضر'
                      ? 'bg-amber-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>{AR.workflow.decisionNoShow}</span>
                </button>
              </div>
            </div>

            {decision === 'معتمد' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {AR.workflow.categoryLabel}
                  </label>
                  <select
                    value={category}
                    disabled={isReadOnly}
                    onChange={(e) =>
                      setCategory(e.target.value as ApplicationCategory | '')
                    }
                    className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
                  >
                    <option value="">{AR.workflow.categorySelectDefault}</option>
                    {AR.hiring.categoryOptions.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {AR.workflow.departmentLabel} <span className="text-red-600">*</span>
                  </label>
                  <select
                    value={department}
                    disabled={isReadOnly}
                    onChange={(e) => {
                      setDepartment(e.target.value);
                      if (decisionErrors.department) {
                        setDecisionErrors({ ...decisionErrors, department: '' });
                      }
                    }}
                    className={`w-full px-3 py-1.5 text-sm bg-white border rounded focus:outline-none focus:border-[#14476B] ${
                      decisionErrors.department ? 'border-red-500' : 'border-slate-300'
                    }`}
                  >
                    <option value="">{AR.workflow.departmentSelectDefault}</option>
                    {db.settings.departments.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                  {decisionErrors.department && (
                    <p className="mt-1 text-xs text-red-700">
                      {decisionErrors.department}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {AR.workflow.jobTitleLabel} <span className="text-red-600">*</span>
                  </label>
                  <select
                    value={jobTitle}
                    disabled={isReadOnly}
                    onChange={(e) => {
                      setJobTitle(e.target.value);
                      if (decisionErrors.jobTitle) {
                        setDecisionErrors({ ...decisionErrors, jobTitle: '' });
                      }
                    }}
                    className={`w-full px-3 py-1.5 text-sm bg-white border rounded focus:outline-none focus:border-[#14476B] ${
                      decisionErrors.jobTitle ? 'border-red-500' : 'border-slate-300'
                    }`}
                  >
                    <option value="">{AR.workflow.jobTitleSelectDefault}</option>
                    {db.settings.jobTitles.map((job) => (
                      <option key={job} value={job}>
                        {job}
                      </option>
                    ))}
                  </select>
                  {decisionErrors.jobTitle && (
                    <p className="mt-1 text-xs text-red-700">
                      {decisionErrors.jobTitle}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {AR.workflow.practicalTestLabel}
                  </label>
                  <select
                    value={practicalTest}
                    disabled={isReadOnly}
                    onChange={(e) =>
                      setPracticalTest(e.target.value as PracticalTestStatus | '')
                    }
                    className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
                  >
                    <option value="">{AR.workflow.practicalTestSelectDefault}</option>
                    {AR.workflow.practicalTestOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {AR.workflow.salaryLabel}{' '}
                    <span className="text-slate-400 font-normal">
                      {AR.common.optional}
                    </span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="any"
                    value={monthlySalary}
                    disabled={isReadOnly}
                    onChange={(e) => {
                      setMonthlySalary(e.target.value);
                      if (decisionErrors.monthlySalary) {
                        setDecisionErrors({ ...decisionErrors, monthlySalary: '' });
                      }
                    }}
                    placeholder={AR.workflow.salaryPlaceholder}
                    className={`w-full px-3 py-1.5 text-sm tabular-nums ltr-field text-right border rounded focus:outline-none focus:border-[#14476B] ${
                      decisionErrors.monthlySalary ? 'border-red-500' : 'border-slate-300'
                    }`}
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    {AR.workflow.salaryOptionalHint}
                  </p>
                  {decisionErrors.monthlySalary && (
                    <p className="mt-1 text-xs text-red-700">
                      {decisionErrors.monthlySalary}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {AR.workflow.approvalDateLabel} <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="date"
                    value={approvalDate}
                    disabled={isReadOnly}
                    onChange={(e) => {
                      setApprovalDate(e.target.value);
                      if (decisionErrors.approvalDate) {
                        setDecisionErrors({ ...decisionErrors, approvalDate: '' });
                      }
                    }}
                    className={`w-full px-3 py-1.5 text-sm tabular-nums border rounded focus:outline-none focus:border-[#14476B] ${
                      decisionErrors.approvalDate ? 'border-red-500' : 'border-slate-300'
                    }`}
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    {AR.workflow.approvalDateHint}
                  </p>
                  {decisionErrors.approvalDate && (
                    <p className="mt-1 text-xs text-red-700">
                      {decisionErrors.approvalDate}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {AR.workflow.interviewDateLabel}
                  </label>
                  <input
                    type="date"
                    value={interviewDate}
                    disabled={isReadOnly}
                    onChange={(e) => setInterviewDate(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm tabular-nums border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {AR.workflow.managerNotesLabel}
                  </label>
                  <input
                    type="text"
                    value={managerNotes}
                    disabled={isReadOnly}
                    onChange={(e) => setManagerNotes(e.target.value)}
                    placeholder={AR.workflow.managerNotesPlaceholder}
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {AR.workflow.reasonLabel}
                    </label>
                    <textarea
                      rows={2}
                      value={rejectionReason}
                      disabled={isReadOnly}
                      onChange={(e) => {
                        setRejectionReason(e.target.value);
                        if (decisionErrors.rejectionReason) {
                          setDecisionErrors({ ...decisionErrors, rejectionReason: '' });
                        }
                      }}
                      placeholder={AR.workflow.reasonPlaceholder}
                      className={`w-full px-3 py-1.5 text-sm border rounded focus:outline-none focus:border-[#14476B] ${
                        decisionErrors.rejectionReason
                          ? 'border-red-500'
                          : 'border-slate-300'
                      }`}
                    />
                    {decisionErrors.rejectionReason && (
                      <p className="mt-1 text-xs font-medium text-red-700">
                        {decisionErrors.rejectionReason}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {AR.workflow.interviewDateLabel}
                    </label>
                    <input
                      type="date"
                      value={interviewDate}
                      disabled={isReadOnly}
                      onChange={(e) => setInterviewDate(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm tabular-nums border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {AR.workflow.managerNotesLabel}
                  </label>
                  <input
                    type="text"
                    value={managerNotes}
                    disabled={isReadOnly}
                    onChange={(e) => setManagerNotes(e.target.value)}
                    placeholder={AR.workflow.managerNotesPlaceholder}
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
                  />
                </div>
              </div>
            )}

            {decisionErrors.general && (
              <p className="text-xs font-medium text-red-700">
                {decisionErrors.general}
              </p>
            )}

            {decisionSavedMsg && (
              <div className="px-3 py-2 bg-emerald-50 border border-emerald-200 rounded text-xs font-semibold text-emerald-800">
                {AR.workflow.decisionSavedNotice}
              </div>
            )}

            {!isReadOnly && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={isSavingDecision}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] disabled:opacity-50 rounded transition-colors"
                >
                  {isSavingDecision
                    ? AR.common.saving
                    : application.status === 'معتمد'
                      ? AR.workflow.updateDecisionButton
                      : AR.workflow.saveDecisionButton}
                </button>
              </div>
            )}
          </form>
        </section>
      )}

      {/* Start Work Section (Only when Approved) */}
      {application.status === 'معتمد' && (
        <section className="bg-white border border-slate-200 rounded-md p-4 space-y-3.5">
          <div className="flex items-center gap-2 pb-2.5 border-b border-slate-200">
            <Briefcase className="w-4 h-4 text-[#14476B]" />
            <h3 className="text-sm font-bold text-slate-900">
              {AR.workflow.startWorkSectionTitle}
            </h3>
          </div>

          {personActivePeriod ? (
            <div className="p-3.5 bg-red-50 border border-red-300 rounded-md flex items-start gap-2.5 text-xs text-red-900">
              <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <div className="font-semibold">
                {pickGendered('workflowActiveConflictPrefix', personGender)} (
                {personActivePeriod.employeeCode}) منذ{' '}
                <span className="tabular-nums">{personActivePeriod.actualStartDate}</span>{' '}
                {pickGendered('workflowActiveConflictSuffix', personGender)}
              </div>
            </div>
          ) : (
            <form onSubmit={handleStartWork} className="space-y-3.5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {AR.workflow.actualStartDateLabel} <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="date"
                    value={actualStartDate}
                    disabled={isReadOnly}
                    onChange={(e) => {
                      setActualStartDate(e.target.value);
                      setStartError(null);
                    }}
                    className="w-full px-3 py-1.5 text-sm tabular-nums border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {AR.workflow.employeeCodeLabel} <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={employeeCodeInput}
                    disabled={isReadOnly}
                    onChange={(e) => {
                      setEmployeeCodeInput(e.target.value);
                      setStartError(null);
                    }}
                    className={`w-full px-3 py-1.5 text-sm font-mono tabular-nums ltr-field text-right border rounded focus:outline-none focus:border-[#14476B] ${
                      codeInspection?.activeConflictPeriod
                        ? 'border-red-500 bg-red-50/40'
                        : 'border-slate-300'
                    }`}
                  />
                  <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                    {AR.workflow.suggestedCodeHintPrefix} <strong>{suggestedCode}</strong>
                  </p>
                </div>
              </div>

              {/* Active Code Conflict -> RED BLOCK */}
              {codeInspection?.activeConflictPeriod && (
                <div className="p-3 bg-red-50 border border-red-300 rounded flex items-start gap-2 text-xs text-red-900">
                  <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">
                      {AR.workflow.codeActiveConflictPrefix}{' '}
                      {codeInspection.activeConflictPerson?.fullNameAr || 'غير معروف'}
                    </div>
                    <div className="text-red-800 mt-0.5 tabular-nums">
                      القسم: {codeInspection.activeConflictPeriod.department || '—'} ·
                      تاريخ بدء العمل: {codeInspection.activeConflictPeriod.actualStartDate}
                    </div>
                  </div>
                </div>
              )}

              {/* Historical Code Only -> AMBER SMALL NOTICE (ALLOWED) */}
              {!codeInspection?.activeConflictPeriod &&
                codeInspection &&
                codeInspection.historicalPeriods.length > 0 && (
                  <div className="p-2.5 bg-amber-50 border border-amber-300 rounded flex items-start gap-2 text-xs text-amber-950">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold">
                        {AR.workflow.codeHistoricalNoticePrefix}
                      </span>{' '}
                      {codeInspection.historicalPeriods
                        .map(
                          (item) =>
                            `${item.person?.fullNameAr || 'عامل سابق'} (انتهى ${
                              item.period.endDate || '—'
                            })`
                        )
                        .join('، ')}
                    </div>
                  </div>
                )}

              {startError && (
                <p className="text-xs font-semibold text-red-700">{startError}</p>
              )}

              {!isReadOnly && (
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={
                      isStartingWork || Boolean(codeInspection?.activeConflictPeriod)
                    }
                    className="px-5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded transition-colors whitespace-nowrap"
                  >
                    {isStartingWork ? AR.common.saving : AR.workflow.startWorkButton}
                  </button>
                </div>
              )}
            </form>
          )}
        </section>
      )}

      {isDeleteModalOpen && (
        <DeleteConfirmationModal
          isOpen={isDeleteModalOpen}
          kind="application"
          summaryLine={`${AR.people.profile.deleteModal.appSummaryPrefix} (${application.attachments.length} ${AR.trash.attachmentsCountUnit})`}
          periodsWarningText={
            linkedPeriod
              ? `${AR.people.profile.deleteModal.periodsWarningPrefix} 1 ${AR.people.profile.deleteModal.periodsWarningMiddle} ${linkedPeriod.employeeCode} ${AR.people.profile.deleteModal.periodsWarningSuffix}`
              : undefined
          }
          confirmPrompt={AR.people.profile.deleteModal.confirmPromptAppNumber}
          requiredMatchValue={application.applicationNumber}
          isSubmitting={isDeletingApp}
          errorMessage={deleteAppError}
          onCancel={() => {
            if (!isDeletingApp) {
              setIsDeleteModalOpen(false);
              setDeleteAppError(null);
            }
          }}
          onConfirm={async (reason) => {
            if (isReadOnly) return;
            setIsDeletingApp(true);
            setDeleteAppError(null);
            try {
              const { nextDb } = softDeleteApplication(db, {
                applicationId: application.id,
                reason,
                isReadOnly,
              });
              await onCommitDatabase(nextDb);
              setIsDeleteModalOpen(false);
            } catch (err) {
              setDeleteAppError(
                err instanceof Error ? err.message : 'تعذر نقل الطلب إلى السلة.'
              );
            } finally {
              setIsDeletingApp(false);
            }
          }}
        />
      )}
    </div>
  );
};

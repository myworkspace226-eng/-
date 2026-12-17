import React, { useEffect, useMemo, useState } from 'react';
import { Briefcase, Save, X } from 'lucide-react';
import {
  ApplicationCategory,
  ApplicationJobDetailsChanges,
  ApplicationRecord,
  PracticalTestStatus,
  PrintexDatabase,
} from '../types/hr';
import { updateApplicationJobDetails } from '../services/hrOperations';
import { AR } from '../strings/ar';

export interface ApplicationEditModalProps {
  isOpen: boolean;
  db: PrintexDatabase;
  application: ApplicationRecord | null;
  isReadOnly: boolean;
  onClose: () => void;
  onCommitDatabase: (nextDb: PrintexDatabase) => Promise<void>;
}

export const ApplicationEditModal: React.FC<ApplicationEditModalProps> = ({
  isOpen,
  db,
  application,
  isReadOnly,
  onClose,
  onCommitDatabase,
}) => {
  const msgs = AR.people.profile.editJobModal;

  const allowedDepartments = useMemo(
    () =>
      Array.isArray(db.settings.departments)
        ? db.settings.departments.map((d) => String(d || '').trim()).filter(Boolean)
        : [],
    [db.settings.departments]
  );

  const allowedJobTitles = useMemo(
    () =>
      Array.isArray(db.settings.jobTitles)
        ? db.settings.jobTitles.map((j) => String(j || '').trim()).filter(Boolean)
        : [],
    [db.settings.jobTitles]
  );

  const initialCategory = (application?.category || '') as ApplicationCategory | '';
  const initialDepartmentRaw = (application?.department || '').trim();
  const initialJobTitleRaw = (application?.jobTitle || '').trim();
  const initialDepartmentInSettings =
    !initialDepartmentRaw || allowedDepartments.includes(initialDepartmentRaw);
  const initialJobTitleInSettings =
    !initialJobTitleRaw || allowedJobTitles.includes(initialJobTitleRaw);
  const initialPracticalTest = (application?.practicalTest || '') as PracticalTestStatus | '';
  const initialApprovalDate = (application?.approvalDate || '').trim();

  const [category, setCategory] = useState<ApplicationCategory | ''>(initialCategory);
  const [department, setDepartment] = useState<string>(
    initialDepartmentInSettings ? initialDepartmentRaw : ''
  );
  const [departmentTouched, setDepartmentTouched] = useState(false);
  const [jobTitle, setJobTitle] = useState<string>(
    initialJobTitleInSettings ? initialJobTitleRaw : ''
  );
  const [jobTitleTouched, setJobTitleTouched] = useState(false);
  const [practicalTest, setPracticalTest] = useState<PracticalTestStatus | ''>(
    initialPracticalTest
  );
  const [approvalDate, setApprovalDate] = useState<string>(initialApprovalDate);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen || !application) return;
    setCategory((application.category || '') as ApplicationCategory | '');
    const deptRaw = (application.department || '').trim();
    const jobRaw = (application.jobTitle || '').trim();
    setDepartment(allowedDepartments.includes(deptRaw) ? deptRaw : '');
    setDepartmentTouched(false);
    setJobTitle(allowedJobTitles.includes(jobRaw) ? jobRaw : '');
    setJobTitleTouched(false);
    setPracticalTest((application.practicalTest || '') as PracticalTestStatus | '');
    setApprovalDate((application.approvalDate || '').trim());
    setErrorMsg(null);
    setIsSaving(false);
  }, [isOpen, application?.id, application, allowedDepartments, allowedJobTitles]);

  if (!isOpen || !application) {
    return null;
  }

  const person = db.people.find((p) => p.id === application.personId) || null;
  const requiresDeptAndJob =
    application.status === 'معتمد' || application.status === 'باشر';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) {
      setErrorMsg(msgs.readOnlyError);
      return;
    }

    const changes: ApplicationJobDetailsChanges = {};
    if (category !== initialCategory) {
      changes.category = category;
    }
    if (initialDepartmentInSettings) {
      if (department !== initialDepartmentRaw) {
        changes.department = department;
      }
    } else if (departmentTouched) {
      changes.department = department;
    }

    if (initialJobTitleInSettings) {
      if (jobTitle !== initialJobTitleRaw) {
        changes.jobTitle = jobTitle;
      }
    } else if (jobTitleTouched) {
      changes.jobTitle = jobTitle;
    }

    if (practicalTest !== initialPracticalTest) {
      changes.practicalTest = practicalTest;
    }
    if (approvalDate.trim() !== initialApprovalDate) {
      changes.approvalDate = approvalDate.trim();
    }

    if (Object.keys(changes).length === 0) {
      setErrorMsg(msgs.noChangesHint);
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      const nextDb = updateApplicationJobDetails(db, application.id, changes, {
        isReadOnly,
      });
      await onCommitDatabase(nextDb);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : AR.people.profile.editModal.saveError
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      data-application-edit-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="w-full max-w-lg bg-white border border-slate-300 rounded-md shadow-xl overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Briefcase className="w-4 h-4 text-[#14476B] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 truncate">
                {msgs.title} — {AR.people.profile.appNumberPrefix}{' '}
                <span className="font-mono tabular-nums text-[#14476B]">
                  {application.applicationNumber}
                </span>
              </h3>
              {person && (
                <p className="text-[11px] text-slate-500 truncate">
                  {person.fullNameAr}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label={AR.common.cancel}
            className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3.5 text-xs">
          <p className="text-[11px] text-slate-600 leading-relaxed bg-slate-50 border border-slate-200 rounded px-3 py-2">
            {msgs.subtitle}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-app-category"
                className="block font-semibold text-slate-700 mb-1"
              >
                {msgs.category}
              </label>
              <select
                id="edit-app-category"
                name="category"
                value={category}
                disabled={isReadOnly || isSaving}
                onChange={(e) => {
                  setCategory(e.target.value as ApplicationCategory | '');
                  setErrorMsg(null);
                }}
                className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] disabled:bg-slate-100"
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
              <label
                htmlFor="edit-app-practical-test"
                className="block font-semibold text-slate-700 mb-1"
              >
                {msgs.practicalTest}
              </label>
              <select
                id="edit-app-practical-test"
                name="practicalTest"
                value={practicalTest}
                disabled={isReadOnly || isSaving}
                onChange={(e) => {
                  setPracticalTest(e.target.value as PracticalTestStatus | '');
                  setErrorMsg(null);
                }}
                className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] disabled:bg-slate-100"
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
              <label
                htmlFor="edit-app-department"
                className="block font-semibold text-slate-700 mb-1"
              >
                {msgs.department}{' '}
                {requiresDeptAndJob && <span className="text-red-600">*</span>}
              </label>
              <select
                id="edit-app-department"
                name="department"
                value={department}
                disabled={isReadOnly || isSaving}
                onChange={(e) => {
                  setDepartment(e.target.value);
                  setDepartmentTouched(true);
                  setErrorMsg(null);
                }}
                className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] disabled:bg-slate-100"
              >
                <option value="">{AR.workflow.departmentSelectDefault}</option>
                {allowedDepartments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
              {!initialDepartmentInSettings && !departmentTouched && (
                <p className="mt-1 text-[11px] text-amber-800">
                  {msgs.legacyValueWarning} «{initialDepartmentRaw}»
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="edit-app-job-title"
                className="block font-semibold text-slate-700 mb-1"
              >
                {msgs.jobTitle}{' '}
                {requiresDeptAndJob && <span className="text-red-600">*</span>}
              </label>
              <select
                id="edit-app-job-title"
                name="jobTitle"
                value={jobTitle}
                disabled={isReadOnly || isSaving}
                onChange={(e) => {
                  setJobTitle(e.target.value);
                  setJobTitleTouched(true);
                  setErrorMsg(null);
                }}
                className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] disabled:bg-slate-100"
              >
                <option value="">{AR.workflow.jobTitleSelectDefault}</option>
                {allowedJobTitles.map((job) => (
                  <option key={job} value={job}>
                    {job}
                  </option>
                ))}
              </select>
              {!initialJobTitleInSettings && !jobTitleTouched && (
                <p className="mt-1 text-[11px] text-amber-800">
                  {msgs.legacyValueWarning} «{initialJobTitleRaw}»
                </p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="edit-app-approval-date"
                className="block font-semibold text-slate-700 mb-1"
              >
                {msgs.approvalDate}
              </label>
              <input
                id="edit-app-approval-date"
                name="approvalDate"
                type="date"
                value={approvalDate}
                disabled={isReadOnly || isSaving}
                onChange={(e) => {
                  setApprovalDate(e.target.value);
                  setErrorMsg(null);
                }}
                className="w-full px-3 py-1.5 text-sm tabular-nums bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] disabled:bg-slate-100"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="p-2.5 bg-red-50 border border-red-200 rounded text-red-800 font-medium">
              {errorMsg}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-50 rounded"
            >
              {AR.common.cancel}
            </button>
            <button
              type="submit"
              disabled={isReadOnly || isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] disabled:opacity-50 rounded"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? AR.common.saving : AR.common.saveChanges}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

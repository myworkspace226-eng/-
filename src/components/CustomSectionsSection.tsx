import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Layers,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import {
  AuditLogRecord,
  CustomField,
  CustomFieldType,
  CustomSection,
  CustomSectionColumns,
  PrintexDatabase,
} from '../types/hr';
import {
  MAX_CUSTOM_FIELDS_PER_SECTION,
  MAX_CUSTOM_LABEL_LEN,
  MAX_CUSTOM_SECTIONS,
  sanitizePrintSections,
} from '../services/storageService';
import { AR } from '../strings/ar';

interface CustomSectionsSectionProps {
  db: PrintexDatabase;
  isReadOnly: boolean;
  onCommitDatabase: (nextDb: PrintexDatabase) => Promise<void>;
}

function makeClientSafeId(prefix: 'sec' | 'fld'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.slice(0, 40);
}

function summarizeSectionsDiff(
  prevSections: CustomSection[],
  nextSections: CustomSection[]
): { oldValue: string; newValue: string } {
  const formatSummary = (list: CustomSection[]) =>
    list.length === 0
      ? 'لا توجد تصنيفات'
      : list.map((s) => `${s.title} (${s.fields.length})`).join('، ');

  return {
    oldValue: formatSummary(prevSections),
    newValue: formatSummary(nextSections),
  };
}

export function applyCustomSectionsUpdate(
  db: PrintexDatabase,
  nextSectionsInput: CustomSection[]
): PrintexDatabase {
  const prevSections = sanitizePrintSections(db.settings.customSections);
  const nextSections = sanitizePrintSections(nextSectionsInput);
  const now = new Date().toISOString();
  const { oldValue, newValue } = summarizeSectionsDiff(prevSections, nextSections);

  const auditEntry: AuditLogRecord = {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    entityType: 'application',
    entityId: 'settings-custom-sections',
    entityLabel: AR.settings.customSectionsAuditLabel,
    fieldName: AR.settings.customSectionsAuditField,
    oldValue,
    newValue,
    changedAt: now,
  };

  return {
    ...db,
    lastModified: now,
    auditLogs: [auditEntry, ...db.auditLogs],
    settings: {
      ...db.settings,
      customSections: nextSections,
    },
  };
}

export const CustomSectionsSection: React.FC<CustomSectionsSectionProps> = ({
  db,
  isReadOnly,
  onCommitDatabase,
}) => {
  const savedSections = useMemo(
    () => sanitizePrintSections(db.settings.customSections),
    [db.settings.customSections]
  );

  const [draftSections, setDraftSections] = useState<CustomSection[]>(savedSections);
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [newSectionColumns, setNewSectionColumns] = useState<CustomSectionColumns>(4);
  const [newFieldsDraft, setNewFieldsDraft] = useState<
    Record<string, { label: string; type: CustomFieldType }>
  >({});

  const [isSaving, setIsSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setDraftSections(savedSections);
  }, [savedSections]);

  const hasUnsavedChanges = useMemo(
    () =>
      JSON.stringify(sanitizePrintSections(draftSections)) !==
      JSON.stringify(savedSections),
    [draftSections, savedSections]
  );

  const handleAddSection = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    setSavedMsg(null);
    setErrorMsg(null);

    const trimmedTitle = newSectionTitle.trim().slice(0, MAX_CUSTOM_LABEL_LEN);
    if (!trimmedTitle) return;
    if (draftSections.length >= MAX_CUSTOM_SECTIONS) return;

    const nextSection: CustomSection = {
      id: makeClientSafeId('sec'),
      title: trimmedTitle,
      columns: newSectionColumns,
      fields: [],
    };
    setDraftSections((prev) => [...prev, nextSection]);
    setNewSectionTitle('');
  };

  const handleMoveSection = (index: number, direction: -1 | 1) => {
    if (isReadOnly) return;
    const target = index + direction;
    if (target < 0 || target >= draftSections.length) return;
    setSavedMsg(null);
    setErrorMsg(null);
    setDraftSections((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleUpdateSection = (
    sectionId: string,
    patch: Partial<Pick<CustomSection, 'title' | 'columns'>>
  ) => {
    if (isReadOnly) return;
    setSavedMsg(null);
    setErrorMsg(null);
    setDraftSections((prev) =>
      prev.map((sec) =>
        sec.id === sectionId
          ? {
              ...sec,
              ...(patch.title !== undefined
                ? { title: patch.title.slice(0, MAX_CUSTOM_LABEL_LEN) }
                : {}),
              ...(patch.columns !== undefined ? { columns: patch.columns } : {}),
            }
          : sec
      )
    );
  };

  const handleDeleteSection = (sectionId: string) => {
    if (isReadOnly) return;
    setSavedMsg(null);
    setErrorMsg(null);
    setDraftSections((prev) => prev.filter((sec) => sec.id !== sectionId));
  };

  const handleAddField = (sectionId: string) => {
    if (isReadOnly) return;
    setSavedMsg(null);
    setErrorMsg(null);

    const draft = newFieldsDraft[sectionId] || { label: '', type: 'text' };
    const cleanLabel = draft.label.trim().slice(0, MAX_CUSTOM_LABEL_LEN);
    if (!cleanLabel) return;

    setDraftSections((prev) =>
      prev.map((sec) => {
        if (sec.id !== sectionId || sec.fields.length >= MAX_CUSTOM_FIELDS_PER_SECTION) {
          return sec;
        }
        const nextField: CustomField = {
          id: makeClientSafeId('fld'),
          label: cleanLabel,
          type: draft.type,
        };
        return {
          ...sec,
          fields: [...sec.fields, nextField],
        };
      })
    );
    setNewFieldsDraft((prev) => ({
      ...prev,
      [sectionId]: { label: '', type: 'text' },
    }));
  };

  const handleUpdateField = (
    sectionId: string,
    fieldId: string,
    patch: Partial<Pick<CustomField, 'label' | 'type'>>
  ) => {
    if (isReadOnly) return;
    setSavedMsg(null);
    setErrorMsg(null);
    setDraftSections((prev) =>
      prev.map((sec) =>
        sec.id === sectionId
          ? {
              ...sec,
              fields: sec.fields.map((fld) =>
                fld.id === fieldId
                  ? {
                      ...fld,
                      ...(patch.label !== undefined
                        ? { label: patch.label.slice(0, MAX_CUSTOM_LABEL_LEN) }
                        : {}),
                      ...(patch.type !== undefined ? { type: patch.type } : {}),
                    }
                  : fld
              ),
            }
          : sec
      )
    );
  };

  const handleDeleteField = (sectionId: string, fieldId: string) => {
    if (isReadOnly) return;
    setSavedMsg(null);
    setErrorMsg(null);
    setDraftSections((prev) =>
      prev.map((sec) =>
        sec.id === sectionId
          ? {
              ...sec,
              fields: sec.fields.filter((fld) => fld.id !== fieldId),
            }
          : sec
      )
    );
  };

  const handleSaveAll = async () => {
    if (isReadOnly || isSaving) return;
    setIsSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      const nextDb = applyCustomSectionsUpdate(db, draftSections);
      await onCommitDatabase(nextDb);
      setDraftSections(sanitizePrintSections(nextDb.settings.customSections));
      setSavedMsg(AR.settings.customSectionsSavedNotice);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : AR.settings.customSectionsSaveError
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-md p-4 space-y-4">
      <div className="pb-2 border-b border-slate-200">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#14476B]" />
            <h2 className="text-sm font-bold text-slate-900">
              {AR.settings.customSectionsTitle}
            </h2>
          </div>
          <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
            {draftSections.length} / {MAX_CUSTOM_SECTIONS}
          </span>
        </div>
        <p className="text-xs text-slate-500 mt-0.5">{AR.settings.customSectionsHint}</p>
      </div>

      {/* Add New Custom Section */}
      <form
        onSubmit={handleAddSection}
        className="border border-slate-200 rounded-md p-3 bg-slate-50/70 space-y-2.5"
      >
        <div className="text-xs font-bold text-[#14476B]">
          {AR.settings.customSectionsAddSectionTitle}
        </div>
        <div className="flex flex-wrap items-end gap-2.5">
          <div className="flex-1 min-w-[200px]">
            <label
              htmlFor="new-custom-section-title"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              {AR.settings.customSectionsSectionTitleLabel}
            </label>
            <input
              id="new-custom-section-title"
              type="text"
              maxLength={MAX_CUSTOM_LABEL_LEN}
              value={newSectionTitle}
              disabled={isReadOnly || draftSections.length >= MAX_CUSTOM_SECTIONS}
              onChange={(e) => setNewSectionTitle(e.target.value)}
              placeholder={AR.settings.customSectionsSectionTitlePlaceholder}
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>

          <div className="w-56">
            <label
              htmlFor="new-custom-section-columns"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              {AR.settings.customSectionsColumnsLabel}
            </label>
            <select
              id="new-custom-section-columns"
              value={newSectionColumns}
              disabled={isReadOnly || draftSections.length >= MAX_CUSTOM_SECTIONS}
              onChange={(e) =>
                setNewSectionColumns(Number(e.target.value) === 2 ? 2 : 4)
              }
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] disabled:bg-slate-100 disabled:text-slate-500"
            >
              <option value={4}>{AR.settings.customSectionsColumns4Label}</option>
              <option value={2}>{AR.settings.customSectionsColumns2Label}</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={
              isReadOnly ||
              !newSectionTitle.trim() ||
              draftSections.length >= MAX_CUSTOM_SECTIONS
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] disabled:opacity-50 disabled:cursor-not-allowed rounded transition-colors shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{AR.settings.customSectionsAddSectionButton}</span>
          </button>
        </div>
        <p className="text-[11px] text-slate-500">
          {AR.settings.customSectionsMaxSectionsHint}
        </p>
      </form>

      {/* Defined Sections List */}
      {draftSections.length === 0 ? (
        <div className="p-3 bg-slate-50 border border-dashed border-slate-300 rounded text-xs text-slate-500 text-center">
          {AR.settings.customSectionsEmptyList}
        </div>
      ) : (
        <div className="space-y-3">
          {draftSections.map((section, sIdx) => {
            const fieldDraft = newFieldsDraft[section.id] || {
              label: '',
              type: 'text' as CustomFieldType,
            };

            return (
              <div
                key={section.id}
                className="border border-slate-300 rounded-md overflow-hidden bg-white"
              >
                {/* Section Header Editor Bar */}
                <div className="bg-slate-100 border-b border-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
                    <span className="text-[11px] font-mono font-bold text-[#14476B] px-1.5 py-0.5 bg-white border border-slate-300 rounded">
                      #{sIdx + 1}
                    </span>
                    <input
                      type="text"
                      maxLength={MAX_CUSTOM_LABEL_LEN}
                      value={section.title}
                      disabled={isReadOnly}
                      aria-label={`${AR.settings.customSectionsSectionTitleLabel} ${sIdx + 1}`}
                      onChange={(e) =>
                        handleUpdateSection(section.id, { title: e.target.value })
                      }
                      className="flex-1 min-w-[160px] px-2.5 py-1 text-xs font-bold text-slate-900 bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] disabled:bg-slate-100 disabled:text-slate-500"
                    />
                    <select
                      value={section.columns}
                      disabled={isReadOnly}
                      aria-label={`${AR.settings.customSectionsColumnsLabel} ${sIdx + 1}`}
                      onChange={(e) =>
                        handleUpdateSection(section.id, {
                          columns: Number(e.target.value) === 2 ? 2 : 4,
                        })
                      }
                      className="px-2 py-1 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] disabled:bg-slate-100 disabled:text-slate-500"
                    >
                      <option value={4}>{AR.settings.customSectionsColumns4Label}</option>
                      <option value={2}>{AR.settings.customSectionsColumns2Label}</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={isReadOnly || sIdx === 0}
                      onClick={() => handleMoveSection(sIdx, -1)}
                      title={AR.settings.customSectionsMoveUp}
                      className="p-1.5 text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed rounded"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isReadOnly || sIdx === draftSections.length - 1}
                      onClick={() => handleMoveSection(sIdx, 1)}
                      title={AR.settings.customSectionsMoveDown}
                      className="p-1.5 text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed rounded"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isReadOnly}
                      onClick={() => handleDeleteSection(section.id)}
                      title={AR.settings.customSectionsDeleteSection}
                      className="p-1.5 text-red-700 bg-white border border-red-200 hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Fields List + Add Field */}
                <div className="p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                    <span>{AR.settings.customSectionsFieldsHeading}</span>
                    <span className="tabular-nums">
                      {section.fields.length} / {MAX_CUSTOM_FIELDS_PER_SECTION}
                    </span>
                  </div>

                  {section.fields.length > 0 && (
                    <div className="space-y-1.5">
                      {section.fields.map((field, fIdx) => (
                        <div
                          key={field.id}
                          className="flex flex-wrap items-center gap-2 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5"
                        >
                          <span className="text-[11px] font-mono text-slate-500 tabular-nums w-5">
                            {fIdx + 1}.
                          </span>
                          <input
                            type="text"
                            maxLength={MAX_CUSTOM_LABEL_LEN}
                            value={field.label}
                            disabled={isReadOnly}
                            aria-label={`${section.title} - ${fIdx + 1}`}
                            onChange={(e) =>
                              handleUpdateField(section.id, field.id, {
                                label: e.target.value,
                              })
                            }
                            className="flex-1 min-w-[160px] px-2 py-1 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] disabled:bg-slate-100 disabled:text-slate-500"
                          />
                          <select
                            value={field.type}
                            disabled={isReadOnly}
                            aria-label={`${field.label} type`}
                            onChange={(e) =>
                              handleUpdateField(section.id, field.id, {
                                type: e.target.value as CustomFieldType,
                              })
                            }
                            className="w-28 px-2 py-1 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] disabled:bg-slate-100 disabled:text-slate-500"
                          >
                            <option value="text">
                              {AR.settings.customSectionsFieldTypeText}
                            </option>
                            <option value="number">
                              {AR.settings.customSectionsFieldTypeNumber}
                            </option>
                            <option value="date">
                              {AR.settings.customSectionsFieldTypeDate}
                            </option>
                          </select>
                          <button
                            type="button"
                            disabled={isReadOnly}
                            onClick={() => handleDeleteField(section.id, field.id)}
                            title={AR.settings.customSectionsDeleteField}
                            className="p-1 text-slate-400 hover:text-red-700 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Add Field Inline */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      maxLength={MAX_CUSTOM_LABEL_LEN}
                      value={fieldDraft.label}
                      disabled={
                        isReadOnly ||
                        section.fields.length >= MAX_CUSTOM_FIELDS_PER_SECTION
                      }
                      onChange={(e) =>
                        setNewFieldsDraft((prev) => ({
                          ...prev,
                          [section.id]: { ...fieldDraft, label: e.target.value },
                        }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddField(section.id);
                        }
                      }}
                      placeholder={AR.settings.customSectionsFieldLabelPlaceholder}
                      className="flex-1 min-w-[180px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] disabled:bg-slate-100 disabled:text-slate-500"
                    />
                    <select
                      value={fieldDraft.type}
                      disabled={
                        isReadOnly ||
                        section.fields.length >= MAX_CUSTOM_FIELDS_PER_SECTION
                      }
                      onChange={(e) =>
                        setNewFieldsDraft((prev) => ({
                          ...prev,
                          [section.id]: {
                            ...fieldDraft,
                            type: e.target.value as CustomFieldType,
                          },
                        }))
                      }
                      className="w-28 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] disabled:bg-slate-100 disabled:text-slate-500"
                    >
                      <option value="text">
                        {AR.settings.customSectionsFieldTypeText}
                      </option>
                      <option value="number">
                        {AR.settings.customSectionsFieldTypeNumber}
                      </option>
                      <option value="date">
                        {AR.settings.customSectionsFieldTypeDate}
                      </option>
                    </select>
                    <button
                      type="button"
                      disabled={
                        isReadOnly ||
                        !fieldDraft.label.trim() ||
                        section.fields.length >= MAX_CUSTOM_FIELDS_PER_SECTION
                      }
                      onClick={() => handleAddField(section.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#14476B] bg-sky-50 border border-sky-200 hover:bg-sky-100 disabled:opacity-50 disabled:cursor-not-allowed rounded transition-colors shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{AR.settings.customSectionsAddFieldButton}</span>
                    </button>
                  </div>
                  {section.fields.length >= MAX_CUSTOM_FIELDS_PER_SECTION && (
                    <p className="text-[11px] text-amber-800">
                      {AR.settings.customSectionsMaxFieldsHint}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <p className="text-[11px] text-slate-500">{AR.settings.customSectionsOrphanNote}</p>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="button"
          disabled={isReadOnly || isSaving}
          onClick={handleSaveAll}
          className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] disabled:opacity-50 disabled:cursor-not-allowed rounded transition-colors"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{isSaving ? AR.common.saving : AR.settings.customSectionsSaveButton}</span>
        </button>

        {hasUnsavedChanges && !isReadOnly && (
          <span className="text-xs font-semibold text-amber-800">
            {AR.settings.customSectionsUnsavedHint}
          </span>
        )}
      </div>

      {errorMsg && <p className="text-xs font-semibold text-red-700">{errorMsg}</p>}
      {savedMsg && (
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>{savedMsg}</span>
        </div>
      )}
    </section>
  );
};

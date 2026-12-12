import React, { useEffect, useState } from 'react';
import {
  Plus,
  Trash2,
  Edit3,
  Check,
  X,
  CheckCircle2,
  Hash,
  List,
  Users,
  Clock,
  Database,
  Printer,
  Briefcase,
} from 'lucide-react';
import {
  LoadDatabaseResult,
  PrintexDatabase,
  StorageInfo,
} from '../types/hr';
import {
  getEffectiveRehireGapMonths,
  updateRehireGapMonths,
} from '../services/hrOperations';
import { sanitizeRehireGapMonths } from '../services/storageService';
import { SettingsDataSection } from './SettingsDataSection';
import { SettingsLetterheadSection } from './SettingsLetterheadSection';
import { PrintThemeSection } from './PrintThemeSection';
import { CustomSectionsSection } from './CustomSectionsSection';
import { ImportWorkersSection } from './ImportWorkersSection';
import { TrashSection } from './TrashSection';
import { AR } from '../strings/ar';

interface SettingsScreenProps {
  db: PrintexDatabase;
  storageInfo: StorageInfo;
  isReadOnly: boolean;
  onCommitDatabase: (nextDb: PrintexDatabase) => Promise<void>;
  onDatabaseStateUpdated: (result: LoadDatabaseResult) => void;
  onStorageInfoUpdated: (info: StorageInfo) => void;
}

type EditableListKey = 'departments' | 'jobTitles' | 'stations' | 'exitReasons';
type SettingsTabId = 'backup' | 'printing' | 'hiring' | 'trash';

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  db,
  storageInfo,
  isReadOnly,
  onCommitDatabase,
  onDatabaseStateUpdated,
  onStorageInfoUpdated,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>('backup');
  const [highestCodeInput, setHighestCodeInput] = useState(
    String(db.settings.highestPayrollCode ?? 0)
  );
  const [highestCodeMsg, setHighestCodeMsg] = useState<string | null>(null);
  const [highestCodeErr, setHighestCodeErr] = useState<string | null>(null);

  const [initialHeadcountInput, setInitialHeadcountInput] = useState(
    String(db.settings.initialHeadcount ?? 500)
  );
  const [headcountBaseDateInput, setHeadcountBaseDateInput] = useState(
    db.settings.headcountBaseDate || ''
  );
  const [headcountMsg, setHeadcountMsg] = useState<string | null>(null);
  const [headcountErr, setHeadcountErr] = useState<string | null>(null);

  const [rehireGapMonthsInput, setRehireGapMonthsInput] = useState(
    String(getEffectiveRehireGapMonths(db))
  );
  const [rehireGapMsg, setRehireGapMsg] = useState<string | null>(null);
  const [rehireGapErr, setRehireGapErr] = useState<string | null>(null);

  useEffect(() => {
    setHighestCodeInput(String(db.settings.highestPayrollCode ?? 0));
    setInitialHeadcountInput(String(db.settings.initialHeadcount ?? 500));
    setHeadcountBaseDateInput(db.settings.headcountBaseDate || '');
    setRehireGapMonthsInput(String(getEffectiveRehireGapMonths(db)));
  }, [
    db.settings.highestPayrollCode,
    db.settings.initialHeadcount,
    db.settings.headcountBaseDate,
    db.settings.rehireGapMonths,
  ]);

  const [newItems, setNewItems] = useState<Record<EditableListKey, string>>({
    departments: '',
    jobTitles: '',
    stations: '',
    exitReasons: '',
  });
  const [listErrors, setListErrors] = useState<Partial<Record<EditableListKey, string>>>(
    {}
  );
  const [editingItem, setEditingItem] = useState<{
    listKey: EditableListKey;
    index: number;
    value: string;
  } | null>(null);

  const handleSaveHighestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;

    setHighestCodeErr(null);
    setHighestCodeMsg(null);

    const parsed = Number(highestCodeInput.trim());
    if (!highestCodeInput.trim() || !Number.isInteger(parsed) || parsed < 0) {
      setHighestCodeErr(AR.settings.highestCodeError);
      return;
    }

    await onCommitDatabase({
      ...db,
      settings: {
        ...db.settings,
        highestPayrollCode: parsed,
      },
    });
    setHighestCodeMsg(AR.settings.highestCodeSaved);
  };

  const handleSaveHeadcountSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;

    setHeadcountErr(null);
    setHeadcountMsg(null);

    const parsed = Number(initialHeadcountInput.trim());
    if (!initialHeadcountInput.trim() || !Number.isInteger(parsed) || parsed < 0) {
      setHeadcountErr(AR.settings.headcountNumberError);
      return;
    }

    const baseDate = headcountBaseDateInput.trim();
    if (!baseDate || !/^\d{4}-\d{2}-\d{2}$/.test(baseDate)) {
      setHeadcountErr(AR.settings.headcountDateError);
      return;
    }

    await onCommitDatabase({
      ...db,
      settings: {
        ...db.settings,
        initialHeadcount: parsed,
        headcountBaseDate: baseDate,
      },
    });
    setHeadcountMsg(AR.settings.headcountSaved);
  };

  const handleSaveRehireGap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;

    setRehireGapErr(null);
    setRehireGapMsg(null);

    const parsed = Number(rehireGapMonthsInput.trim());
    if (!rehireGapMonthsInput.trim() || !Number.isFinite(parsed)) {
      setRehireGapErr(AR.settings.rehireGapError);
      return;
    }

    const clamped = sanitizeRehireGapMonths(parsed);
    const nextDb = updateRehireGapMonths(db, clamped);
    await onCommitDatabase(nextDb);
    setRehireGapMonthsInput(String(clamped));
    setRehireGapMsg(AR.settings.rehireGapSavedNotice);
  };

  const handleAddItem = async (listKey: EditableListKey) => {
    if (isReadOnly) return;
    const val = newItems[listKey].trim();
    if (!val) {
      setListErrors({ ...listErrors, [listKey]: AR.settings.emptyItemError });
      return;
    }
    const currentList = db.settings[listKey];
    if (currentList.some((item) => item.trim() === val)) {
      setListErrors({ ...listErrors, [listKey]: AR.settings.duplicateItemError });
      return;
    }

    setListErrors({ ...listErrors, [listKey]: undefined });
    await onCommitDatabase({
      ...db,
      settings: {
        ...db.settings,
        [listKey]: [...currentList, val],
      },
    });
    setNewItems({ ...newItems, [listKey]: '' });
  };

  const handleDeleteItem = async (listKey: EditableListKey, index: number) => {
    if (isReadOnly) return;
    const currentList = db.settings[listKey];
    if (currentList.length <= 1) {
      setListErrors({ ...listErrors, [listKey]: AR.settings.minOneItemError });
      return;
    }
    setListErrors({ ...listErrors, [listKey]: undefined });
    await onCommitDatabase({
      ...db,
      settings: {
        ...db.settings,
        [listKey]: currentList.filter((_, i) => i !== index),
      },
    });
  };

  const handleSaveEditItem = async () => {
    if (!editingItem || isReadOnly) return;
    const { listKey, index, value } = editingItem;
    const trimmed = value.trim();
    if (!trimmed) {
      setListErrors({ ...listErrors, [listKey]: AR.settings.emptyItemError });
      return;
    }
    const currentList = db.settings[listKey];
    if (currentList.some((item, i) => i !== index && item.trim() === trimmed)) {
      setListErrors({ ...listErrors, [listKey]: AR.settings.duplicateItemError });
      return;
    }

    setListErrors({ ...listErrors, [listKey]: undefined });
    const nextList = currentList.map((item, i) => (i === index ? trimmed : item));
    await onCommitDatabase({
      ...db,
      settings: {
        ...db.settings,
        [listKey]: nextList,
      },
    });
    setEditingItem(null);
  };

  const listsConfig: Array<{ key: EditableListKey; title: string }> = [
    { key: 'departments', title: AR.settings.listNames.departments },
    { key: 'jobTitles', title: AR.settings.listNames.jobTitles },
    { key: 'stations', title: AR.settings.listNames.stations },
    { key: 'exitReasons', title: AR.settings.listNames.exitReasons },
  ];

  const trashCount = Array.isArray(db.trash) ? db.trash.length : 0;

  const tabsConfig: Array<{
    id: SettingsTabId;
    label: string;
    icon: React.ReactNode;
    badgeCount?: number;
  }> = [
    {
      id: 'backup',
      label: AR.settings.tabs.backup,
      icon: <Database className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'printing',
      label: AR.settings.tabs.printing,
      icon: <Printer className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'hiring',
      label: AR.settings.tabs.hiring,
      icon: <Briefcase className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'trash',
      label: AR.settings.tabs.trash,
      icon: <Trash2 className="w-3.5 h-3.5 shrink-0" />,
      badgeCount: trashCount > 0 ? trashCount : undefined,
    },
  ];

  return (
    <div className="space-y-4 max-w-6xl">
      {/* Sticky Internal Settings Tabs */}
      <div
        role="tablist"
        aria-label={AR.app.headers.settings}
        className="sticky top-0 z-20 bg-white border border-slate-200 rounded-md p-1.5 shadow-xs flex flex-wrap items-center gap-1.5"
      >
        {tabsConfig.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs rounded transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[#14476B] text-white font-bold shadow-xs'
                  : 'text-slate-700 hover:bg-slate-100 font-semibold'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {tab.badgeCount !== undefined && (
                <span
                  className={`px-1.5 py-0.2 text-[10px] rounded tabular-nums font-bold ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'bg-red-100 text-red-800'
                  }`}
                >
                  {tab.badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Data & Backup */}
      {activeTab === 'backup' && (
        <SettingsDataSection
          group="backup"
          db={db}
          storageInfo={storageInfo}
          isReadOnly={isReadOnly}
          onCommitDatabase={onCommitDatabase}
          onDatabaseStateUpdated={onDatabaseStateUpdated}
          onStorageInfoUpdated={onStorageInfoUpdated}
        />
      )}

      {/* Tab 2: Printing & Form */}
      {activeTab === 'printing' && (
        <div className="space-y-4">
          <SettingsLetterheadSection
            db={db}
            isReadOnly={isReadOnly}
            onCommitDatabase={onCommitDatabase}
          />

          <PrintThemeSection
            db={db}
            isReadOnly={isReadOnly}
            onCommitDatabase={onCommitDatabase}
          />

          <CustomSectionsSection
            db={db}
            isReadOnly={isReadOnly}
            onCommitDatabase={onCommitDatabase}
          />
        </div>
      )}

      {/* Tab 3: Hiring & Documents */}
      {activeTab === 'hiring' && (
        <div className="space-y-4">
          {/* Bulk Import Active Workers from Excel */}
          <ImportWorkersSection
            db={db}
            isReadOnly={isReadOnly}
            onCommitDatabase={onCommitDatabase}
            onDatabaseStateUpdated={onDatabaseStateUpdated}
          />

          {/* Initial Headcount & Base Date for Turnover Calculation */}
          <section className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
        <div className="flex items-center gap-2 pb-2 border-b border-slate-200">
          <Users className="w-4 h-4 text-[#14476B]" />
          <h2 className="text-sm font-bold text-slate-900">
            {AR.settings.headcountSectionTitle}
          </h2>
        </div>

        <form
          onSubmit={handleSaveHeadcountSettings}
          className="flex flex-wrap items-end gap-3"
        >
          <div className="w-full sm:w-52">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {AR.settings.initialHeadcountLabel}
            </label>
            <input
              type="number"
              min={0}
              step={1}
              value={initialHeadcountInput}
              disabled={isReadOnly}
              onChange={(e) => {
                setInitialHeadcountInput(e.target.value);
                setHeadcountErr(null);
                setHeadcountMsg(null);
              }}
              className="w-full px-3 py-1.5 text-sm font-mono tabular-nums ltr-field text-right border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
            />
          </div>

          <div className="w-full sm:w-52">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {AR.settings.headcountBaseDateLabel}
            </label>
            <input
              type="date"
              value={headcountBaseDateInput}
              disabled={isReadOnly}
              onChange={(e) => {
                setHeadcountBaseDateInput(e.target.value);
                setHeadcountErr(null);
                setHeadcountMsg(null);
              }}
              className="w-full px-3 py-1.5 text-sm tabular-nums border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
            />
          </div>

          {!isReadOnly && (
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] rounded transition-colors"
            >
              {AR.settings.saveHeadcountButton}
            </button>
          )}
        </form>

        <p className="text-xs text-slate-500">{AR.settings.headcountHint}</p>

        {headcountErr && (
          <p className="text-xs font-semibold text-red-700">{headcountErr}</p>
        )}
        {headcountMsg && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{headcountMsg}</span>
          </div>
        )}
      </section>

      {/* Highest Payroll Code */}
      <section className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
        <div className="flex items-center gap-2 pb-2 border-b border-slate-200">
          <Hash className="w-4 h-4 text-[#14476B]" />
          <h2 className="text-sm font-bold text-slate-900">
            {AR.settings.highestCodeSectionTitle}
          </h2>
        </div>

        <form
          onSubmit={handleSaveHighestCode}
          className="flex flex-wrap items-end gap-3"
        >
          <div className="w-full sm:w-72">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {AR.settings.highestCodeLabel}
            </label>
            <input
              type="number"
              min={0}
              step={1}
              value={highestCodeInput}
              disabled={isReadOnly}
              onChange={(e) => {
                setHighestCodeInput(e.target.value);
                setHighestCodeErr(null);
                setHighestCodeMsg(null);
              }}
              className="w-full px-3 py-1.5 text-sm font-mono tabular-nums ltr-field text-right border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
            />
          </div>

          {!isReadOnly && (
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] rounded transition-colors"
            >
              {AR.settings.saveHighestCodeButton}
            </button>
          )}
        </form>

        <p className="text-xs text-slate-500">{AR.settings.highestCodeHint}</p>

        {highestCodeErr && (
          <p className="text-xs font-semibold text-red-700">{highestCodeErr}</p>
        )}
        {highestCodeMsg && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{highestCodeMsg}</span>
          </div>
        )}
      </section>

      {/* Rehire Gap Rule Months */}
      <section className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
        <div className="flex items-center gap-2 pb-2 border-b border-slate-200">
          <Clock className="w-4 h-4 text-[#14476B]" />
          <h2 className="text-sm font-bold text-slate-900">
            {AR.settings.rehireGapSectionTitle}
          </h2>
        </div>

        <form onSubmit={handleSaveRehireGap} className="flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-72">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {AR.settings.rehireGapLabel}
            </label>
            <input
              type="number"
              aria-label={AR.settings.rehireGapLabel}
              step={1}
              value={rehireGapMonthsInput}
              disabled={isReadOnly}
              onChange={(e) => {
                setRehireGapMonthsInput(e.target.value);
                setRehireGapErr(null);
                setRehireGapMsg(null);
              }}
              className="w-full px-3 py-1.5 text-sm font-mono tabular-nums ltr-field text-right border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
            />
          </div>

          {!isReadOnly && (
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] rounded transition-colors"
            >
              {AR.settings.rehireGapSaveButton}
            </button>
          )}
        </form>

        <p className="text-xs text-slate-500">{AR.settings.rehireGapHint}</p>

        {rehireGapErr && (
          <p className="text-xs font-semibold text-red-700">{rehireGapErr}</p>
        )}
        {rehireGapMsg && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{rehireGapMsg}</span>
          </div>
        )}
      </section>

      {/* Male-only document checklist labels (kept inside SettingsDataSection group='hiring') */}
      <SettingsDataSection
        group="hiring"
        db={db}
        storageInfo={storageInfo}
        isReadOnly={isReadOnly}
        onCommitDatabase={onCommitDatabase}
        onDatabaseStateUpdated={onDatabaseStateUpdated}
        onStorageInfoUpdated={onStorageInfoUpdated}
      />

      {/* Editable Dropdown Lists */}
      <section className="bg-white border border-slate-200 rounded-md p-4 space-y-4">
        <div className="pb-2 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <List className="w-4 h-4 text-[#14476B]" />
            <h2 className="text-sm font-bold text-slate-900">
              {AR.settings.listsSectionTitle}
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {AR.settings.listsSectionHint}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {listsConfig.map(({ key, title }) => {
            const items = db.settings[key];
            const err = listErrors[key];

            return (
              <div
                key={key}
                className="border border-slate-200 rounded-md p-3.5 bg-slate-50/50 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-900">{title}</h3>
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {items.length} عنصر
                  </span>
                </div>

                {!isReadOnly && (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newItems[key]}
                      onChange={(e) =>
                        setNewItems({ ...newItems, [key]: e.target.value })
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddItem(key);
                        }
                      }}
                      placeholder={AR.settings.addItemPlaceholder}
                      className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddItem(key)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] rounded transition-colors shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{AR.common.add}</span>
                    </button>
                  </div>
                )}

                {err && <p className="text-xs font-medium text-red-700">{err}</p>}

                <div className="max-h-56 overflow-y-auto divide-y divide-slate-200 bg-white border border-slate-200 rounded">
                  {items.map((item, idx) => {
                    const isEditing =
                      editingItem?.listKey === key && editingItem.index === idx;

                    return (
                      <div
                        key={`${key}_${idx}`}
                        className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
                      >
                        {isEditing ? (
                          <div className="flex-1 flex items-center gap-1.5">
                            <input
                              type="text"
                              value={editingItem.value}
                              onChange={(e) =>
                                setEditingItem({
                                  ...editingItem,
                                  value: e.target.value,
                                })
                              }
                              className="flex-1 px-2 py-1 text-xs border border-[#14476B] rounded focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={handleSaveEditItem}
                              className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                              title={AR.common.save}
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingItem(null)}
                              className="p-1 text-slate-500 hover:bg-slate-100 rounded"
                              title={AR.common.cancel}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <span className="text-slate-800 font-medium">{item}</span>
                            {!isReadOnly && (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingItem({
                                      listKey: key,
                                      index: idx,
                                      value: item,
                                    })
                                  }
                                  className="p-1 text-slate-400 hover:text-[#14476B] transition-colors"
                                  title={AR.common.edit}
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteItem(key, idx)}
                                  className="p-1 text-slate-400 hover:text-red-700 transition-colors"
                                  title={AR.common.delete}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>
        </div>
      )}

      {/* Tab 4: Trash Bin */}
      {activeTab === 'trash' && (
        <TrashSection
          db={db}
          isReadOnly={isReadOnly}
          onCommitDatabase={onCommitDatabase}
        />
      )}
    </div>
  );
};

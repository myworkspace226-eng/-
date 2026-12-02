import React, { useState } from 'react';
import { Plus, Trash2, Edit3, Check, X, CheckCircle2, Hash, List } from 'lucide-react';
import { PrintexDatabase } from '../types/hr';
import { AR } from '../strings/ar';

interface SettingsScreenProps {
  db: PrintexDatabase;
  isReadOnly: boolean;
  onCommitDatabase: (nextDb: PrintexDatabase) => Promise<void>;
}

type EditableListKey = 'departments' | 'jobTitles' | 'stations' | 'exitReasons';

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  db,
  isReadOnly,
  onCommitDatabase,
}) => {
  const [highestCodeInput, setHighestCodeInput] = useState(
    String(db.settings.highestPayrollCode ?? 0)
  );
  const [highestCodeMsg, setHighestCodeMsg] = useState<string | null>(null);
  const [highestCodeErr, setHighestCodeErr] = useState<string | null>(null);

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

  return (
    <div className="space-y-4 max-w-6xl">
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
  );
};

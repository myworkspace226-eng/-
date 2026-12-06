import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Mail, RotateCcw } from 'lucide-react';
import { PrintexDatabase } from '../types/hr';
import { DEFAULT_LETTERHEAD } from '../utils/printFormatters';
import { updateLetterheadContact } from '../services/hrOperations';
import { AR } from '../strings/ar';

interface SettingsLetterheadSectionProps {
  db: PrintexDatabase;
  isReadOnly: boolean;
  onCommitDatabase: (nextDb: PrintexDatabase) => Promise<void>;
}

const MAX_EMAIL_LEN = 120;
const MAX_PHONE_LEN = 60;
const PHONE_HINT_REGEX = /^[0-9\s+\-\u2013]+$/;

export const SettingsLetterheadSection: React.FC<SettingsLetterheadSectionProps> = ({
  db,
  isReadOnly,
  onCommitDatabase,
}) => {
  const currentEmail = db.settings.letterhead?.email ?? DEFAULT_LETTERHEAD.email;
  const currentPhone =
    db.settings.letterhead?.phoneLine ?? DEFAULT_LETTERHEAD.phoneLine;

  const [emailInput, setEmailInput] = useState(currentEmail);
  const [phoneInput, setPhoneInput] = useState(currentPhone);
  const [isSaving, setIsSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setEmailInput(currentEmail);
    setPhoneInput(currentPhone);
  }, [currentEmail, currentPhone]);

  const trimmedEmail = emailInput.trim();
  const trimmedPhone = phoneInput.trim();
  const showEmailHint = Boolean(trimmedEmail) && !trimmedEmail.includes('@');
  const showPhoneHint = Boolean(trimmedPhone) && !PHONE_HINT_REGEX.test(trimmedPhone);

  const commitValues = async (nextEmail: string, nextPhone: string) => {
    if (isReadOnly) return;
    setIsSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      const nextDb = updateLetterheadContact(db, {
        email: nextEmail,
        phoneLine: nextPhone,
      });
      await onCommitDatabase(nextDb);
      setSavedMsg(AR.settings.letterheadSaved);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : AR.settings.letterheadSaveError
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await commitValues(emailInput, phoneInput);
  };

  const handleResetDefault = async () => {
    if (isReadOnly) return;
    setEmailInput(DEFAULT_LETTERHEAD.email);
    setPhoneInput(DEFAULT_LETTERHEAD.phoneLine);
    await commitValues(DEFAULT_LETTERHEAD.email, DEFAULT_LETTERHEAD.phoneLine);
  };

  return (
    <section className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
      <div className="flex items-center gap-2 pb-2 border-b border-slate-200">
        <Mail className="w-4 h-4 text-[#14476B]" />
        <h2 className="text-sm font-bold text-slate-900">
          {AR.settings.letterheadSectionTitle}
        </h2>
      </div>

      <div className="p-2.5 bg-amber-50 border border-amber-300 rounded flex items-center gap-2 text-xs text-amber-950 font-semibold">
        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
        <span>{AR.settings.letterheadLegalWarning}</span>
      </div>

      <form onSubmit={handleSaveSubmit} className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="letterhead-email"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              {AR.settings.letterheadEmailLabel}
            </label>
            <input
              id="letterhead-email"
              type="text"
              dir="ltr"
              maxLength={MAX_EMAIL_LEN}
              value={emailInput}
              disabled={isReadOnly}
              onChange={(e) => {
                setEmailInput(e.target.value.slice(0, MAX_EMAIL_LEN));
                setSavedMsg(null);
                setErrorMsg(null);
              }}
              className="w-full px-3 py-1.5 text-sm ltr-field text-left border border-slate-300 rounded focus:outline-none focus:border-[#14476B] disabled:bg-slate-100 disabled:text-slate-500"
            />
            {showEmailHint && (
              <p className="mt-1 text-[11px] text-amber-800">
                {AR.settings.letterheadEmailHint}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="letterhead-phone"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              {AR.settings.letterheadPhoneLabel}
            </label>
            <input
              id="letterhead-phone"
              type="text"
              dir="ltr"
              maxLength={MAX_PHONE_LEN}
              value={phoneInput}
              disabled={isReadOnly}
              onChange={(e) => {
                setPhoneInput(e.target.value.slice(0, MAX_PHONE_LEN));
                setSavedMsg(null);
                setErrorMsg(null);
              }}
              className="w-full px-3 py-1.5 text-sm tabular-nums ltr-field text-left border border-slate-300 rounded focus:outline-none focus:border-[#14476B] disabled:bg-slate-100 disabled:text-slate-500"
            />
            {showPhoneHint && (
              <p className="mt-1 text-[11px] text-amber-800">
                {AR.settings.letterheadPhoneHint}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={isReadOnly || isSaving}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] disabled:opacity-50 disabled:cursor-not-allowed rounded transition-colors"
          >
            {isSaving ? AR.common.saving : AR.settings.letterheadSaveButton}
          </button>

          <button
            type="button"
            disabled={isReadOnly || isSaving}
            onClick={handleResetDefault}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed rounded transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{AR.settings.letterheadResetButton}</span>
          </button>
        </div>
      </form>

      {errorMsg && (
        <p className="text-xs font-semibold text-red-700">{errorMsg}</p>
      )}
      {savedMsg && (
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>{savedMsg}</span>
        </div>
      )}
    </section>
  );
};

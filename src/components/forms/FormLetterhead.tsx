import React, { useLayoutEffect, useState } from 'react';
import { LetterheadSettings } from '../../types/hr';
import {
  DEFAULT_LETTERHEAD,
  formatDateTimeDDMMYYYYHHMM,
  safePrintText,
} from '../../utils/printFormatters';
import { AR } from '../../strings/ar';

interface FormLetterheadProps {
  letterhead?: LetterheadSettings;
  formTitle: string;
}

export const FormLetterhead: React.FC<FormLetterheadProps> = ({
  letterhead,
  formTitle,
}) => {
  const lh: LetterheadSettings = {
    ...DEFAULT_LETTERHEAD,
    ...(letterhead || {}),
  };

  const [imgSrc, setImgSrc] = useState(lh.logoPath || DEFAULT_LETTERHEAD.logoPath);

  const isCenter = lh.logoPosition === 'center';
  const isLeft = lh.logoPosition === 'left';

  return (
    <header className="print-avoid-break mb-3">
      <div
        className={`flex gap-4 pb-2.5 border-b-2 border-[#14476B] ${
          isCenter
            ? 'flex-col items-center text-center'
            : isLeft
              ? 'flex-row-reverse items-start justify-between'
              : 'flex-row items-start justify-between'
        }`}
      >
        {/* Logo */}
        <div
          className={`shrink-0 flex items-center ${
            isCenter ? 'justify-center' : 'justify-start'
          }`}
        >
          <img
            src={imgSrc}
            alt="PRINTEX Logo"
            onError={() => {
              if (imgSrc !== './build/icon.png') {
                setImgSrc('./build/icon.png');
              }
            }}
            className="h-[16mm] w-auto max-w-[48mm] object-contain"
          />
        </div>

        {/* Company Details Block (verbatim required phrasing, LTR isolated for Latin/phones/email) */}
        <div
          className={`min-w-0 flex-1 text-[9.5pt] leading-[1.45] text-slate-800 space-y-0.5 ${
            isCenter ? 'text-center' : isLeft ? 'text-right' : 'text-left'
          }`}
        >
          <div
            dir="ltr"
            className={`ltr-field font-bold text-[10.5pt] text-[#14476B] ${
              isCenter ? 'text-center' : isLeft ? 'text-right' : 'text-left'
            }`}
          >
            {safePrintText(lh.nameEn)}
          </div>
          <div className="font-bold text-[10.5pt] text-slate-900">
            {safePrintText(lh.nameAr)}
          </div>
          <div
            dir="ltr"
            className={`ltr-field text-[8.5pt] text-slate-700 break-words ${
              isCenter ? 'text-center' : isLeft ? 'text-right' : 'text-left'
            }`}
          >
            {safePrintText(lh.addressEn)}
          </div>
          <div className="text-[8.5pt] text-slate-700 break-words">
            {safePrintText(lh.addressAr)}
          </div>
          <div
            className={`text-[8.5pt] text-slate-700 flex flex-wrap items-center gap-x-2 ${
              isCenter
                ? 'justify-center'
                : isLeft
                  ? 'justify-start'
                  : 'justify-end'
            }`}
          >
            <span>
              {AR.forms.phonePrefix}{' '}
              <span dir="ltr" className="ltr-field font-medium tabular-nums inline-block">
                {safePrintText(lh.phoneLine)}
              </span>
            </span>
            <span aria-hidden="true">|</span>
            <span dir="ltr" className="ltr-field font-medium inline-block text-[#14476B]">
              {safePrintText(lh.email)}
            </span>
          </div>
        </div>
      </div>

      {/* Prominent Centered Form Title */}
      <div className="pt-2.5 pb-1 text-center">
        <h1 className="text-[14pt] font-bold text-[#14476B] tracking-normal">
          {formTitle}
        </h1>
      </div>
    </header>
  );
};

interface MiniContinuationHeaderProps {
  formTitle: string;
  applicationNumber?: string;
}

export const MiniContinuationHeader: React.FC<MiniContinuationHeaderProps> = ({
  formTitle,
  applicationNumber,
}) => {
  const safeAppNum = safePrintText(applicationNumber);
  return (
    <div className="print-avoid-break flex items-center justify-between gap-3 pb-2 mb-3 border-b-2 border-[#14476B] text-[9.5pt]">
      <div className="font-bold text-[#14476B]">{formTitle}</div>
      <div className="flex items-center gap-3 text-slate-700">
        {safeAppNum && (
          <span>
            {AR.forms.fields.applicationNumber}:{' '}
            <strong dir="ltr" className="ltr-field font-mono tabular-nums">
              {safeAppNum}
            </strong>
          </span>
        )}
        <span className="px-2 py-0.5 text-[8.5pt] font-bold bg-slate-100 border border-slate-300 rounded-xs text-[#14476B]">
          {AR.forms.continuationBadge}
        </span>
      </div>
    </div>
  );
};

interface FormControlFooterProps {
  formNumber: string;
  printedAt: string;
}

export const FormControlFooter: React.FC<FormControlFooterProps> = ({
  formNumber,
  printedAt,
}) => {
  return (
    <footer className="print-avoid-break pt-2 mt-3 border-t border-slate-300 flex items-center justify-between text-[8pt] text-slate-500">
      <div>
        {AR.forms.controlFooterPrefix}{' '}
        <span dir="ltr" className="ltr-field tabular-nums">
          {formNumber}
        </span>{' '}
        — {AR.forms.controlFooterVersionPrefix}{' '}
        <span dir="ltr" className="ltr-field tabular-nums">
          {AR.forms.versionLabel}
        </span>{' '}
        — {AR.forms.controlFooterPrintedAtPrefix}{' '}
        <span dir="ltr" className="ltr-field tabular-nums">
          {printedAt || formatDateTimeDDMMYYYYHHMM()}
        </span>
      </div>
      <div dir="ltr" className="ltr-field font-semibold text-slate-400">
        PRINTEX HR
      </div>
    </footer>
  );
};

interface SignatureBlockProps {
  rightBoxLabel: string;
  leftBoxLabel: string;
}

export const SignatureBlock: React.FC<SignatureBlockProps> = ({
  rightBoxLabel,
  leftBoxLabel,
}) => {
  return (
    <div className="print-avoid-break grid grid-cols-2 gap-5 mt-4">
      <div className="border border-slate-400 rounded-xs p-2.5 min-h-[22mm] flex flex-col justify-between">
        <div className="text-[9.5pt] font-bold text-slate-800">{rightBoxLabel}</div>
        <div className="h-[11mm]" />
        <div className="pt-1 border-t border-dotted border-slate-300 text-[8.5pt] text-slate-600 flex items-center justify-between">
          <span>{AR.forms.signatureDateLabel}</span>
          <span dir="ltr" className="ltr-field tracking-wider text-slate-400">
            .... / .... / ........
          </span>
        </div>
      </div>

      <div className="border border-slate-400 rounded-xs p-2.5 min-h-[22mm] flex flex-col justify-between">
        <div className="text-[9.5pt] font-bold text-slate-800">{leftBoxLabel}</div>
        <div className="h-[11mm]" />
        <div className="pt-1 border-t border-dotted border-slate-300 text-[8.5pt] text-slate-600 flex items-center justify-between">
          <span>{AR.forms.signatureDateLabel}</span>
          <span dir="ltr" className="ltr-field tracking-wider text-slate-400">
            .... / .... / ........
          </span>
        </div>
      </div>
    </div>
  );
};

interface PrintValueProps {
  value?: unknown;
  ltr?: boolean;
  mono?: boolean;
  bold?: boolean;
  multiline?: boolean;
}

export const PrintValue: React.FC<PrintValueProps> = ({
  value,
  ltr = false,
  mono = false,
  bold = false,
  multiline = false,
}) => {
  const clean = safePrintText(value);
  if (!clean) {
    return <span className="print-blank-line" aria-label="فراغ للكتابة اليدوية" />;
  }

  return (
    <span
      dir={ltr ? 'ltr' : undefined}
      className={`${ltr ? 'ltr-field inline-block max-w-full' : ''} ${
        mono ? 'font-mono tabular-nums' : 'tabular-nums'
      } ${bold ? 'font-bold' : ''} ${
        multiline ? 'whitespace-pre-wrap break-words' : 'break-words'
      }`}
    >
      {clean}
    </span>
  );
};

/**
 * Measures rendered single-page sheet height after fonts load.
 * When content overflows single A4 height (~1095px at 96dpi for 290mm),
 * automatically splits notes & signatures onto page 2 with MiniContinuationHeader.
 */
export function useA4OverflowSplit(
  sheetRef: React.RefObject<HTMLDivElement | null>,
  resetKey: string
): boolean {
  const [splitToSecondPage, setSplitToSecondPage] = useState(false);

  useLayoutEffect(() => {
    setSplitToSecondPage(false);
  }, [resetKey]);

  useLayoutEffect(() => {
    let cancelled = false;
    const measure = async () => {
      try {
        if (document.fonts?.ready) {
          await document.fonts.ready;
        }
      } catch {
        // ignore font API edge cases
      }
      requestAnimationFrame(() => {
        if (cancelled) return;
        const el = sheetRef.current;
        if (!el || splitToSecondPage) return;
        // 297mm ≈ 1122.5px at 96dpi; allow small rounding tolerance (1118px)
        if (el.scrollHeight > 1118) {
          setSplitToSecondPage(true);
        }
      });
    };
    measure();
    return () => {
      cancelled = true;
    };
  }, [sheetRef, splitToSecondPage, resetKey]);

  return splitToSecondPage;
}

import {
  ImportCommitRowDecision,
  ImportCommitResult,
  ImportParseResult,
  ImportTemplateResult,
  ParsedImportWorkerRow,
  PrintActionResult,
  ReportPrintPayload,
} from '../types/hr';
import { AR } from '../strings/ar';

interface Stage5ElectronBridge {
  isElectron?: boolean;
  downloadImportTemplate?: () => Promise<ImportTemplateResult>;
  selectAndParseExcel?: () => Promise<ImportParseResult>;
  commitWorkersImport?: (payload: {
    rows: ParsedImportWorkerRow[];
    decisions: ImportCommitRowDecision[];
  }) => Promise<ImportCommitResult>;
  printReport?: (payload: ReportPrintPayload) => Promise<PrintActionResult>;
  exportReportPdf?: (payload: ReportPrintPayload) => Promise<PrintActionResult>;
}

function getStage5Bridge(): Stage5ElectronBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { printexAPI?: Stage5ElectronBridge }).printexAPI;
}

export const importService = {
  isElectron(): boolean {
    return Boolean(getStage5Bridge()?.isElectron);
  },

  async downloadTemplate(): Promise<ImportTemplateResult> {
    const bridge = getStage5Bridge();
    if (bridge?.downloadImportTemplate) {
      return bridge.downloadImportTemplate();
    }
    return {
      status: 'error',
      message: AR.importWorkers.desktopOnlyMessage,
    };
  },

  async selectAndParseExcel(): Promise<ImportParseResult> {
    const bridge = getStage5Bridge();
    if (bridge?.selectAndParseExcel) {
      return bridge.selectAndParseExcel();
    }
    return {
      ok: false,
      error: AR.importWorkers.desktopOnlyMessage,
    };
  },

  async commitWorkersImport(payload: {
    rows: ParsedImportWorkerRow[];
    decisions: ImportCommitRowDecision[];
  }): Promise<ImportCommitResult> {
    const bridge = getStage5Bridge();
    if (bridge?.commitWorkersImport) {
      return bridge.commitWorkersImport(payload);
    }
    throw new Error(AR.importWorkers.desktopOnlyMessage);
  },

  async printReport(payload: ReportPrintPayload): Promise<PrintActionResult> {
    const bridge = getStage5Bridge();
    if (bridge?.printReport) {
      return bridge.printReport(payload);
    }
    return {
      status: 'error',
      message: AR.forms.preview.desktopOnlyMessage,
    };
  },

  async exportReportPdf(payload: ReportPrintPayload): Promise<PrintActionResult> {
    const bridge = getStage5Bridge();
    if (bridge?.exportReportPdf) {
      return bridge.exportReportPdf(payload);
    }
    return {
      status: 'error',
      message: AR.forms.preview.desktopOnlyMessage,
    };
  },
};

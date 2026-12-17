let electronModule = {};
if (process.versions && process.versions.electron) {
  try {
    const loadedElectron = require('electron');
    if (loadedElectron && typeof loadedElectron === 'object') {
      electronModule = loadedElectron;
    }
  } catch {
    electronModule = {};
  }
}
const { app, BrowserWindow, ipcMain, dialog, Menu, session } = electronModule;
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const XLSX = require('xlsx');
const { PrintexStorageManager, atomicWriteBuffer } = require('./storage.cjs');
const {
  createBackupZip,
  inspectBackupZip,
  restoreBackupZip,
  moveDataFolder,
  wipeAllData,
  runAutoDailyBackup,
} = require('./backup.cjs');
const {
  generateImportTemplateBuffer,
  parseAndValidateExcelBuffer,
  commitWorkersImport,
} = require('./import.cjs');

let mainWindow = null;
let storageManager = null;
let isPrintBusy = false;

const ALLOWED_FORM_IDS = new Set(['applicant', 'approval', 'start', 'docs-return']);
const SAFE_RECORD_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

const ACTIVE_WORKERS_XLSX_HEADERS = [
  'الكود الوظيفي',
  'الاسم',
  'القسم',
  'الوظيفة',
  'تاريخ البدء',
  'الراتب',
];

function sanitizeXlsxFormulaString(value) {
  const str = String(value ?? '');
  if (!str) return '';
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
}

function collectActiveWorkerRows(db) {
  const people = db && Array.isArray(db.people) ? db.people : [];
  const periods = db && Array.isArray(db.employmentPeriods) ? db.employmentPeriods : [];
  const applications = db && Array.isArray(db.applications) ? db.applications : [];

  const personById = new Map();
  for (const person of people) {
    if (person && person.id) {
      personById.set(person.id, person);
    }
  }

  const appById = new Map();
  const appByPeriodId = new Map();
  for (const appRec of applications) {
    if (!appRec || appRec.archived) continue;
    if (appRec.id) appById.set(appRec.id, appRec);
    if (appRec.employmentPeriodId) appByPeriodId.set(appRec.employmentPeriodId, appRec);
  }

  const rows = [];
  for (const period of periods) {
    if (!period || period.archived || period.status !== 'نشط') continue;
    const person = personById.get(period.personId);
    if (person && person.archived) continue;

    const linkedApp =
      (period.applicationId ? appById.get(period.applicationId) : null) ||
      appByPeriodId.get(period.id) ||
      null;

    const rawSalary =
      period.monthlySalary !== undefined && period.monthlySalary !== null
        ? period.monthlySalary
        : linkedApp &&
            linkedApp.monthlySalary !== undefined &&
            linkedApp.monthlySalary !== null
          ? linkedApp.monthlySalary
          : '';
    const salary =
      typeof rawSalary === 'number' && Number.isFinite(rawSalary) ? rawSalary : '';

    rows.push({
      employeeCode:
        typeof period.employeeCode === 'number' && Number.isFinite(period.employeeCode)
          ? period.employeeCode
          : '',
      fullNameAr: person && typeof person.fullNameAr === 'string' ? person.fullNameAr : '',
      department: typeof period.department === 'string' ? period.department : '',
      jobTitle: typeof period.jobTitle === 'string' ? period.jobTitle : '',
      startDate: period.startDateUnknown
        ? ''
        : typeof period.actualStartDate === 'string'
          ? period.actualStartDate
          : '',
      salary,
    });
  }

  rows.sort((a, b) => {
    const codeDiff = (Number(a.employeeCode) || 0) - (Number(b.employeeCode) || 0);
    if (codeDiff !== 0) return codeDiff;
    return String(a.fullNameAr).localeCompare(String(b.fullNameAr), 'ar');
  });

  return rows;
}

function buildActiveWorkersXlsxBuffer(db) {
  const rows = collectActiveWorkerRows(db);
  const aoa = [
    [...ACTIVE_WORKERS_XLSX_HEADERS],
    ...rows.map((row) => [
      row.employeeCode,
      sanitizeXlsxFormulaString(row.fullNameAr),
      sanitizeXlsxFormulaString(row.department),
      sanitizeXlsxFormulaString(row.jobTitle),
      sanitizeXlsxFormulaString(row.startDate),
      row.salary,
    ]),
  ];

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!views'] = [{ rightToLeft: true }];
  ws['!cols'] = [
    { wch: 16 },
    { wch: 30 },
    { wch: 20 },
    { wch: 22 },
    { wch: 15 },
    { wch: 14 },
  ];

  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, ws, 'العاملون الحاليون');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

function formatLocalDateStamp(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function exportActiveWorkersXlsx(sm, showSaveDialogFn, ownerWindow) {
  if (!sm) {
    return { status: 'error', message: 'تعذر الوصول إلى وحدة التخزين.' };
  }
  const info = sm.getInfo();
  if (info && info.isReadOnlyMode) {
    return {
      status: 'error',
      message: 'التصدير معطّل في وضع القراءة فقط (نسخة للاطلاع).',
    };
  }
  if (typeof showSaveDialogFn !== 'function') {
    return { status: 'error', message: 'تعذر فتح نافذة حفظ الملف.' };
  }

  try {
    const loaded = sm.loadDatabase();
    const db = loaded && loaded.database ? loaded.database : {};
    const rows = collectActiveWorkerRows(db);
    const buffer = buildActiveWorkersXlsxBuffer(db);
    const defaultDir =
      typeof sm.getLastPrintedFolderPath === 'function'
        ? sm.getLastPrintedFolderPath()
        : info && info.dataFolderPath
          ? info.dataFolderPath
          : '';
    const defaultFileName = `PRINTEX-Active-Workers-${formatLocalDateStamp()}.xlsx`;
    const saveResult = await showSaveDialogFn(ownerWindow || undefined, {
      title: 'تصدير العاملين الحاليين (Excel)',
      defaultPath: defaultDir ? path.join(defaultDir, defaultFileName) : defaultFileName,
      filters: [{ name: 'ملفات Excel', extensions: ['xlsx'] }],
    });

    if (!saveResult || saveResult.canceled || !saveResult.filePath) {
      return { status: 'canceled' };
    }

    const rawTarget = String(saveResult.filePath);
    const targetPath = rawTarget.toLowerCase().endsWith('.xlsx')
      ? rawTarget
      : `${rawTarget}.xlsx`;

    atomicWriteBuffer(targetPath, buffer);
    if (typeof sm.setLastPrintedFolderPath === 'function') {
      sm.setLastPrintedFolderPath(path.dirname(targetPath));
    }

    return {
      status: 'saved',
      filePath: targetPath,
      rowCount: rows.length,
    };
  } catch {
    return {
      status: 'error',
      message: 'تعذر حفظ ملف Excel للعاملين الحاليين. تأكد من صلاحيات المجلد المختار.',
    };
  }
}

function stampLastBackupAt(sm, timestampIso = new Date().toISOString()) {
  if (!sm) return null;
  const info = sm.getInfo();
  if (info && info.isReadOnlyMode) return null;
  const safeIso =
    typeof timestampIso === 'string' &&
    timestampIso.trim() &&
    !Number.isNaN(Date.parse(timestampIso.trim()))
      ? timestampIso.trim()
      : new Date().toISOString();
  const loaded = sm.loadDatabase();
  const db = loaded.database;
  sm.saveDatabase({
    ...db,
    settings: {
      ...db.settings,
      lastBackupAt: safeIso,
    },
  });
  return safeIso;
}

function runManualBackupWithStamp(sm, targetFolderPath, timestampIso) {
  const result = createBackupZip(sm, targetFolderPath);
  const lastBackupAt = stampLastBackupAt(sm, timestampIso);
  return lastBackupAt ? { ...result, lastBackupAt } : result;
}

function runAutoDailyBackupWithStamp(sm, options, timestampIso) {
  const result = runAutoDailyBackup(sm, options);
  if (result && result.ran) {
    const lastBackupAt = stampLastBackupAt(sm, timestampIso);
    return lastBackupAt ? { ...result, lastBackupAt } : result;
  }
  return result;
}

function isAllowedAppNavigation(targetUrl, devUrl, distIndexPath) {
  try {
    if (devUrl && targetUrl.startsWith(devUrl)) {
      return true;
    }
    const parsed = new URL(targetUrl);
    if (parsed.protocol === 'file:') {
      const targetFile = path.resolve(decodeURIComponent(parsed.pathname));
      const normalizedTarget =
        process.platform === 'win32' && targetFile.startsWith('\\')
          ? targetFile.slice(1)
          : targetFile;
      if (
        path.resolve(normalizedTarget).toLowerCase() ===
        distIndexPath.toLowerCase()
      ) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

function createWindow() {
  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 1100,
    minHeight: 720,
    title: 'نظام التعيينات – PRINTEX',
    backgroundColor: '#F1F5F9',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  // Security hardening: block opening any external links or popup windows
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  const distIndexPath = path.resolve(__dirname, '..', 'dist', 'index.html');

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isAllowedAppNavigation(targetUrl, devUrl, distIndexPath)) {
      event.preventDefault();
    }
  });

  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(distIndexPath);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

async function createHiddenPrintWindow(formId, recordId, query) {
  if (!ALLOWED_FORM_IDS.has(formId) || !SAFE_RECORD_ID_RE.test(recordId)) {
    throw new Error('معرّف النموذج أو السجل غير صالح للطباعة.');
  }

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  const distIndexPath = path.resolve(__dirname, '..', 'dist', 'index.html');

  const printWin = new BrowserWindow({
    show: false,
    width: 794,
    height: 1123,
    backgroundColor: '#ffffff',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  printWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  printWin.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isAllowedAppNavigation(targetUrl, devUrl, distIndexPath)) {
      event.preventDefault();
    }
  });

  let hashRoute = `/print/${formId}/${encodeURIComponent(recordId)}`;
  if (formId === 'docs-return' && query && typeof query === 'object') {
    const params = new URLSearchParams();
    if (query.receiverType === 'self' || query.receiverType === 'delegate') {
      params.set('r', query.receiverType);
    }
    if (typeof query.delegateName === 'string' && query.delegateName.trim()) {
      params.set('dn', query.delegateName.trim().slice(0, 120));
    }
    if (typeof query.delegateId === 'string' && query.delegateId.trim()) {
      params.set('di', query.delegateId.trim().slice(0, 60));
    }
    const qs = params.toString();
    if (qs) {
      hashRoute += `?${qs}`;
    }
  }
  if (devUrl) {
    const urlObj = new URL(devUrl);
    urlObj.hash = `#${hashRoute}`;
    await printWin.loadURL(urlObj.toString());
  } else {
    await printWin.loadFile(distIndexPath, { hash: hashRoute });
  }

  const readyState = await printWin.webContents.executeJavaScript(
    `new Promise((resolve) => {
      const deadline = Date.now() + 12000;
      const check = async () => {
        const errEl = document.querySelector('[data-print-error="true"]');
        if (errEl) {
          resolve({
            ok: false,
            error: errEl.getAttribute('data-error-message') || 'تعذر تجهيز النموذج للطباعة.',
          });
          return;
        }
        const readyEl = document.querySelector('[data-print-ready="true"]');
        if (readyEl) {
          try {
            await document.fonts.ready;
            const imgs = Array.from(document.querySelectorAll('img'));
            await Promise.all(
              imgs.map((img) => {
                if (img.complete) return Promise.resolve();
                return new Promise((res) => {
                  const timer = setTimeout(res, 3000);
                  img.addEventListener('load', () => { clearTimeout(timer); res(); }, { once: true });
                  img.addEventListener('error', () => { clearTimeout(timer); res(); }, { once: true });
                });
              })
            );
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                resolve({ ok: Boolean(document.querySelector('[data-print-ready="true"]')) });
              });
            });
            return;
          } catch {
            resolve({ ok: true });
            return;
          }
        }
        if (Date.now() > deadline) {
          resolve({ ok: false, error: 'انتهت مهلة تجهيز النموذج للطباعة.' });
          return;
        }
        setTimeout(check, 50);
      };
      check();
    });`,
    true
  );

  if (!readyState || !readyState.ok) {
    throw new Error(
      (readyState && readyState.error) || 'تعذر تجهيز النموذج للطباعة.'
    );
  }

  return printWin;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveLocalLogoDataUrl() {
  const candidates = [
    path.resolve(__dirname, '..', 'dist', 'assets', 'aistudio', 'logo.png_cd30aedc.png'),
    path.resolve(__dirname, '..', 'public', 'assets', 'aistudio', 'logo.png_cd30aedc.png'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const b64 = fs.readFileSync(candidate).toString('base64');
        return `data:image/png;base64,${b64}`;
      }
    } catch {
      // try next candidate
    }
  }
  return '';
}

function buildLocalFontFaceCss() {
  const distAssets = path.resolve(__dirname, '..', 'dist', 'assets');
  const srcFonts = path.resolve(__dirname, '..', 'src', 'assets', 'fonts');
  const searchDirs = [distAssets, srcFonts];

  const specs = [
    {
      prefix: 'ibm-plex-sans-arabic-arabic-400-normal',
      weight: 400,
      range:
        'U+0600-06FF, U+0750-077F, U+0870-088E, U+0890-0891, U+0898-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FEFC',
    },
    {
      prefix: 'ibm-plex-sans-arabic-latin-400-normal',
      weight: 400,
      range:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+FEFF, U+FFFD',
    },
    {
      prefix: 'ibm-plex-sans-arabic-arabic-600-normal',
      weight: 600,
      range:
        'U+0600-06FF, U+0750-077F, U+0870-088E, U+0890-0891, U+0898-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FEFC',
    },
    {
      prefix: 'ibm-plex-sans-arabic-arabic-700-normal',
      weight: 700,
      range:
        'U+0600-06FF, U+0750-077F, U+0870-088E, U+0890-0891, U+0898-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FEFC',
    },
    {
      prefix: 'ibm-plex-sans-arabic-latin-700-normal',
      weight: 700,
      range:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+FEFF, U+FFFD',
    },
  ];

  const rules = [];
  for (const spec of specs) {
    let matchedPath = '';
    for (const dir of searchDirs) {
      try {
        if (!fs.existsSync(dir)) continue;
        const files = fs.readdirSync(dir);
        const match = files.find(
          (f) => f.startsWith(spec.prefix) && f.endsWith('.woff2')
        );
        if (match) {
          matchedPath = path.join(dir, match);
          break;
        }
      } catch {
        // ignore missing directory
      }
    }
    if (matchedPath) {
      try {
        const b64 = fs.readFileSync(matchedPath).toString('base64');
        rules.push(`@font-face {
  font-family: "IBM Plex Sans Arabic";
  font-style: normal;
  font-weight: ${spec.weight};
  font-display: swap;
  src: url("data:font/woff2;base64,${b64}") format("woff2");
  unicode-range: ${spec.range};
}`);
      } catch {
        // ignore unreadable font file
      }
    }
  }
  return rules.join('\n');
}

function buildReportBadgeClass(tone) {
  switch (tone) {
    case 'green':
      return 'badge badge-green';
    case 'red':
      return 'badge badge-red';
    case 'amber':
      return 'badge badge-amber';
    case 'navy':
      return 'badge badge-navy';
    default:
      return 'badge badge-gray';
  }
}

function buildReportPrintHtml(payload) {
  const lh = (payload && payload.letterhead) || {};
  const logoDataUrl = resolveLocalLogoDataUrl();
  const fontCss = buildLocalFontFaceCss();

  const kpisHtml = Array.isArray(payload.kpis) && payload.kpis.length > 0
    ? `<div class="kpi-grid cols-${Math.min(4, Math.max(2, payload.kpis.length))}">
        ${payload.kpis
          .map(
            (k) => `<div class="kpi-card tone-${escapeHtml(k.tone || 'default')}">
              <div class="kpi-label">${escapeHtml(k.label)}</div>
              <div class="kpi-value">${escapeHtml(k.value)}</div>
            </div>`
          )
          .join('')}
      </div>`
    : '';

  const noticesHtml = Array.isArray(payload.notices) && payload.notices.length > 0
    ? payload.notices
        .map((n) => `<div class="notice-box">${escapeHtml(n)}</div>`)
        .join('')
    : '';

  const formulaHtml = payload.formulaText
    ? `<div class="formula-box">${escapeHtml(payload.formulaText)}</div>`
    : '';

  let chartHtml = '';
  if (payload.chart && Array.isArray(payload.chart.points) && payload.chart.points.length > 0) {
    const ch = payload.chart;
    if (ch.kind === 'horizontal-bars') {
      const maxVal = Math.max(1, ...ch.points.map((p) => Number(p.value) || 0));
      chartHtml = `<section class="chart-box">
        <div class="chart-header">
          <span class="chart-title">${escapeHtml(ch.title)}</span>
          ${ch.granularityNote ? `<span class="chart-note">${escapeHtml(ch.granularityNote)}</span>` : ''}
        </div>
        <div class="hbar-list">
          ${ch.points
            .map((pt) => {
              const val = Number(pt.value) || 0;
              const pct = Math.max(2, Math.min(100, Math.round((val / maxVal) * 100)));
              return `<div class="hbar-row">
                <div class="hbar-label">${escapeHtml(pt.label)}</div>
                <div class="hbar-track"><div class="hbar-fill tone-${escapeHtml(pt.colorTone || 'red')}" style="width:${pct}%"></div></div>
                <div class="hbar-val">${escapeHtml(val)}${pt.subLabel ? ` (${escapeHtml(pt.subLabel)})` : ''}</div>
              </div>`;
            })
            .join('')}
        </div>
      </section>`;
    } else {
      const isTurnover = ch.kind === 'turnover-bars';
      const threshold = Number(ch.thresholdPercent || 3);
      const rawMax = Math.max(1, ...ch.points.map((p) => Number(p.value) || 0));
      const scaleMax = isTurnover ? Math.max(5, Math.ceil(Math.max(rawMax, threshold) * 1.2)) : rawMax;
      const thresholdBottomPct = isTurnover
        ? Math.max(0, Math.min(98, (threshold / scaleMax) * 100))
        : 0;

      chartHtml = `<section class="chart-box">
        <div class="chart-header">
          <span class="chart-title">${escapeHtml(ch.title)}</span>
          ${ch.granularityNote ? `<span class="chart-note">${escapeHtml(ch.granularityNote)}</span>` : ''}
        </div>
        <div class="vbar-canvas">
          ${isTurnover ? `<div class="threshold-line" style="bottom:${thresholdBottomPct.toFixed(1)}%"><span>${escapeHtml(ch.thresholdLabel || 'حد التنبيه 3%')}</span></div>` : ''}
          <div class="vbar-cols">
            ${ch.points
              .map((pt) => {
                const val = Number(pt.value) || 0;
                const heightPct = val <= 0 ? 2 : Math.max(4, Math.min(100, Math.round((val / scaleMax) * 100)));
                const tone = pt.colorTone || (isTurnover ? (val < 1.5 ? 'green' : val <= 3 ? 'amber' : 'red') : 'navy');
                return `<div class="vbar-col">
                  <div class="vbar-val tone-text-${escapeHtml(tone)}">${escapeHtml(isTurnover ? `${val}%` : val)}</div>
                  <div class="vbar-track"><div class="vbar-fill tone-${escapeHtml(tone)}" style="height:${heightPct}%"></div></div>
                  <div class="vbar-lbl">${escapeHtml(pt.label)}</div>
                </div>`;
              })
              .join('')}
          </div>
        </div>
      </section>`;
    }
  }

  const tablesHtml = Array.isArray(payload.tables) && payload.tables.length > 0
    ? payload.tables
        .map((sec) => {
          const headCells = (sec.headers || [])
            .map((h) => `<th>${escapeHtml(h)}</th>`)
            .join('');
          const bodyRows = (sec.rows || [])
            .map(
              (row) => `<tr>${(row.cells || [])
                .map((cell) => {
                  const cls = [
                    cell.ltr ? 'ltr-cell' : '',
                    cell.mono ? 'mono-cell' : '',
                    cell.bold ? 'bold-cell' : '',
                  ]
                    .filter(Boolean)
                    .join(' ');
                  const inner = cell.badgeTone
                    ? `<span class="${buildReportBadgeClass(cell.badgeTone)}">${escapeHtml(cell.text)}</span>`
                    : escapeHtml(cell.text);
                  return `<td class="${cls}">${inner}</td>`;
                })
                .join('')}</tr>`
            )
            .join('');

          return `<div class="table-section">
            ${
              sec.sectionTitle
                ? `<div class="section-bar"><span>${escapeHtml(sec.sectionTitle)}</span>${
                    sec.sectionCountLabel
                      ? `<span class="section-count">${escapeHtml(sec.sectionCountLabel)}</span>`
                      : ''
                  }</div>`
                : ''
            }
            <table class="report-table">
              <thead><tr>${headCells}</tr></thead>
              <tbody>${bodyRows}</tbody>
            </table>
          </div>`;
        })
        .join('')
    : `<div class="empty-box">${escapeHtml(payload.emptyMessage || 'لا توجد بيانات مطابقة للفترة والفلاتر المحددة.')}</div>`;

  let footerBlockHtml = '';
  if (payload.footerMode === 'approvals') {
    footerBlockHtml = `<div class="approval-grid">
      <div class="approval-box">
        <div class="approval-title">اعتماد مدير الموارد البشرية</div>
        <div class="approval-lines">
          <span>التوقيع: .................................</span>
          <span>التاريخ: ...... / ...... / ..........</span>
        </div>
      </div>
      <div class="approval-box">
        <div class="approval-title">اعتماد مدير عام الشركة</div>
        <div class="approval-lines">
          <span>التوقيع: .................................</span>
          <span>التاريخ: ...... / ...... / ..........</span>
        </div>
      </div>
    </div>`;
  } else if (payload.footerMode === 'internalOnly') {
    footerBlockHtml = `<div class="internal-only-banner">للاستخدام الداخلي فقط — لا يُداول</div>`;
  }

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(payload.title || 'تقرير')}</title>
<style>
${fontCss}
@page {
  size: A4 portrait;
  margin: 10mm 10mm 16mm 10mm;
  @bottom-left {
    content: "صفحة " counter(page) " من " counter(pages);
    font-family: "IBM Plex Sans Arabic", Arial, sans-serif;
    font-size: 8pt;
    color: #475569;
  }
  @bottom-center {
    content: "أُنشئ بواسطة PR HireCheck — إدارة الموارد البشرية";
    font-family: "IBM Plex Sans Arabic", Arial, sans-serif;
    font-size: 7.5pt;
    color: #64748b;
  }
  @bottom-right {
    content: "وثيقة داخلية سرية";
    font-family: "IBM Plex Sans Arabic", Arial, sans-serif;
    font-size: 7.5pt;
    color: #64748b;
  }
}
* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: #ffffff;
  color: #0f172a;
  font-family: "IBM Plex Sans Arabic", "Segoe UI", Tahoma, Arial, sans-serif;
  direction: rtl;
  font-size: 8.5pt;
  line-height: 1.4;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
  overflow-x: hidden;
}
.report-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  padding-bottom: 8px;
  border-bottom: 2px solid #14476b;
  margin-bottom: 8px;
}
.logo-wrap img {
  height: 13mm;
  width: auto;
  max-width: 42mm;
  object-fit: contain;
}
.company-info {
  text-align: left;
  font-size: 8pt;
  color: #334155;
}
.company-en {
  direction: ltr;
  unicode-bidi: isolate;
  font-weight: 700;
  font-size: 9.5pt;
  color: #14476b;
}
.company-ar {
  font-weight: 700;
  font-size: 9.5pt;
  color: #0f172a;
}
.title-band {
  text-align: center;
  padding: 4px 0 6px;
  border-bottom: 1px solid #14476b;
  margin-bottom: 8px;
}
.title-band h1 {
  margin: 0;
  font-size: 13pt;
  font-weight: 700;
  color: #14476b;
}
.meta-line {
  margin-top: 4px;
  font-size: 8pt;
  color: #475569;
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 10px;
}
.kpi-grid {
  display: grid;
  gap: 6px;
  margin-bottom: 8px;
  break-inside: avoid;
}
.kpi-grid.cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.kpi-grid.cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.kpi-grid.cols-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.kpi-card {
  border: 1px solid #cbd5e1;
  border-radius: 4px;
  padding: 6px 8px;
  background: #f8fafc;
}
.kpi-card.tone-navy { border-color: #93c5fd; background: #eff6ff; }
.kpi-card.tone-green { border-color: #a7f3d0; background: #ecfdf5; }
.kpi-card.tone-amber { border-color: #fde68a; background: #fffbeb; }
.kpi-card.tone-red { border-color: #fecaca; background: #fef2f2; }
.kpi-label { font-size: 7.5pt; color: #475569; }
.kpi-value { font-size: 12pt; font-weight: 700; color: #0f172a; margin-top: 2px; font-variant-numeric: tabular-nums; }
.notice-box, .formula-box {
  border: 1px solid #bae6fd;
  background: #f0f9ff;
  color: #0c4a6e;
  padding: 5px 8px;
  border-radius: 4px;
  font-size: 7.8pt;
  margin-bottom: 7px;
  break-inside: avoid;
}
.chart-box {
  border: 1px solid #cbd5e1;
  border-radius: 4px;
  padding: 8px;
  margin-bottom: 9px;
  background: #ffffff;
  break-inside: avoid;
}
.chart-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}
.chart-title { font-weight: 700; font-size: 8.5pt; color: #14476b; }
.chart-note { font-size: 7.5pt; color: #64748b; }
.hbar-list { display: flex; flex-direction: column; gap: 5px; }
.hbar-row { display: grid; grid-template-columns: 95px 1fr 70px; align-items: center; gap: 8px; font-size: 7.8pt; }
.hbar-label { font-weight: 600; color: #1e293b; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hbar-track { height: 10px; background: #f1f5f9; border-radius: 3px; overflow: hidden; border: 1px solid #e2e8f0; }
.hbar-fill { height: 100%; border-radius: 2px; }
.hbar-val { text-align: left; font-variant-numeric: tabular-nums; font-weight: 600; color: #334155; }
.vbar-canvas {
  position: relative;
  height: 115px;
  padding-top: 16px;
  border-bottom: 1px solid #cbd5e1;
  display: flex;
  align-items: flex-end;
}
.vbar-cols {
  width: 100%;
  height: 90px;
  display: flex;
  align-items: flex-end;
  gap: 4px;
}
.vbar-col {
  flex: 1;
  min-width: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
}
.vbar-val { font-size: 6.5pt; font-weight: 700; font-variant-numeric: tabular-nums; margin-bottom: 2px; white-space: nowrap; }
.vbar-track { width: 70%; max-width: 24px; flex: 1; display: flex; align-items: flex-end; }
.vbar-fill { width: 100%; border-radius: 2px 2px 0 0; }
.vbar-lbl { font-size: 6.5pt; color: #475569; margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; font-variant-numeric: tabular-nums; }
.threshold-line {
  position: absolute;
  left: 0;
  right: 0;
  border-top: 1.5px dashed #dc2626;
  pointer-events: none;
  z-index: 2;
}
.threshold-line span {
  position: absolute;
  left: 4px;
  top: -13px;
  font-size: 6.8pt;
  font-weight: 700;
  color: #b91c1c;
  background: rgba(255,255,255,0.9);
  padding: 0 3px;
}
.tone-navy { background-color: #14476b; }
.tone-green { background-color: #15803d; }
.tone-amber { background-color: #d97706; }
.tone-red { background-color: #dc2626; }
.tone-text-navy { color: #14476b; }
.tone-text-green { color: #15803d; }
.tone-text-amber { color: #b45309; }
.tone-text-red { color: #b91c1c; }
.table-section { margin-bottom: 10px; }
.section-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  color: #14476b;
  font-weight: 700;
  padding: 4px 8px;
  font-size: 8.5pt;
  margin-bottom: 3px;
  break-after: avoid;
}
.report-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 7.8pt;
  table-layout: auto;
}
.report-table thead { display: table-header-group; }
.report-table tr { break-inside: avoid; page-break-inside: avoid; }
.report-table th {
  background: #14476b;
  color: #ffffff;
  font-weight: 700;
  padding: 4.5px 6px;
  border: 1px solid #14476b;
  text-align: right;
  white-space: nowrap;
}
.report-table td {
  padding: 4px 6px;
  border: 1px solid #cbd5e1;
  color: #0f172a;
  vertical-align: middle;
  font-variant-numeric: tabular-nums;
}
.report-table tbody tr:nth-child(even) { background: #f8fafc; }
.ltr-cell { direction: ltr; unicode-bidi: isolate; text-align: right; }
.mono-cell { font-family: "IBM Plex Sans Arabic", Consolas, monospace; }
.bold-cell { font-weight: 700; color: #14476b; }
.badge {
  display: inline-block;
  padding: 1px 6px;
  border-radius: 3px;
  font-size: 7pt;
  font-weight: 700;
  border: 1px solid transparent;
  white-space: nowrap;
}
.badge-green { background: #ecfdf5; color: #166534; border-color: #a7f3d0; }
.badge-red { background: #fef2f2; color: #991b1b; border-color: #fecaca; }
.badge-amber { background: #fffbeb; color: #92400e; border-color: #fde68a; }
.badge-navy { background: #eff6ff; color: #14476b; border-color: #bfdbfe; }
.badge-gray { background: #f1f5f9; color: #334155; border-color: #cbd5e1; }
.empty-box {
  padding: 14px;
  text-align: center;
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  color: #64748b;
  border-radius: 4px;
}
.approval-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin-top: 12px;
  break-inside: avoid;
  page-break-inside: avoid;
}
.approval-box {
  border: 1px solid #94a3b8;
  border-radius: 4px;
  padding: 8px 10px;
  min-height: 22mm;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}
.approval-title { font-weight: 700; color: #14476b; font-size: 8.5pt; }
.approval-lines {
  display: flex;
  justify-content: space-between;
  font-size: 7.8pt;
  color: #475569;
  margin-top: 10px;
}
.internal-only-banner {
  margin-top: 12px;
  padding: 7px 10px;
  border: 1.5px solid #dc2626;
  background: #fef2f2;
  color: #991b1b;
  text-align: center;
  font-weight: 700;
  font-size: 9pt;
  border-radius: 4px;
  break-inside: avoid;
}
</style>
</head>
<body>
  <header class="report-header">
    <div class="logo-wrap">
      ${logoDataUrl ? `<img src="${logoDataUrl}" alt="PRINTEX" />` : '<strong>PRINTEX</strong>'}
    </div>
    <div class="company-info">
      <div class="company-en">${escapeHtml(lh.nameEn || 'ESSAM M.SOGHYER & CO.')}</div>
      <div class="company-ar">${escapeHtml(lh.nameAr || 'عصام محمد صغير وشركاه')}</div>
      <div>${escapeHtml(lh.addressAr || '')}</div>
      <div dir="ltr" class="ltr-cell">${escapeHtml(lh.phoneLine || '')} | ${escapeHtml(lh.email || '')}</div>
    </div>
  </header>

  <div class="title-band">
    <h1>${escapeHtml(payload.title || 'تقرير الموارد البشرية')}</h1>
    <div class="meta-line">
      <span>الفترة: من ${escapeHtml(payload.fromDate || '—')} إلى ${escapeHtml(payload.toDate || '—')}</span>
      <span>|</span>
      <span>تاريخ الإصدار: ${escapeHtml(payload.generatedAt || '')}</span>
      ${payload.filterSummary ? `<span>|</span><span>${escapeHtml(payload.filterSummary)}</span>` : ''}
    </div>
  </div>

  ${formulaHtml}
  ${noticesHtml}
  ${kpisHtml}
  ${chartHtml}
  ${tablesHtml}
  ${footerBlockHtml}
</body>
</html>`;
}

async function createHiddenReportPrintWindow(reportPayload) {
  if (!reportPayload || typeof reportPayload !== 'object' || typeof reportPayload.title !== 'string') {
    throw new Error('بيانات التقرير المطلوب طباعته غير صالحة.');
  }

  const tmpDir = app.getPath('temp') || os.tmpdir();
  const tmpHtmlPath = path.join(
    tmpDir,
    `printex-report-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.html`
  );
  const htmlContent = buildReportPrintHtml(reportPayload);
  fs.writeFileSync(tmpHtmlPath, htmlContent, { encoding: 'utf8', mode: 0o600 });

  const expectedFileUrl = pathToFileURL(tmpHtmlPath).toString().toLowerCase();

  const printWin = new BrowserWindow({
    show: false,
    width: 794,
    height: 1123,
    backgroundColor: '#ffffff',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  printWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  printWin.webContents.on('will-navigate', (event, targetUrl) => {
    if (String(targetUrl || '').toLowerCase() !== expectedFileUrl) {
      event.preventDefault();
    }
  });

  await printWin.loadFile(tmpHtmlPath);

  await printWin.webContents.executeJavaScript(
    `new Promise((resolve) => {
      const finish = async () => {
        try {
          if (document.fonts && document.fonts.ready) {
            await document.fonts.ready;
          }
          const imgs = Array.from(document.querySelectorAll('img'));
          await Promise.all(
            imgs.map((img) => {
              if (img.complete) return Promise.resolve();
              return new Promise((res) => {
                const t = setTimeout(res, 2000);
                img.addEventListener('load', () => { clearTimeout(t); res(); }, { once: true });
                img.addEventListener('error', () => { clearTimeout(t); res(); }, { once: true });
              });
            })
          );
        } catch {}
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)));
      };
      finish();
    });`,
    true
  );

  return { printWin, tmpHtmlPath };
}

if (app && typeof app.whenReady === 'function') {
app.whenReady().then(() => {
  // Deny all browser permission requests (camera, mic, geolocation, notifications, etc.)
  if (session.defaultSession) {
    session.defaultSession.setPermissionRequestHandler(
      (_webContents, _permission, callback) => {
        callback(false);
      }
    );
  }

  storageManager = new PrintexStorageManager(app);

  // Explicit named IPC channels only
  ipcMain.handle('storage:get-info', () => storageManager.getInfo());
  ipcMain.handle('storage:load', () => storageManager.loadDatabase());
  ipcMain.handle('storage:save', (_event, db) => {
    if (!db || typeof db !== 'object' || !Array.isArray(db.people)) {
      throw new Error('بيانات غير صالحة للحفظ.');
    }
    return storageManager.saveDatabase(db);
  });
  ipcMain.handle('storage:save-attachment', (_event, payload) => {
    if (
      !payload ||
      typeof payload.fileName !== 'string' ||
      typeof payload.base64Data !== 'string'
    ) {
      throw new Error('بيانات المرفق غير صالحة.');
    }
    return storageManager.saveAttachment(payload);
  });
  ipcMain.handle('storage:read-attachment', (_event, relativePath) => {
    if (typeof relativePath !== 'string') return null;
    return storageManager.readAttachment(relativePath);
  });
  ipcMain.handle('storage:delete-attachment', (_event, payload) => {
    const info = storageManager.getInfo();
    if (info.isReadOnlyMode) {
      throw new Error('التطبيق في وضع القراءة فقط (نسخة للاطلاع) ولا يمكن حذف مرفقات.');
    }

    const relativePath =
      typeof payload === 'string'
        ? payload
        : payload && typeof payload.relativePath === 'string'
          ? payload.relativePath
          : '';
    const applicationId =
      payload && typeof payload === 'object' && typeof payload.applicationId === 'string'
        ? payload.applicationId.trim()
        : '';

    const normalizedRel = String(relativePath || '')
      .replace(/\\/g, '/')
      .trim();

    if (
      !normalizedRel ||
      normalizedRel.includes('\0') ||
      normalizedRel.startsWith('/') ||
      normalizedRel.split('/').includes('..') ||
      !normalizedRel.startsWith('attachments/')
    ) {
      return { ok: false, deleted: false, reason: 'invalid-path' };
    }

    const dataDir = path.resolve(storageManager.getDataFolderPath());
    const attachmentsDir = path.resolve(storageManager.getAttachmentsFolderPath());
    const targetPath = path.resolve(dataDir, normalizedRel);

    if (
      targetPath === attachmentsDir ||
      !targetPath.startsWith(attachmentsDir + path.sep) ||
      path.dirname(targetPath) !== attachmentsDir
    ) {
      return { ok: false, deleted: false, reason: 'outside-attachments' };
    }

    const loaded = storageManager.loadDatabase();
    const apps = (loaded && loaded.database && loaded.database.applications) || [];
    if (applicationId) {
      const targetApp = apps.find((a) => a.id === applicationId);
      const isOwned =
        targetApp &&
        Array.isArray(targetApp.attachments) &&
        targetApp.attachments.some(
          (att) =>
            att &&
            typeof att.relativePath === 'string' &&
            att.relativePath.replace(/\\/g, '/').trim() === normalizedRel
        );
      if (!isOwned) {
        return { ok: false, deleted: false, reason: 'not-owned-by-application' };
      }
    } else {
      const isOwnedByAnyApp = apps.some(
        (a) =>
          Array.isArray(a.attachments) &&
          a.attachments.some(
            (att) =>
              att &&
              typeof att.relativePath === 'string' &&
              att.relativePath.replace(/\\/g, '/').trim() === normalizedRel
          )
      );
      if (!isOwnedByAnyApp) {
        return { ok: false, deleted: false, reason: 'unlinked-attachment' };
      }
    }

    if (!fs.existsSync(targetPath)) {
      return { ok: true, deleted: false, reason: 'missing-on-disk' };
    }

    const stat = fs.lstatSync(targetPath);
    if (stat.isSymbolicLink() || stat.isDirectory()) {
      return { ok: false, deleted: false, reason: 'unsafe-file-type' };
    }

    const realAttachmentsDir = fs.realpathSync(attachmentsDir);
    const realTargetDir = fs.realpathSync(path.dirname(targetPath));
    if (realTargetDir !== realAttachmentsDir) {
      return { ok: false, deleted: false, reason: 'symlink-escape' };
    }

    fs.unlinkSync(targetPath);
    return { ok: true, deleted: true };
  });

  ipcMain.handle('storage:delete-trash-attachments', (_event, payload) => {
    const info = storageManager.getInfo();
    if (info.isReadOnlyMode) {
      throw new Error('التطبيق في وضع القراءة فقط (نسخة للاطلاع) ولا يمكن حذف مرفقات.');
    }

    const trashId =
      payload && typeof payload === 'object' && typeof payload.trashId === 'string'
        ? payload.trashId.trim()
        : '';
    const requestedPaths =
      payload && typeof payload === 'object' && Array.isArray(payload.relativePaths)
        ? payload.relativePaths
        : [];

    const dataDir = path.resolve(storageManager.getDataFolderPath());
    const attachmentsDir = path.resolve(storageManager.getAttachmentsFolderPath());
    const realAttachmentsDir = fs.existsSync(attachmentsDir)
      ? fs.realpathSync(attachmentsDir)
      : attachmentsDir;

    const loaded = storageManager.loadDatabase();
    const db = (loaded && loaded.database) || {};
    const activeApps = Array.isArray(db.applications) ? db.applications : [];
    const trashItems = Array.isArray(db.trash) ? db.trash : [];

    // Protect any file still referenced by any active application or another trash record
    const protectedPaths = new Set();
    for (const appRecord of activeApps) {
      if (!Array.isArray(appRecord?.attachments)) continue;
      for (const att of appRecord.attachments) {
        if (att && typeof att.relativePath === 'string') {
          protectedPaths.add(att.relativePath.replace(/\\/g, '/').trim());
        }
      }
    }
    for (const item of trashItems) {
      if (!item || item.id === trashId) continue;
      const paths = Array.isArray(item.attachmentsRelativePaths)
        ? item.attachmentsRelativePaths
        : [];
      for (const p of paths) {
        if (typeof p === 'string') {
          protectedPaths.add(p.replace(/\\/g, '/').trim());
        }
      }
    }

    const targetTrash = trashId ? trashItems.find((t) => t && t.id === trashId) : null;
    if (!targetTrash) {
      return {
        ok: false,
        deletedCount: 0,
        skippedPaths: [],
        reason: 'trash-item-not-found',
      };
    }

    const allowedTrashPaths = new Set(
      (Array.isArray(targetTrash.attachmentsRelativePaths)
        ? targetTrash.attachmentsRelativePaths
        : []
      )
        .filter((p) => typeof p === 'string')
        .map((p) => p.replace(/\\/g, '/').trim())
    );

    let deletedCount = 0;
    const skippedPaths = [];

    for (const rawRel of requestedPaths) {
      if (typeof rawRel !== 'string') continue;
      const normalizedRel = rawRel.replace(/\\/g, '/').trim();
      if (
        !normalizedRel ||
        normalizedRel.includes('\0') ||
        normalizedRel.startsWith('/') ||
        normalizedRel.split('/').includes('..') ||
        !normalizedRel.startsWith('attachments/')
      ) {
        skippedPaths.push(rawRel);
        continue;
      }

      if (!allowedTrashPaths.has(normalizedRel) || protectedPaths.has(normalizedRel)) {
        skippedPaths.push(rawRel);
        continue;
      }

      const targetPath = path.resolve(dataDir, normalizedRel);
      if (
        targetPath === attachmentsDir ||
        !targetPath.startsWith(attachmentsDir + path.sep) ||
        path.dirname(targetPath) !== attachmentsDir
      ) {
        skippedPaths.push(rawRel);
        continue;
      }

      if (!fs.existsSync(targetPath)) {
        continue;
      }

      const stat = fs.lstatSync(targetPath);
      if (stat.isSymbolicLink() || stat.isDirectory()) {
        skippedPaths.push(rawRel);
        continue;
      }

      const realTargetDir = fs.realpathSync(path.dirname(targetPath));
      if (realTargetDir !== realAttachmentsDir) {
        skippedPaths.push(rawRel);
        continue;
      }

      fs.unlinkSync(targetPath);
      deletedCount += 1;
    }

    return { ok: true, deletedCount, skippedPaths };
  });
  ipcMain.handle('storage:set-data-folder', (_event, folderPath) => {
    if (typeof folderPath !== 'string') {
      throw new Error('مسار المجلد غير صالح.');
    }
    return storageManager.setDataFolderPath(folderPath);
  });
  ipcMain.handle('storage:set-readonly', (_event, isReadOnly) =>
    storageManager.setReadOnlyMode(Boolean(isReadOnly))
  );
  ipcMain.handle('dialog:select-folder', async (_event, optionsOrTitle) => {
    if (!mainWindow) return null;
    const title =
      typeof optionsOrTitle === 'string'
        ? optionsOrTitle
        : optionsOrTitle && typeof optionsOrTitle.title === 'string'
          ? optionsOrTitle.title
          : 'اختر المجلد';
    const defaultPath =
      optionsOrTitle &&
      typeof optionsOrTitle === 'object' &&
      typeof optionsOrTitle.defaultPath === 'string' &&
      optionsOrTitle.defaultPath
        ? optionsOrTitle.defaultPath
        : undefined;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: title || 'اختر المجلد',
      defaultPath,
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || !result.filePaths.length) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('backup:create', (_event, targetFolderPath) => {
    if (typeof targetFolderPath !== 'string' || !targetFolderPath.trim()) {
      throw new Error('يرجى اختيار مجلد صالح لحفظ النسخة الاحتياطية.');
    }
    return runManualBackupWithStamp(storageManager, targetFolderPath.trim());
  });

  ipcMain.handle('backup:inspect-dialog', async () => {
    if (!mainWindow) return null;
    const defaultDir = storageManager.getLastBackupFolderPath() || undefined;
    const openResult = await dialog.showOpenDialog(mainWindow, {
      title: 'اختر ملف النسخة الاحتياطية (ZIP)',
      defaultPath: defaultDir,
      filters: [{ name: 'ملفات النسخ الاحتياطي (ZIP)', extensions: ['zip'] }],
      properties: ['openFile'],
    });
    if (openResult.canceled || !openResult.filePaths.length) return null;
    return inspectBackupZip(openResult.filePaths[0]);
  });

  ipcMain.handle('backup:restore', (_event, payload) => {
    if (
      !payload ||
      typeof payload.zipFilePath !== 'string' ||
      !payload.zipFilePath.trim()
    ) {
      throw new Error('بيانات استعادة النسخة الاحتياطية غير صالحة.');
    }
    return restoreBackupZip(storageManager, {
      zipFilePath: payload.zipFilePath.trim(),
      restoreAsReadOnly: Boolean(payload.restoreAsReadOnly),
    });
  });

  ipcMain.handle('backup:move-data-folder', (_event, destinationFolderPath) => {
    if (typeof destinationFolderPath !== 'string' || !destinationFolderPath.trim()) {
      throw new Error('يرجى اختيار مجلد وجهة صالح.');
    }
    return moveDataFolder(storageManager, destinationFolderPath.trim(), app);
  });

  ipcMain.handle('backup:wipe-all', (_event, payload) => {
    if (!payload || typeof payload !== 'object') {
      throw new Error('بيانات طلب المسح غير صالحة.');
    }
    return wipeAllData(storageManager, {
      backupZipPath:
        typeof payload.backupZipPath === 'string' ? payload.backupZipPath : '',
      confirmationText:
        typeof payload.confirmationText === 'string'
          ? payload.confirmationText
          : '',
      acknowledged: Boolean(payload.acknowledged),
    });
  });

  ipcMain.handle('backup:run-auto-daily', (_event, payload) => {
    return runAutoDailyBackupWithStamp(storageManager, {
      targetFolderPath:
        payload && typeof payload.targetFolderPath === 'string'
          ? payload.targetFolderPath
          : '',
      force: Boolean(payload && payload.force),
    });
  });

  ipcMain.handle('print:form', async (_event, payload) => {
    if (isPrintBusy) {
      return {
        status: 'busy',
        message: 'توجد عملية طباعة جارية حاليًا. يرجى الانتظار حتى تنتهي.',
      };
    }

    const formId = payload && typeof payload.formId === 'string' ? payload.formId : '';
    const recordId =
      payload && typeof payload.recordId === 'string' ? payload.recordId : '';

    isPrintBusy = true;
    let printWin = null;
    try {
      printWin = await createHiddenPrintWindow(
        formId,
        recordId,
        payload && typeof payload === 'object' ? payload.query : undefined
      );

      const printers = await printWin.webContents.getPrintersAsync();
      if (!Array.isArray(printers) || printers.length === 0) {
        return {
          status: 'error',
          message: 'لا توجد طابعة متاحة. تأكد من توصيل الطابعة أو اختر حفظ PDF',
        };
      }

      const printOutcome = await new Promise((resolve) => {
        printWin.webContents.print(
          {
            silent: false,
            printBackground: true,
            pageSize: 'A4',
            margins: { marginType: 'none' },
          },
          (success, failureReason) => {
            if (success) {
              resolve({ status: 'printed' });
              return;
            }
            const reason = String(failureReason || '').toLowerCase();
            if (reason.includes('cancel')) {
              resolve({ status: 'canceled' });
              return;
            }
            resolve({
              status: 'error',
              message: 'لا توجد طابعة متاحة. تأكد من توصيل الطابعة أو اختر حفظ PDF',
            });
          }
        );
      });

      return printOutcome;
    } catch (err) {
      const msg = err && typeof err.message === 'string' ? err.message.trim() : '';
      const isCleanArabicMessage = /^[\u0600-\u06FF\s0-9.:،؛؟\-–()]+$/.test(msg);
      return {
        status: 'error',
        message: isCleanArabicMessage
          ? msg
          : 'لا توجد طابعة متاحة. تأكد من توصيل الطابعة أو اختر حفظ PDF',
      };
    } finally {
      if (printWin && !printWin.isDestroyed()) {
        printWin.close();
      }
      isPrintBusy = false;
    }
  });

  ipcMain.handle('print:export-pdf', async (_event, payload) => {
    if (isPrintBusy) {
      return {
        status: 'busy',
        message: 'توجد عملية طباعة أو تصدير جارية حاليًا. يرجى الانتظار.',
      };
    }

    const formId = payload && typeof payload.formId === 'string' ? payload.formId : '';
    const recordId =
      payload && typeof payload.recordId === 'string' ? payload.recordId : '';
    const rawFileName =
      payload && typeof payload.suggestedFileName === 'string'
        ? payload.suggestedFileName
        : `PRINTEX-${formId}.pdf`;
    const safeFileName = path
      .basename(rawFileName)
      .replace(/[\\/:*?"<>|]/g, '-')
      .replace(/\s+/g, '-');
    const normalizedFileName = safeFileName.toLowerCase().endsWith('.pdf')
      ? safeFileName
      : `${safeFileName}.pdf`;

    isPrintBusy = true;
    let printWin = null;
    try {
      const defaultDir = storageManager.getLastPrintedFolderPath();
      const saveResult = await dialog.showSaveDialog(mainWindow, {
        title: 'حفظ النموذج بصيغة PDF',
        defaultPath: path.join(defaultDir, normalizedFileName),
        filters: [{ name: 'ملفات PDF', extensions: ['pdf'] }],
      });

      if (saveResult.canceled || !saveResult.filePath) {
        return { status: 'canceled' };
      }

      printWin = await createHiddenPrintWindow(formId, recordId);

      const pdfBuffer = await printWin.webContents.printToPDF({
        pageSize: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
      });

      atomicWriteBuffer(saveResult.filePath, pdfBuffer);
      storageManager.setLastPrintedFolderPath(path.dirname(saveResult.filePath));

      return {
        status: 'saved',
        filePath: saveResult.filePath,
      };
    } catch {
      return {
        status: 'error',
        message: 'تعذر حفظ ملف PDF. تأكد من صلاحيات المجلد المختار وأعد المحاولة.',
      };
    } finally {
      if (printWin && !printWin.isDestroyed()) {
        printWin.close();
      }
      isPrintBusy = false;
    }
  });

  // Bulk Excel Worker Import IPCs
  ipcMain.handle('import:download-template', async () => {
    if (!mainWindow) return { status: 'canceled' };
    const info = storageManager.getInfo();
    if (info.isReadOnlyMode) {
      return {
        status: 'error',
        message: 'البرنامج في وضع القراءة فقط (نسخة للاطلاع).',
      };
    }

    try {
      const defaultDir =
        storageManager.getLastBackupFolderPath() ||
        app.getPath('desktop') ||
        app.getPath('downloads');
      const saveRes = await dialog.showSaveDialog(mainWindow, {
        title: 'حفظ قالب استيراد العمال (Excel)',
        defaultPath: path.join(defaultDir, 'قالب-استيراد-العمال-PRINTEX.xlsx'),
        filters: [{ name: 'ملفات Excel', extensions: ['xlsx'] }],
      });
      if (saveRes.canceled || !saveRes.filePath) {
        return { status: 'canceled' };
      }
      const buffer = generateImportTemplateBuffer();
      atomicWriteBuffer(saveRes.filePath, buffer);
      return { status: 'saved', filePath: saveRes.filePath };
    } catch {
      return {
        status: 'error',
        message: 'تعذر حفظ ملف القالب. تأكد من صلاحيات المجلد المختار.',
      };
    }
  });

  ipcMain.handle('import:parse-excel', async () => {
    if (!mainWindow) return { ok: false, canceled: true };
    const info = storageManager.getInfo();
    if (info.isReadOnlyMode) {
      return {
        ok: false,
        error: 'الاستيراد معطّل في وضع القراءة فقط (نسخة للاطلاع).',
      };
    }

    const openRes = await dialog.showOpenDialog(mainWindow, {
      title: 'اختر ملف Excel لبيانات العمال الحاليين',
      filters: [{ name: 'ملفات Excel', extensions: ['xlsx', 'xls'] }],
      properties: ['openFile'],
    });
    if (openRes.canceled || !openRes.filePaths.length) {
      return { ok: false, canceled: true };
    }

    const filePath = openRes.filePaths[0];
    try {
      const buffer = fs.readFileSync(filePath);
      const loaded = storageManager.loadDatabase();
      const parsed = parseAndValidateExcelBuffer(buffer, loaded.database);
      return {
        ...parsed,
        filePath,
        fileName: path.basename(filePath),
      };
    } catch (err) {
      return {
        ok: false,
        filePath,
        fileName: path.basename(filePath),
        error:
          err instanceof Error && err.message
            ? err.message
            : 'تعذر قراءة ملف Excel المختار.',
      };
    }
  });

  ipcMain.handle('import:commit', (_event, payload) => {
    if (!payload || !Array.isArray(payload.rows)) {
      throw new Error('بيانات الاستيراد المرسلة غير صالحة.');
    }
    return commitWorkersImport(storageManager, {
      rows: payload.rows,
      decisions: Array.isArray(payload.decisions) ? payload.decisions : [],
    });
  });

  ipcMain.handle('export:workers-xlsx', () =>
    exportActiveWorkersXlsx(
      storageManager,
      dialog.showSaveDialog.bind(dialog),
      mainWindow
    )
  );

  // Report Direct Print & PDF Export IPCs (available in Read-Only mode too)
  ipcMain.handle('print:report', async (_event, payload) => {
    if (isPrintBusy) {
      return {
        status: 'busy',
        message: 'توجد عملية طباعة جارية حاليًا. يرجى الانتظار حتى تنتهي.',
      };
    }

    isPrintBusy = true;
    let printWin = null;
    let tmpHtmlPath = '';
    try {
      const created = await createHiddenReportPrintWindow(payload);
      printWin = created.printWin;
      tmpHtmlPath = created.tmpHtmlPath;

      const printers = await printWin.webContents.getPrintersAsync();
      if (!Array.isArray(printers) || printers.length === 0) {
        return {
          status: 'error',
          message: 'لا توجد طابعة متاحة. تأكد من توصيل الطابعة أو اختر حفظ PDF',
        };
      }

      const printOutcome = await new Promise((resolve) => {
        printWin.webContents.print(
          {
            silent: false,
            printBackground: true,
            pageSize: 'A4',
            margins: { marginType: 'none' },
          },
          (success, failureReason) => {
            if (success) {
              resolve({ status: 'printed' });
              return;
            }
            const reason = String(failureReason || '').toLowerCase();
            if (reason.includes('cancel')) {
              resolve({ status: 'canceled' });
              return;
            }
            resolve({
              status: 'error',
              message: 'لا توجد طابعة متاحة. تأكد من توصيل الطابعة أو اختر حفظ PDF',
            });
          }
        );
      });
      return printOutcome;
    } catch (err) {
      return {
        status: 'error',
        message:
          err instanceof Error && err.message
            ? err.message
            : 'تعذر طباعة التقرير. اختر حفظ PDF كبديل.',
      };
    } finally {
      if (printWin && !printWin.isDestroyed()) {
        printWin.close();
      }
      if (tmpHtmlPath && fs.existsSync(tmpHtmlPath)) {
        try {
          fs.unlinkSync(tmpHtmlPath);
        } catch {
          // ignore temp cleanup failure
        }
      }
      isPrintBusy = false;
    }
  });

  ipcMain.handle('print:report-pdf', async (_event, payload) => {
    if (isPrintBusy) {
      return {
        status: 'busy',
        message: 'توجد عملية طباعة أو تصدير جارية حاليًا. يرجى الانتظار.',
      };
    }

    const rawFileName =
      payload && typeof payload.suggestedFileName === 'string'
        ? payload.suggestedFileName
        : 'PRINTEX-Report.pdf';
    const safeFileName = path
      .basename(rawFileName)
      .replace(/[\\/:*?"<>|]/g, '-')
      .replace(/\s+/g, '-');
    const normalizedFileName = safeFileName.toLowerCase().endsWith('.pdf')
      ? safeFileName
      : `${safeFileName}.pdf`;

    isPrintBusy = true;
    let printWin = null;
    let tmpHtmlPath = '';
    try {
      const defaultDir = storageManager.getLastPrintedFolderPath();
      const saveResult = await dialog.showSaveDialog(mainWindow, {
        title: 'حفظ التقرير بصيغة PDF',
        defaultPath: path.join(defaultDir, normalizedFileName),
        filters: [{ name: 'ملفات PDF', extensions: ['pdf'] }],
      });
      if (saveResult.canceled || !saveResult.filePath) {
        return { status: 'canceled' };
      }

      const created = await createHiddenReportPrintWindow(payload);
      printWin = created.printWin;
      tmpHtmlPath = created.tmpHtmlPath;

      const pdfBuffer = await printWin.webContents.printToPDF({
        pageSize: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
      });

      atomicWriteBuffer(saveResult.filePath, pdfBuffer);
      storageManager.setLastPrintedFolderPath(path.dirname(saveResult.filePath));

      return {
        status: 'saved',
        filePath: saveResult.filePath,
      };
    } catch {
      return {
        status: 'error',
        message: 'تعذر حفظ ملف التقرير بصيغة PDF. تأكد من صلاحيات المجلد المختار.',
      };
    } finally {
      if (printWin && !printWin.isDestroyed()) {
        printWin.close();
      }
      if (tmpHtmlPath && fs.existsSync(tmpHtmlPath)) {
        try {
          fs.unlinkSync(tmpHtmlPath);
        } catch {
          // ignore temp cleanup failure
        }
      }
      isPrintBusy = false;
    }
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
}

module.exports = {
  ACTIVE_WORKERS_XLSX_HEADERS,
  buildActiveWorkersXlsxBuffer,
  exportActiveWorkersXlsx,
  stampLastBackupAt,
  runManualBackupWithStamp,
  runAutoDailyBackupWithStamp,
};

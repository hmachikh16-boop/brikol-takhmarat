'use strict';

/*
 * بريكول تخمارت — تطبيق الحاسوب (Electron)
 * كيشعل السيرفر المحلي وكيحل لوحة التحكم فنافذة مستقلة.
 */

const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.PORT || 3456);
const BASE = `http://127.0.0.1:${PORT}`;

const APP_VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version || '1.0.0';
  } catch {
    return '1.0.0';
  }
})();

// قاعدة البيانات فمجلد بيانات المستخدم (ماشي داخل ملفات التطبيق)
process.env.BRICOL_DATA_DIR = path.join(app.getPath('userData'), 'data');
process.env.PORT = String(PORT);

let win = null;

// ---------------------------------------------------------------------------
// السيرفر
// ---------------------------------------------------------------------------
function probeServer() {
  return new Promise((resolve) => {
    const req = http.get(BASE + '/api/meta', (res) => {
      res.resume();
      resolve(true);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(900, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function ensureServer() {
  if (await probeServer()) return true;
  try {
    require(path.join(ROOT, 'server.js'));
  } catch (err) {
    console.error('[server]', err);
  }
  for (let i = 0; i < 40; i++) {
    if (await probeServer()) return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

// ---------------------------------------------------------------------------
// النافذة
// ---------------------------------------------------------------------------
function createWindow() {
  win = new BrowserWindow({
    width: 1340,
    height: 860,
    minWidth: 980,
    minHeight: 640,
    backgroundColor: '#05070f',
    title: 'بريكول تخمارت — لوحة التحكم',
    icon: path.join(ROOT, 'public', 'assets', 'icons', 'icon-512.png'),
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.once('ready-to-show', () => win.show());
  win.loadURL(BASE + '/admin');

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(BASE)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  win.on('closed', () => { win = null; });
}

// ---------------------------------------------------------------------------
// القائمة
// ---------------------------------------------------------------------------
function buildMenu() {
  const template = [
    {
      label: 'التطبيق',
      submenu: [
        { label: 'لوحة التحكم', accelerator: 'CmdOrCtrl+1', click: () => win && win.loadURL(BASE + '/admin') },
        { label: 'التطبيق العام', accelerator: 'CmdOrCtrl+2', click: () => shell.openExternal(BASE + '/') },
        { type: 'separator' },
        { label: 'تحقق من التحديثات', click: () => checkUpdates(true) },
        { type: 'separator' },
        { label: 'خروج', role: 'quit' },
      ],
    },
    {
      label: 'تحرير',
      submenu: [
        { label: 'رجوع', role: 'undo' },
        { label: 'عاود', role: 'redo' },
        { type: 'separator' },
        { label: 'قص', role: 'cut' },
        { label: 'نسخ', role: 'copy' },
        { label: 'لصق', role: 'paste' },
        { label: 'اختار الكل', role: 'selectAll' },
      ],
    },
    {
      label: 'عرض',
      submenu: [
        { label: 'عاود حمّل', role: 'reload' },
        { label: 'شاشة كاملة', role: 'togglefullscreen' },
        { type: 'separator' },
        { label: 'تكبير', role: 'zoomIn' },
        { label: 'تصغير', role: 'zoomOut' },
        { label: 'الحجم العادي', role: 'resetZoom' },
        { type: 'separator' },
        { label: 'أدوات المطور', role: 'toggleDevTools' },
      ],
    },
    {
      label: 'مساعدة',
      submenu: [
        {
          label: `حول بريكول تخمارت (v${APP_VERSION})`,
          click: () => dialog.showMessageBox(win, {
            type: 'info',
            title: 'حول التطبيق',
            message: 'بريكول تخمارت',
            detail: `منصة الحرفيين والخدمات\nالنسخة: ${APP_VERSION}\n\nلوحة التحكم للحاسوب + تطبيق الهاتف\n${BASE}`,
          }),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------------------------------------------------------------------------
// التحديثات
// ---------------------------------------------------------------------------
function cmpVersion(a, b) {
  const pa = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x !== y) return x - y;
  }
  return 0;
}

async function checkUpdates(manual = false) {
  try {
    const res = await fetch('https://api.github.com/repos/hmachikh16-boop/brikol-takhmarat/releases/latest', {
      headers: { 'User-Agent': 'bricol-takhmart', Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) {
      if (manual) {
        await dialog.showMessageBox(win, {
          type: 'info',
          message: 'ما كاين حتى إصدار منشور دابا.',
          detail: 'من بعد ما يتنشر إصدار جديد فـ GitHub، غادي تقدر تحدّث من هنا.',
        });
      }
      return;
    }
    const data = await res.json();
    const latest = String(data.tag_name || '').replace(/^v/i, '');
    if (cmpVersion(latest, APP_VERSION) > 0) {
      const { response } = await dialog.showMessageBox(win, {
        type: 'info',
        title: 'تحديث متوفر',
        message: `كاينة نسخة جديدة: ${latest}`,
        detail: `عندك النسخة ${APP_VERSION}.\n\n${String(data.body || '').slice(0, 600)}`,
        buttons: ['تحميل التحديث', 'من بعد'],
        defaultId: 0,
        cancelId: 1,
      });
      if (response === 0) shell.openExternal(data.html_url);
    } else if (manual) {
      await dialog.showMessageBox(win, {
        type: 'info',
        message: 'عندك آخر نسخة 🎉',
        detail: `النسخة الحالية: ${APP_VERSION}`,
      });
    }
  } catch {
    if (manual) {
      await dialog.showMessageBox(win, {
        type: 'warning',
        message: 'ما قدرناش نتحققو من التحديثات',
        detail: 'تأكد من الإنترنت وعاود المحاولة.',
      });
    }
  }
}

// ---------------------------------------------------------------------------
// دورة الحياة
// ---------------------------------------------------------------------------
app.setName('Bricol Takhmart');
app.setAppUserModelId('ma.bricol.takhmart.desktop');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    const ok = await ensureServer();
    if (!ok) {
      dialog.showErrorBox('ما قدرش يشعل السيرفر', `تأكد باللي المنفذ ${PORT} حر وعاود حل التطبيق.`);
      app.quit();
      return;
    }
    buildMenu();
    createWindow();
    setTimeout(() => checkUpdates(false), 4000);
  });

  app.on('window-all-closed', () => app.quit());
  app.on('activate', () => { if (!win) createWindow(); });
}

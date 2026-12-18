'use strict';

/*
 * كيجهز واجهة «راسل الحرفي» المضمّنة داخل الـ APK:
 *  - كينسخ public/ إلى assets/web (بلا downloads)
 *  - كيبدل المسارات المطلقة بمسارات نسبية (file://)
 */

const fs = require('node:fs');
const path = require('node:path');

const ANDROID = __dirname;
const ROOT = path.join(ANDROID, '..');
const WEB = path.join(ANDROID, 'assets', 'web');

fs.rmSync(WEB, { recursive: true, force: true });
fs.mkdirSync(WEB, { recursive: true });
fs.cpSync(path.join(ROOT, 'public'), WEB, { recursive: true });
fs.rmSync(path.join(WEB, 'downloads'), { recursive: true, force: true });

for (const name of ['messenger.html', 'index.html']) {
  const p = path.join(WEB, name);
  if (!fs.existsSync(p)) continue;
  let html = fs.readFileSync(p, 'utf8');
  html = html.replace(/(href|src)="\/([^"]*)"/g, '$1="$2"');
  fs.writeFileSync(p, html, 'utf8');
}

console.log('messenger web ready');

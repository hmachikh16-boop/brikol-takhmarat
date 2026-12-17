'use strict';

/*
 * كيجهز الواجهة المضمّنة داخل الـ APK:
 *  - كينسخ public/ إلى android/assets/web (بلا downloads)
 *  - كيبدل المسارات المطلقة بمسارات نسبية (file://)
 *  - كيحيد رابط لوحة التحكم (ما كايناش فالتطبيق)
 *  - كيزيد embedded-data.js بالبيانات الحالية من قاعدة البيانات
 *
 * التشغيل: node android/prepare-assets.js
 */

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { SPECIALTIES, BADGES } = require('../shared/catalog');
const { WILAYAS, COMMUNES } = require('../shared/dz-cities');

const ANDROID = __dirname;
const ROOT = path.join(ANDROID, '..');
const WEB = path.join(ANDROID, 'assets', 'web');

// قاعدة اللوحة الحقيقية (المثبتة) أولاً، ومن بعد قاعدة التطوير
const DASHBOARD_DB = process.env.BRICOL_DASHBOARD_DB || (process.env.APPDATA
  ? path.join(process.env.APPDATA, 'Bricol Takhmart', 'data', 'bricol.db')
  : '');
const DB = process.env.BRICOL_DB
  || (DASHBOARD_DB && fs.existsSync(DASHBOARD_DB) ? DASHBOARD_DB : path.join(ROOT, 'data', 'bricol.db'));

// 1) نسخ الواجهة
fs.rmSync(WEB, { recursive: true, force: true });
fs.mkdirSync(WEB, { recursive: true });
fs.cpSync(path.join(ROOT, 'public'), WEB, { recursive: true });
fs.rmSync(path.join(WEB, 'downloads'), { recursive: true, force: true });

// 2) تعديل index.html
const htmlPath = path.join(WEB, 'index.html');
let html = fs.readFileSync(htmlPath, 'utf8');
html = html.replace(/(href|src)="\/([^"]*)"/g, '$1="$2"');
html = html.replace(/\s*<a class="admin-link"[^>]*>[\s\S]*?<\/a>/, '');
html = html.replace(
  '<script src="assets/js/app.js"></script>',
  '<script src="assets/js/embedded-data.js"></script>\n  <script src="assets/js/app.js"></script>'
);
fs.writeFileSync(htmlPath, html, 'utf8');

// 3) البيانات المضمّنة من قاعدة البيانات
let artisans = [];
let products = [];
if (fs.existsSync(DB)) {
  const db = new DatabaseSync(DB);
  artisans = db.prepare(`
    SELECT id, name, phone, specialty, city, neighborhood, experience, competence,
           reputation, reviews, status, verified, bio, created_at, updated_at
    FROM artisans
    WHERE status != 'hidden'
    ORDER BY reputation DESC, reviews DESC
  `).all();
  try {
    products = db.prepare('SELECT * FROM products WHERE active = 1 ORDER BY created_at DESC').all();
  } catch { /* الجدول ما موجودش فقاعدة قديمة */ }
  db.close();
}
const cities = COMMUNES;

const meta = {
  name: 'بريكول تخمارت',
  tagline: 'الحرفي اللي قريب منك',
  about: 'بريكول تخمارت هي منصة تجمع الحرفيين والمهنيين في بلاصة وحدة. حوس على الحرفي، شوف سمعتو وكفاءتو وخبرتو، وعيّط عليه مباشرة.',
  specialties: SPECIALTIES,
  badges: BADGES,
  wilayas: WILAYAS,
};

const payload = { meta, artisans, products, cities, generatedAt: new Date().toISOString() };
fs.writeFileSync(
  path.join(WEB, 'assets', 'js', 'embedded-data.js'),
  'window.BRICOL_EMBEDDED = ' + JSON.stringify(payload, null, 2) + ';\n',
  'utf8'
);

// 4) إعدادات السحابة (المفتاح العام فقط — آمن)
const cloudPath = path.join(ANDROID, 'cloud-config.json');
if (fs.existsSync(cloudPath)) {
  const cloud = JSON.parse(fs.readFileSync(cloudPath, 'utf8'));
  fs.appendFileSync(
    path.join(WEB, 'assets', 'js', 'embedded-data.js'),
    'window.BRICOL_CLOUD = ' + JSON.stringify(cloud) + ';\n',
    'utf8'
  );
}

console.log(`bundled web app ready: ${artisans.length} artisans, ${cities.length} cities`);

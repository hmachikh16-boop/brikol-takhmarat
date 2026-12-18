'use strict';

/*
 * حرفي — سيرفر محلي بدون أي مكتبات خارجية.
 * Node.js + node:sqlite + node:http فقط.
 */

const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');

// ---------------------------------------------------------------------------
// الإعدادات
// ---------------------------------------------------------------------------
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = process.env.BRICOL_DATA_DIR || path.join(ROOT, 'data');
const DB_PATH = process.env.BRICOL_DB || path.join(DATA_DIR, 'bricol.db');
const PORT = Number(process.env.PORT || 3456);
const HOST = process.env.HOST || '0.0.0.0';
const DEFAULT_PASSWORD = process.env.ADMIN_PASSWORD || '199500';
const COOKIE_NAME = 'bricol_session';
const SESSION_DAYS = 7;
// لوحة التحكم متاحة غير من هاد الحاسوب إلا إلا حطيت ADMIN_ALLOW_LAN=1
const ADMIN_ALLOW_LAN = process.env.ADMIN_ALLOW_LAN === '1';

fs.mkdirSync(DATA_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// قائمة التخصصات
// ---------------------------------------------------------------------------
const { SPECIALTIES, BADGES } = require('./shared/catalog');
const { WILAYAS, COMMUNES } = require('./shared/dz-cities');
const SPECIALTY_LABELS = new Set(SPECIALTIES.map((s) => s.label));
const STATUSES = new Set(['available', 'busy', 'hidden']);
const REQUEST_STATUSES = new Set(['new', 'in_progress', 'done', 'cancelled']);
const COMPLAINT_STATUSES = new Set(['new', 'reviewing', 'resolved']);
const APPLICATION_STATUSES = new Set(['new', 'approved', 'rejected']);

const APP_VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version || '1.0.0';
  } catch {
    return '1.0.0';
  }
})();

// ---------------------------------------------------------------------------
// قاعدة البيانات
// ---------------------------------------------------------------------------
const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS artisans (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    phone       TEXT NOT NULL,
    specialty   TEXT NOT NULL,
    city        TEXT NOT NULL DEFAULT '',
    neighborhood TEXT NOT NULL DEFAULT '',
    experience  INTEGER NOT NULL DEFAULT 0,
    competence  INTEGER NOT NULL DEFAULT 3,
    reputation  REAL NOT NULL DEFAULT 0,
    reviews     INTEGER NOT NULL DEFAULT 0,
    status      TEXT NOT NULL DEFAULT 'available',
    verified    INTEGER NOT NULL DEFAULT 0,
    can_sell    INTEGER NOT NULL DEFAULT 0,
    bio         TEXT NOT NULL DEFAULT '',
    avatar      TEXT NOT NULL DEFAULT '',
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS requests (
    id           TEXT PRIMARY KEY,
    client_name  TEXT NOT NULL,
    client_phone TEXT NOT NULL,
    specialty    TEXT NOT NULL DEFAULT '',
    city         TEXT NOT NULL DEFAULT '',
    message      TEXT NOT NULL DEFAULT '',
    artisan_id   TEXT NOT NULL DEFAULT '',
    status       TEXT NOT NULL DEFAULT 'new',
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ratings (
    id         TEXT PRIMARY KEY,
    artisan_id TEXT NOT NULL,
    device_id  TEXT NOT NULL,
    user_name  TEXT NOT NULL,
    rating     INTEGER NOT NULL,
    comment    TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (artisan_id, device_id)
  );

  CREATE TABLE IF NOT EXISTS complaints (
    id           TEXT PRIMARY KEY,
    artisan_id   TEXT,
    artisan_name TEXT NOT NULL DEFAULT '',
    client_name  TEXT NOT NULL,
    client_phone TEXT NOT NULL,
    message      TEXT NOT NULL,
    device_id    TEXT NOT NULL DEFAULT '',
    status       TEXT NOT NULL DEFAULT 'new',
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS works (
    id         TEXT PRIMARY KEY,
    artisan_id TEXT NOT NULL,
    url        TEXT NOT NULL,
    path       TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS applications (
    id           TEXT PRIMARY KEY,
    device_id    TEXT NOT NULL DEFAULT '',
    name         TEXT NOT NULL,
    phone        TEXT NOT NULL,
    specialty    TEXT NOT NULL DEFAULT '',
    city         TEXT NOT NULL DEFAULT '',
    neighborhood TEXT NOT NULL DEFAULT '',
    experience   INTEGER NOT NULL DEFAULT 0,
    bio          TEXT NOT NULL DEFAULT '',
    avatar       TEXT NOT NULL DEFAULT '',
    status       TEXT NOT NULL DEFAULT 'new',
    artisan_id   TEXT,
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS product_offers (
    id           TEXT PRIMARY KEY,
    artisan_id   TEXT NOT NULL DEFAULT '',
    artisan_name TEXT NOT NULL DEFAULT '',
    phone        TEXT NOT NULL DEFAULT '',
    name         TEXT NOT NULL,
    description  TEXT NOT NULL DEFAULT '',
    price        TEXT NOT NULL DEFAULT '',
    image_url    TEXT NOT NULL DEFAULT '',
    status       TEXT NOT NULL DEFAULT 'new',
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS products (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price       TEXT NOT NULL DEFAULT '',
    phone       TEXT NOT NULL DEFAULT '',
    category    TEXT NOT NULL DEFAULT '',
    url         TEXT NOT NULL DEFAULT '',
    path        TEXT NOT NULL DEFAULT '',
    images      TEXT NOT NULL DEFAULT '[]',
    active      INTEGER NOT NULL DEFAULT 1,
    sold        INTEGER NOT NULL DEFAULT 0,
    seller_id   TEXT NOT NULL DEFAULT '',
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
  );
`);

const nowIso = () => new Date().toISOString();

// ترحيل: عمود source باش نعرفو التقييمات اللي جاو من السحابة
try {
  db.exec("ALTER TABLE ratings ADD COLUMN source TEXT NOT NULL DEFAULT ''");
} catch { /* العمود موجود من قبل */ }

// ترحيل: حرفي مميز (اللي كيدفع كيبان فالواجهة)
try {
  db.exec('ALTER TABLE artisans ADD COLUMN featured INTEGER NOT NULL DEFAULT 0');
} catch { /* العمود موجود من قبل */ }

// ترحيل: امتيازات الحرفي
try {
  db.exec("ALTER TABLE artisans ADD COLUMN badges TEXT NOT NULL DEFAULT ''");
} catch { /* العمود موجود من قبل */ }

// ترحيل: صور إضافية ديال المنتج (حتى 3 فوق الصورة الرئيسية)
try {
  db.exec("ALTER TABLE products ADD COLUMN images TEXT NOT NULL DEFAULT '[]'");
} catch { /* العمود موجود من قبل */ }

// ترحيل: حالة المنتج (متوفر / مباع)
try {
  db.exec('ALTER TABLE products ADD COLUMN sold INTEGER NOT NULL DEFAULT 0');
} catch { /* العمود موجود من قبل */ }

// ترحيل: السماح للحرفي بالبيع فالمتجر
try {
  db.exec('ALTER TABLE artisans ADD COLUMN can_sell INTEGER NOT NULL DEFAULT 0');
} catch { /* العمود موجود من قبل */ }

// ترحيل: البائع (حرفي) المرتبط بالمنتج
try {
  db.exec("ALTER TABLE products ADD COLUMN seller_id TEXT NOT NULL DEFAULT ''");
} catch { /* العمود موجود من قبل */ }

// ترحيل: صورة العرض ديال المنتج
try {
  db.exec("ALTER TABLE product_offers ADD COLUMN image_url TEXT NOT NULL DEFAULT ''");
} catch { /* العمود موجود من قبل */ }

// ترحيل: صورة بروفيل الحرفي (كيختارها من التطبيق)
try {
  db.exec("ALTER TABLE artisans ADD COLUMN avatar TEXT NOT NULL DEFAULT ''");
} catch { /* العمود موجود من قبل */ }

try {
  db.exec("ALTER TABLE applications ADD COLUMN avatar TEXT NOT NULL DEFAULT ''");
} catch { /* العمود موجود من قبل */ }

try {
  db.exec("ALTER TABLE requests ADD COLUMN artisan_id TEXT NOT NULL DEFAULT ''");
} catch { /* العمود موجود من قبل */ }

// نسخ احتياطي ديال القاعدة (كيحتفظ بآخر 7 نسخ)
function backupDatabase() {
  try {
    const dir = path.join(DATA_DIR, 'backups');
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const out = path.join(dir, `bricol-${stamp}.db`);
    db.exec(`VACUUM INTO '${out.replace(/'/g, "''")}'`);
    const files = fs.readdirSync(dir).filter((f) => f.startsWith('bricol-') && f.endsWith('.db')).sort();
    while (files.length > 7) fs.rmSync(path.join(dir, files.shift()));
    console.log('[backup]', out);
  } catch (err) {
    console.error('[backup]', err.message);
  }
}
backupDatabase();
setInterval(backupDatabase, 24 * 60 * 60 * 1000).unref();

function getSetting(key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : null;
}
function setSetting(key, value) {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, String(value));
}

// كلمة السر: scrypt + salt
function hashPassword(password, salt) {
  const useSalt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), useSalt, 64).toString('hex');
  return { salt: useSalt, hash };
}
function verifyPassword(password, salt, expectedHex) {
  try {
    const actual = crypto.scryptSync(String(password), salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    return expected.length === actual.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

if (!getSetting('admin_salt')) {
  const { salt, hash } = hashPassword(DEFAULT_PASSWORD);
  setSetting('admin_salt', salt);
  setSetting('admin_hash', hash);
  setSetting('password_is_default', '1');
}

// بيانات تجريبية في أول تشغيل فقط (BRICOL_SEED=0 باش تبدا بلا بيانات تجريبية)
if (!getSetting('seeded') && process.env.BRICOL_SEED !== '0') {
  const seed = [
    ['محمد أوبالله', '06 61 23 45 67', 'البناء', 'تخمارت', 'حي المسيرة', 18, 5, 4.8, 42, 'available', 1, 'معلم بناء بالمقلب، خدام فالهدم والتجديد والصباغة الخشينة.'],
    ['الحسين إبراهيمي', '06 62 11 22 33', 'الكهرباء', 'الطوهرية', 'حي الداخلة', 12, 4, 4.6, 31, 'available', 1, 'كهربائي معتمد، إصلاحات ومحابس ومونتاج كامل للشقق.'],
    ['رشيد بوكراع', '06 66 44 55 66', 'السباكة', 'القرشة', 'المدينة القديمة', 9, 5, 4.7, 27, 'busy', 1, 'متخصص فالتسربات وتسخين الماء وصيانة الحمامات.'],
    ['عبد الله أيت الحاج', '06 77 88 99 00', 'الصباغة', 'تخمارت', 'حي النهضة', 7, 4, 4.3, 15, 'available', 0, 'صباغة داخلية وخارجية، دهان بالرش وشغل نظيف.'],
    ['يونس الالعقبةي', '06 61 33 22 11', 'النجارة', 'العقبة', 'حي السلام', 15, 5, 4.9, 58, 'available', 1, 'نجار خشب وخاصة المطابخ والأبواب والشبابيك.'],
    ['سعيد لمرابط', '06 55 66 77 88', 'البلاط والزليج', 'القرشة', 'حي المحاميد', 20, 5, 4.8, 36, 'available', 1, 'معلّم زليج تقليدي وعصري، شقق وفيلات.'],
    ['خالد الوزاني', '06 44 33 22 55', 'الجبص والديكور', 'قرية صفراء', 'حي يعقوب المنصور', 10, 4, 4.5, 22, 'busy', 1, 'جبص وديكورات وأسقف جبسية بكل الأنواع.'],
    ['إبراهيم السوسي', '06 12 34 56 78', 'الحدادة', 'الطوهرية', 'حي تالبرجت', 14, 4, 4.4, 19, 'available', 0, 'حدادة ومحابس وشبابيك حديد، خدام مع الألمنيوم.'],
    ['مصطفى بن عمر', '06 98 76 54 32', 'الألمنيوم والزجاج', 'البوازيد', 'حي بني مكادة', 11, 4, 4.2, 12, 'available', 0, 'شبابيك وأبواب ألمنيوم، زجاج عادي ومضاد للكسر.'],
    ['حسن بوغالب', '06 63 45 78 90', 'التكييف والتبريد', 'ولاد بليل', 'حي سيدي معروف', 8, 5, 4.6, 29, 'available', 1, 'مونتاج وصيانة المكيفات والفريجيدير.'],
    ['فاطمة الزهراء بناني', '06 71 90 12 34', 'التنظيف', 'قرية صفراء', 'حي أكدال', 6, 5, 4.7, 33, 'available', 1, 'تنظيف المنازل والمكاتب، جامع بعد البناء.'],
    ['عبد الرحيم الودغيري', '06 67 89 12 30', 'البستنة', 'العقبة', 'حي النرجس', 13, 4, 4.1, 9, 'available', 0, 'تنسيق حدائق وسقي وصيانة الأشجار.'],
    ['عمر أزرق', '06 60 15 25 35', 'السقف والطين', 'تخمارت', 'حي القصبة', 22, 5, 4.8, 25, 'available', 1, 'تسقيف بالطين والتحمام، صيانة السقوف القديمة.'],
    ['الحسن العمراني', '06 68 18 28 38', 'التصليح العام', 'تخمارت', 'حي السلام', 5, 3, 3.9, 6, 'hidden', 0, 'إصلاحات صغيرة في الدار: كهرباء، سباكة، أبواب.'],
  ];
  const insert = db.prepare(`
    INSERT INTO artisans (id, name, phone, specialty, city, neighborhood, experience, competence,
      reputation, reviews, status, verified, bio, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const base = Date.now();
  seed.forEach((row, i) => {
    const created = new Date(base - (seed.length - i) * 86400000 * 3).toISOString();
    insert.run(crypto.randomUUID(), ...row, created, created);
  });

  const reqSeed = [
    ['سعاد من تخمارت', '06 70 01 02 03', 'السباكة', 'تخمارت', 'سلام، عندي تسرب في الحمام بغيت حرفي دروك الله يخليك.', 'new'],
    ['يوسف من الطوهرية', '06 61 99 88 77', 'الكهرباء', 'الطوهرية', 'بغيت نركب محابس فالصالون والمطبخ. واش ممكن هاد الأسبوع؟', 'in_progress'],
    ['مريم من قرية صفراء', '06 55 44 33 22', 'التنظيف', 'قرية صفراء', 'دار فيها 3 بيوت، بغيت تنظيف عميق قبل العيد.', 'done'],
  ];
  const insertReq = db.prepare(`
    INSERT INTO requests (id, client_name, client_phone, specialty, city, message, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  reqSeed.forEach((row, i) => {
    const created = new Date(base - (reqSeed.length - i) * 86400000).toISOString();
    insertReq.run(crypto.randomUUID(), ...row, created, created);
  });

  setSetting('seeded', '1');
}

// ---------------------------------------------------------------------------
// أدوات مساعدة
// ---------------------------------------------------------------------------
function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendError(res, status, message, extra) {
  sendJson(res, status, { error: message, ...(extra || {}) });
}

async function readJson(req, maxBytes = 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new HttpError(413, 'الطلب كبير بزاف');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    throw new HttpError(400, 'البيانات المرسلة ماشي صحيحة (JSON)');
  }
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function getCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function sessionCookie(token, maxAgeSeconds) {
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}`;
}

function currentSession(req) {
  const token = getCookie(req, COOKIE_NAME);
  if (!token) return null;
  const hash = sha256(token);
  const row = db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(hash);
  if (!row) return null;
  if (row.expires_at <= nowIso()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash);
    return null;
  }
  return { hash, ...row };
}

function createSession(res) {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  db.prepare('INSERT INTO sessions (token_hash, created_at, expires_at) VALUES (?, ?, ?)').run(
    sha256(token), nowIso(), expires
  );
  res.setHeader('Set-Cookie', sessionCookie(token, SESSION_DAYS * 86400));
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(nowIso());
  return token;
}

function requireAuth(req, res) {
  const session = currentSession(req);
  if (!session) {
    sendError(res, 401, 'لازم تسجل الدخول باش تدخل للوحة التحكم');
    return null;
  }
  return session;
}

// حماية بسيطة من المحاولات المتكررة
const rateBuckets = new Map();
function rateLimit(key, limit, windowMs) {
  const now = Date.now();
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets) if (v.resetAt < now) rateBuckets.delete(k);
  }
  const rec = rateBuckets.get(key);
  if (!rec || rec.resetAt < now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (rec.count >= limit) return false;
  rec.count += 1;
  return true;
}

function clientIp(req) {
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

function isLocalRequest(req) {
  const addr = (req.socket && req.socket.remoteAddress) || '';
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

// ---------------------------------------------------------------------------
// التحقق من المدخلات
// ---------------------------------------------------------------------------
function str(value, max) {
  return String(value ?? '').replace(/\u0000/g, '').trim().slice(0, max);
}

function sanitizeArtisan(input) {
  const errors = [];
  const out = {};

  out.name = str(input.name, 80);
  if (out.name.length < 2) errors.push('الاسم لازم يكون 2 حروف على الأقل');

  out.phone = str(input.phone, 24);
  if (!/^\+?[0-9][0-9\s\-()]{5,19}$/.test(out.phone)) errors.push('رقم الهاتف ماشي صحيح');

  out.specialty = str(input.specialty, 60);
  if (!SPECIALTY_LABELS.has(out.specialty)) errors.push('اختار حرفة من اللائحة');

  out.city = str(input.city, 60);
  out.neighborhood = str(input.neighborhood, 60);

  out.experience = Math.round(Number(input.experience));
  if (!Number.isFinite(out.experience) || out.experience < 0 || out.experience > 70) {
    out.experience = 0;
  }

  out.competence = Math.round(Number(input.competence));
  if (!Number.isFinite(out.competence) || out.competence < 1 || out.competence > 5) {
    errors.push('الكفاءة لازم تكون من 1 حتى 5');
  }

  out.reputation = Math.round(Number(input.reputation) * 10) / 10;
  if (!Number.isFinite(out.reputation) || out.reputation < 0 || out.reputation > 5) {
    errors.push('السمعة لازم تكون من 0 حتى 5');
  }

  out.reviews = Math.round(Number(input.reviews));
  if (!Number.isFinite(out.reviews) || out.reviews < 0 || out.reviews > 1000000) out.reviews = 0;

  out.status = str(input.status, 20) || 'available';
  if (!STATUSES.has(out.status)) errors.push('الحالة ماشي صحيحة');

  out.verified = input.verified ? 1 : 0;
  out.featured = input.featured ? 1 : 0;
  out.can_sell = input.can_sell ? 1 : 0;
  out.badges = str(input.badges, 300);
  out.bio = str(input.bio, 500);
  out.avatar = str(input.avatar, 200);

  return { value: out, errors };
}

function sanitizeRequest(input) {
  const errors = [];
  const out = {};
  out.client_name = str(input.client_name, 80);
  if (out.client_name.length < 2) errors.push('كتب سميتك');
  out.client_phone = str(input.client_phone, 24);
  if (!/^\+?[0-9][0-9\s\-()]{5,19}$/.test(out.client_phone)) errors.push('رقم الهاتف ماشي صحيح');
  out.specialty = str(input.specialty, 60);
  out.city = str(input.city, 60);
  out.artisan_id = str(input.artisan_id, 64);
  out.message = str(input.message, 1000);
  if (out.message.length < 5) errors.push('وصف الخدمة اللي بغيتي');
  return { value: out, errors };
}

// ---------------------------------------------------------------------------
// مسارات API
// ---------------------------------------------------------------------------
const artisanCols = `id, name, phone, specialty, city, neighborhood, experience, competence,
  reputation, reviews, status, verified, featured, badges, can_sell, bio, avatar, created_at, updated_at`;

const stmt = {
  publicArtisans: db.prepare(`SELECT ${artisanCols} FROM artisans WHERE status != 'hidden' ORDER BY reputation DESC, reviews DESC`),
  allArtisans: db.prepare(`SELECT ${artisanCols} FROM artisans ORDER BY created_at DESC`),
  artisanById: db.prepare(`SELECT ${artisanCols} FROM artisans WHERE id = ?`),
  insertArtisan: db.prepare(`
    INSERT INTO artisans (id, name, phone, specialty, city, neighborhood, experience, competence,
      reputation, reviews, status, verified, featured, badges, can_sell, bio, avatar, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `),
  updateArtisan: db.prepare(`
    UPDATE artisans SET name = ?, phone = ?, specialty = ?, city = ?, neighborhood = ?,
      experience = ?, competence = ?, reputation = ?, reviews = ?, status = ?, verified = ?,
      featured = ?, badges = ?, can_sell = ?, bio = ?, avatar = ?, updated_at = ? WHERE id = ?
  `),
  deleteArtisan: db.prepare('DELETE FROM artisans WHERE id = ?'),
  patchArtisan: db.prepare('UPDATE artisans SET status = ?, updated_at = ? WHERE id = ?'),
  requests: db.prepare('SELECT * FROM requests ORDER BY created_at DESC'),
  insertRequest: db.prepare(`
    INSERT INTO requests (id, client_name, client_phone, specialty, city, message, artisan_id, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'new', ?, ?)
  `),
  patchRequest: db.prepare('UPDATE requests SET status = ?, updated_at = ? WHERE id = ?'),
  deleteRequest: db.prepare('DELETE FROM requests WHERE id = ?'),
  allProducts: db.prepare('SELECT * FROM products ORDER BY created_at DESC'),
  publicProducts: db.prepare('SELECT * FROM products WHERE active = 1 ORDER BY created_at DESC'),
  productById: db.prepare('SELECT * FROM products WHERE id = ?'),
};

const routes = [];

function route(method, pattern, handler, opts = {}) {
  routes.push({ method, pattern, handler, auth: !!opts.auth });
}

// ---- عام ----
route('GET', /^\/api\/meta$/, async (req, res) => {
  sendJson(res, 200, {
    name: 'حرفي',
    tagline: 'الحرفي اللي قريب منك',
    about: 'حرفي هي منصة تجمع الحرفيين والمهنيين في بلاصة وحدة: البناء، الكهرباء، السباكة، الصباغة، النجارة، البلاط، التكييف... كلشي اللي تحتاجو الدار والحي. حوس على الحرفي، شوف سمعتو وكفاءتو، وعيّط عليه مباشرة.',
    specialties: SPECIALTIES,
    cities: COMMUNES,
    wilayas: WILAYAS,
    badges: BADGES,
    urls: [
      `http://localhost:${PORT}/`,
      ...lanAddresses().map((ip) => `http://${ip}:${PORT}/`),
    ],
    defaultPassword: getSetting('password_is_default') === '1',
  });
});

route('GET', /^\/api\/version$/, async (req, res) => {
  let apk = {};
  try {
    apk = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'downloads', 'version.json'), 'utf8'));
  } catch { /* ما كاين حتى ملف ديال النسخة */ }
  sendJson(res, 200, {
    app: 'حرفي',
    version: APP_VERSION,
    apkVersion: apk.apkVersion || APP_VERSION,
    apkUrl: apk.apkUrl || '/downloads/bricol-takhmart.apk',
    notes: apk.notes || '',
  });
});

route('GET', /^\/api\/artisans$/, async (req, res, url) => {
  const q = str(url.searchParams.get('q'), 80).toLowerCase();
  const specialty = str(url.searchParams.get('specialty'), 60);
  const city = str(url.searchParams.get('city'), 60);
  const sort = url.searchParams.get('sort') || 'reputation';

  let rows = stmt.publicArtisans.all();
  if (q) {
    rows = rows.filter((r) =>
      [r.name, r.specialty, r.city, r.neighborhood].join(' ').toLowerCase().includes(q)
    );
  }
  if (specialty) rows = rows.filter((r) => r.specialty === specialty);
  if (city) rows = rows.filter((r) => r.city === city);

  if (sort === 'experience') rows.sort((a, b) => b.experience - a.experience);
  else if (sort === 'competence') rows.sort((a, b) => b.competence - a.competence || b.reputation - a.reputation);
  else if (sort === 'newest') rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
  else rows.sort((a, b) => b.reputation - a.reputation || b.reviews - a.reviews);

  sendJson(res, 200, {
    artisans: rows,
    products: stmt.publicProducts.all(),
    cities: COMMUNES,
    reviews: db.prepare(`
      SELECT artisan_id, user_name, rating, comment, created_at
      FROM ratings
      ORDER BY created_at DESC
      LIMIT 200
    `).all(),
  });
});

route('GET', /^\/api\/artisans\/([0-9a-fA-F-]{8,64})$/, async (req, res, url, params) => {
  const row = stmt.artisanById.get(params[0]);
  if (!row || row.status === 'hidden') return sendError(res, 404, 'الحرفي ما لقيناهش');
  sendJson(res, 200, { artisan: row });
});

route('POST', /^\/api\/requests$/, async (req, res) => {
  if (!rateLimit('req:' + clientIp(req), 8, 10 * 60 * 1000)) {
    return sendError(res, 429, 'بزاف من الطلبات. عاود من بعد شوية.');
  }
  const body = await readJson(req);
  const { value, errors } = sanitizeRequest(body);
  if (errors.length) return sendError(res, 422, errors[0], { errors });
  const id = crypto.randomUUID();
  const now = nowIso();
  stmt.insertRequest.run(id, value.client_name, value.client_phone, value.specialty, value.city, value.message, value.artisan_id, now, now);
  sendJson(res, 201, { ok: true, id });
});

// ---- تقييمات الحرفيين (بلا إيميل: اسم مختار + معرّف الهاتف) ----
route('POST', /^\/api\/ratings$/, async (req, res) => {
  if (!rateLimit('rating:' + clientIp(req), 20, 10 * 60 * 1000)) {
    return sendError(res, 429, 'بزاف من التقييمات. عاود من بعد شوية.');
  }
  const body = await readJson(req);
  const artisanId = str(body.artisan_id, 64);
  const artisan = stmt.artisanById.get(artisanId);
  if (!artisan || artisan.status === 'hidden') return sendError(res, 404, 'الحرفي ما لقيناهش');

  const rating = Math.round(Number(body.rating));
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    return sendError(res, 422, 'التقييم لازم يكون من 1 حتى 5 نجوم');
  }
  const deviceId = str(body.device_id, 64) || 'unknown';
  const userName = str(body.user_name, 60) || 'مستخدم';
  const comment = str(body.comment, 400);
  const now = nowIso();

  db.prepare(`
    INSERT INTO ratings (id, artisan_id, device_id, user_name, rating, comment, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(artisan_id, device_id) DO UPDATE SET
      rating = excluded.rating, comment = excluded.comment,
      user_name = excluded.user_name, updated_at = excluded.updated_at
  `).run(crypto.randomUUID(), artisanId, deviceId, userName, rating, comment, now, now);

  const stats = db.prepare('SELECT AVG(rating) AS avg, COUNT(*) AS n FROM ratings WHERE artisan_id = ?').get(artisanId);
  db.prepare('UPDATE artisans SET reputation = ?, reviews = ?, updated_at = ? WHERE id = ?')
    .run(Math.round(stats.avg * 10) / 10, stats.n, now, artisanId);
  scheduleAutoPublish();

  sendJson(res, 201, { ok: true, artisan: stmt.artisanById.get(artisanId) });
});

// ---- شكاوي على الحرفيين (كتوصل للوحة) ----
route('POST', /^\/api\/complaints$/, async (req, res) => {
  if (!rateLimit('complaint:' + clientIp(req), 6, 10 * 60 * 1000)) {
    return sendError(res, 429, 'بزاف من الشكاوي. عاود من بعد شوية.');
  }
  const body = await readJson(req);
  const clientName = str(body.client_name, 80);
  const clientPhone = str(body.client_phone, 24);
  const message = str(body.message, 1000);
  const errors = [];
  if (clientName.length < 2) errors.push('كتب سميتك');
  if (!/^\+?[0-9][0-9\s\-()]{5,19}$/.test(clientPhone)) errors.push('رقم التيليفون ماشي صحيح');
  if (message.length < 10) errors.push('وصف الشكوى تاعك (10 حروف على الأقل)');
  if (errors.length) return sendError(res, 422, errors[0], { errors });

  const artisanId = str(body.artisan_id, 64);
  const artisan = artisanId ? stmt.artisanById.get(artisanId) : null;
  const id = crypto.randomUUID();
  const now = nowIso();
  db.prepare(`
    INSERT INTO complaints (id, artisan_id, artisan_name, client_name, client_phone, message, device_id, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'new', ?, ?)
  `).run(
    id,
    artisan ? artisan.id : null,
    artisan ? artisan.name : str(body.artisan_name, 80),
    clientName, clientPhone, message, str(body.device_id, 64), now, now
  );
  sendJson(res, 201, { ok: true, id });
});

// ---- الدخول ----
route('POST', /^\/api\/login$/, async (req, res) => {
  const ip = clientIp(req);
  if (!rateLimit('login:' + ip, 10, 10 * 60 * 1000) || !rateLimit('login:global', 30, 10 * 60 * 1000)) {
    return sendError(res, 429, 'محاولات كثيرة. تسنى 10 دقايق وعاود.');
  }
  const body = await readJson(req);
  const password = String(body.password ?? '');
  const salt = getSetting('admin_salt');
  const hash = getSetting('admin_hash');
  if (!password || !verifyPassword(password, salt, hash)) {
    return sendError(res, 401, 'كلمة السر ماشي صحيحة');
  }
  createSession(res);
  sendJson(res, 200, { ok: true });
});

route('POST', /^\/api\/logout$/, async (req, res) => {
  const session = currentSession(req);
  if (session) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(session.hash);
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`);
  sendJson(res, 200, { ok: true });
});

route('GET', /^\/api\/me$/, async (req, res) => {
  const session = currentSession(req);
  sendJson(res, 200, { authenticated: !!session });
});

// ---- لوحة التحكم ----
route('GET', /^\/api\/admin\/stats$/, async (req, res) => {
  const artisans = stmt.allArtisans.all();
  const requests = stmt.requests.all();
  const complaints = db.prepare('SELECT status FROM complaints').all();
  const visible = artisans.filter((a) => a.status !== 'hidden');
  const bySpecialty = {};
  artisans.forEach((a) => { bySpecialty[a.specialty] = (bySpecialty[a.specialty] || 0) + 1; });
  const avg = (arr) => (arr.length ? Math.round((arr.reduce((s, x) => s + x, 0) / arr.length) * 10) / 10 : 0);
  sendJson(res, 200, {
    artisans: {
      total: artisans.length,
      available: artisans.filter((a) => a.status === 'available').length,
      busy: artisans.filter((a) => a.status === 'busy').length,
      hidden: artisans.filter((a) => a.status === 'hidden').length,
      verified: artisans.filter((a) => a.verified).length,
      featured: artisans.filter((a) => a.featured).length,
      cities: new Set(visible.map((a) => a.city).filter(Boolean)).size,
      avgReputation: avg(visible.map((a) => a.reputation)),
      avgCompetence: avg(visible.map((a) => a.competence)),
    },
    requests: {
      total: requests.length,
      new: requests.filter((r) => r.status === 'new').length,
      inProgress: requests.filter((r) => r.status === 'in_progress').length,
      done: requests.filter((r) => r.status === 'done').length,
    },
    complaints: {
      total: complaints.length,
      new: complaints.filter((c) => c.status === 'new').length,
      reviewing: complaints.filter((c) => c.status === 'reviewing').length,
      resolved: complaints.filter((c) => c.status === 'resolved').length,
    },
    applications: (() => {
      const rows = db.prepare('SELECT status FROM applications').all();
      return {
        total: rows.length,
        new: rows.filter((r) => r.status === 'new').length,
        approved: rows.filter((r) => r.status === 'approved').length,
        rejected: rows.filter((r) => r.status === 'rejected').length,
      };
    })(),
    bySpecialty: Object.entries(bySpecialty)
      .map(([specialty, count]) => ({ specialty, count }))
      .sort((a, b) => b.count - a.count),
    recentArtisans: stmt.allArtisans.all().slice(0, 5),
    sync: { at: getSetting('last_sync_at'), ok: getSetting('last_sync_ok') },
    cloud: {
      configured: !!cloudConfig(),
      lastPull: cloudState.lastPull,
      lastPush: cloudState.lastPush,
      lastError: cloudState.lastError,
    },
  });
}, { auth: true });

route('GET', /^\/api\/admin\/artisans$/, async (req, res) => {
  sendJson(res, 200, {
    artisans: stmt.allArtisans.all(),
    specialties: SPECIALTIES,
  });
}, { auth: true });

route('POST', /^\/api\/admin\/artisans$/, async (req, res) => {
  const body = await readJson(req);
  const { value, errors } = sanitizeArtisan(body);
  if (errors.length) return sendError(res, 422, errors[0], { errors });
  const id = crypto.randomUUID();
  const now = nowIso();
  if (db.prepare('SELECT id FROM artisans WHERE phone = ? LIMIT 1').get(value.phone)) {
    return sendError(res, 409, 'هاد رقم الهاتف مستعمل من حساب آخر');
  }
  stmt.insertArtisan.run(
    id, value.name, value.phone, value.specialty, value.city, value.neighborhood,
    value.experience, value.competence, value.reputation, value.reviews,
    value.status, value.verified, value.featured, value.badges, value.can_sell, value.bio, value.avatar, now, now
  );
  scheduleAutoPublish();
  sendJson(res, 201, { artisan: stmt.artisanById.get(id) });
}, { auth: true });

route('PUT', /^\/api\/admin\/artisans\/([0-9a-fA-F-]{8,64})$/, async (req, res, url, params) => {
  const existing = stmt.artisanById.get(params[0]);
  if (!existing) return sendError(res, 404, 'الحرفي ما موجودش');
  const body = await readJson(req);
  const { value, errors } = sanitizeArtisan(body);
  if (errors.length) return sendError(res, 422, errors[0], { errors });
  if (db.prepare('SELECT id FROM artisans WHERE phone = ? AND id <> ? LIMIT 1').get(value.phone, existing.id)) {
    return sendError(res, 409, 'هاد رقم الهاتف مستعمل من حساب آخر');
  }
  stmt.updateArtisan.run(
    value.name, value.phone, value.specialty, value.city, value.neighborhood,
    value.experience, value.competence, value.reputation, value.reviews,
    value.status, value.verified, value.featured, value.badges, value.can_sell, value.bio,
    'avatar' in body ? value.avatar : (existing.avatar || ''), nowIso(), existing.id
  );
  scheduleAutoPublish();
  sendJson(res, 200, { artisan: stmt.artisanById.get(existing.id) });
}, { auth: true });

route('PATCH', /^\/api\/admin\/artisans\/([0-9a-fA-F-]{8,64})$/, async (req, res, url, params) => {
  const existing = stmt.artisanById.get(params[0]);
  if (!existing) return sendError(res, 404, 'الحرفي ما موجودش');
  const body = await readJson(req);
  let status = existing.status;
  if ('status' in body) {
    status = String(body.status);
    if (!STATUSES.has(status)) return sendError(res, 422, 'الحالة ماشي صحيحة');
  }
  stmt.patchArtisan.run(status, nowIso(), existing.id);
  if ('verified' in body) {
    db.prepare('UPDATE artisans SET verified = ? WHERE id = ?').run(body.verified ? 1 : 0, existing.id);
  }
  if ('featured' in body) {
    db.prepare('UPDATE artisans SET featured = ? WHERE id = ?').run(body.featured ? 1 : 0, existing.id);
  }
  if ('badges' in body) {
    db.prepare('UPDATE artisans SET badges = ? WHERE id = ?').run(str(body.badges, 300), existing.id);
  }
  if ('can_sell' in body) {
    db.prepare('UPDATE artisans SET can_sell = ? WHERE id = ?').run(body.can_sell ? 1 : 0, existing.id);
  }
  if ('avatar' in body) {
    db.prepare('UPDATE artisans SET avatar = ? WHERE id = ?').run(str(body.avatar, 200), existing.id);
  }
  scheduleAutoPublish();
  sendJson(res, 200, { artisan: stmt.artisanById.get(existing.id) });
}, { auth: true });

route('DELETE', /^\/api\/admin\/artisans\/([0-9a-fA-F-]{8,64})$/, async (req, res, url, params) => {
  const existing = stmt.artisanById.get(params[0]);
  if (!existing) return sendError(res, 404, 'الحرفي ما موجودش');
  stmt.deleteArtisan.run(existing.id);
  cloudDelete('artisans', existing.id);

  // الحذف نهائي: الطلبات المرتبطة كتتمسح من القاعدة المحلية والسحابة
  // باش الاسم ما يبقاش معلّق فلوحة التحكم، ويقدر الحرفي يبعث طلب جديد من الصفر
  const linked = db.prepare('SELECT id FROM applications WHERE artisan_id = ?').all(existing.id);
  for (const app of linked) {
    db.prepare('DELETE FROM applications WHERE id = ?').run(app.id);
    cloudDelete('applications', app.id);
  }

  scheduleAutoPublish();
  sendJson(res, 200, { ok: true });
}, { auth: true });

route('GET', /^\/api\/admin\/requests$/, async (req, res) => {
  sendJson(res, 200, { requests: stmt.requests.all() });
}, { auth: true });

route('PATCH', /^\/api\/admin\/requests\/([0-9a-fA-F-]{8,64})$/, async (req, res, url, params) => {
  const existing = db.prepare('SELECT * FROM requests WHERE id = ?').get(params[0]);
  if (!existing) return sendError(res, 404, 'الطلب ما موجودش');
  const body = await readJson(req);
  const status = String(body.status || '');
  if (!REQUEST_STATUSES.has(status)) return sendError(res, 422, 'حالة الطلب ماشي صحيحة');
  stmt.patchRequest.run(status, nowIso(), existing.id);
  sendJson(res, 200, { request: db.prepare('SELECT * FROM requests WHERE id = ?').get(existing.id) });
}, { auth: true });

route('DELETE', /^\/api\/admin\/requests\/([0-9a-fA-F-]{8,64})$/, async (req, res, url, params) => {
  stmt.deleteRequest.run(params[0]);
  cloudDelete('requests', params[0]);
  sendJson(res, 200, { ok: true });
}, { auth: true });

// ---- طلبات تسجيل الحرفيين ----
async function pushApplicationToCloud(app) {
  if (!cloudConfig()) return;
  try {
    await cloudFetch(`applications?id=eq.${encodeURIComponent(app.id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        name: app.name,
        phone: app.phone,
        specialty: app.specialty,
        city: app.city,
        neighborhood: app.neighborhood,
        experience: app.experience,
        bio: app.bio,
        avatar: app.avatar || '',
        status: app.status,
        artisan_id: app.artisan_id,
        updated_at: app.updated_at,
      }),
    });
  } catch (err) {
    console.error('[application push]', err.message);
  }
}

route('GET', /^\/api\/admin\/applications$/, async (req, res) => {
  const applications = db.prepare('SELECT * FROM applications ORDER BY created_at DESC').all();
  sendJson(res, 200, { applications });
}, { auth: true });

route('PATCH', /^\/api\/admin\/applications\/([0-9a-fA-F-]{8,64})$/, async (req, res, url, params) => {
  const existing = db.prepare('SELECT * FROM applications WHERE id = ?').get(params[0]);
  if (!existing) return sendError(res, 404, 'الطلب ما موجودش');
  const body = await readJson(req);
  const next = { ...existing };

  if ('name' in body) next.name = str(body.name, 80) || existing.name;
  if ('phone' in body) next.phone = str(body.phone, 24) || existing.phone;
  if ('specialty' in body) next.specialty = str(body.specialty, 60);
  if ('city' in body) next.city = str(body.city, 60);
  if ('neighborhood' in body) next.neighborhood = str(body.neighborhood, 60);
  if ('experience' in body) next.experience = Math.max(0, Math.round(Number(body.experience) || 0));
  if ('bio' in body) next.bio = str(body.bio, 500);
  if ('avatar' in body) next.avatar = str(body.avatar, 200);
  if ('status' in body) {
    const status = String(body.status);
    if (!APPLICATION_STATUSES.has(status)) return sendError(res, 422, 'حالة الطلب ماشي صحيحة');
    next.status = status;
  }
  next.updated_at = nowIso();

  db.prepare(`
    UPDATE applications SET name = ?, phone = ?, specialty = ?, city = ?, neighborhood = ?,
      experience = ?, bio = ?, avatar = ?, status = ?, updated_at = ? WHERE id = ?
  `).run(next.name, next.phone, next.specialty, next.city, next.neighborhood, next.experience, next.bio, next.avatar || '', next.status, next.updated_at, next.id);

  // إلا ترفض طلب كان مقبول: الحرفي كيتحيد من اللائحة، والطلب كيبقى حتى يتحذف يدوياً
  if (next.status === 'rejected' && existing.status === 'approved' && existing.artisan_id) {
    const linked = stmt.artisanById.get(existing.artisan_id);
    if (linked) {
      stmt.deleteArtisan.run(linked.id);
      cloudDelete('artisans', linked.id);
      scheduleAutoPublish();
    }
  }

  const saved = db.prepare('SELECT * FROM applications WHERE id = ?').get(next.id);
  pushApplicationToCloud(saved);
  sendJson(res, 200, { application: saved });
}, { auth: true });

route('POST', /^\/api\/admin\/applications\/([0-9a-fA-F-]{8,64})\/approve$/, async (req, res, url, params) => {  const app = db.prepare('SELECT * FROM applications WHERE id = ?').get(params[0]);
  if (!app) return sendError(res, 404, 'الطلب ما موجودش');
  if (app.status === 'approved' && app.artisan_id) {
    return sendJson(res, 200, { application: app, artisan: stmt.artisanById.get(app.artisan_id) });
  }
  const now = nowIso();
  // الحرفي كيتعرف عليه غير من طلبو هو شخصياً: ما كاين حتى دمج بالاسم ولا بالرقم
  const existingArtisan = app.artisan_id ? stmt.artisanById.get(app.artisan_id) : null;
  const artisanId = existingArtisan ? existingArtisan.id : crypto.randomUUID();
  // ما كاينش جوج حسابات بنفس رقم الهاتف
  const phoneOwner = app.phone
    ? db.prepare('SELECT id, name FROM artisans WHERE phone = ? AND id <> ? LIMIT 1').get(app.phone, artisanId)
    : null;
  if (phoneOwner) {
    return sendError(res, 409, `رقم الهاتف ${app.phone} مستعمل من حساب آخر (${phoneOwner.name})`);
  }
  if (existingArtisan) {
    db.prepare(`UPDATE artisans SET name = ?, specialty = ?, city = coalesce(nullif(?,''), city),
      neighborhood = coalesce(nullif(?,''), neighborhood), experience = max(experience, ?),
      avatar = coalesce(nullif(?,''), avatar), updated_at = ? WHERE id = ?`)
      .run(app.name, app.specialty || 'التصليح العام', app.city, app.neighborhood, app.experience, app.avatar || '', now, artisanId);
  } else {
    stmt.insertArtisan.run(
      artisanId, app.name, app.phone, app.specialty || 'التصليح العام', app.city, app.neighborhood,
      app.experience, 3, 0, 0, 'available', 0, 0, '', 0, app.bio, app.avatar || '', now, now
    );
  }
  db.prepare('UPDATE applications SET status = ?, artisan_id = ?, updated_at = ? WHERE id = ?')
    .run('approved', artisanId, now, app.id);
  const saved = db.prepare('SELECT * FROM applications WHERE id = ?').get(app.id);
  pushApplicationToCloud(saved);
  scheduleAutoPublish();
  sendJson(res, 200, { application: saved, artisan: stmt.artisanById.get(artisanId) });
}, { auth: true });

route('DELETE', /^\/api\/admin\/applications\/([0-9a-fA-F-]{8,64})$/, async (req, res, url, params) => {
  const existing = db.prepare('SELECT * FROM applications WHERE id = ?').get(params[0]);
  if (!existing) return sendError(res, 404, 'الطلب ما موجودش');
  db.prepare('DELETE FROM applications WHERE id = ?').run(existing.id);
  cloudDelete('applications', existing.id);
  sendJson(res, 200, { ok: true });
}, { auth: true });

// ---- التبليغات على المنشورات (من السحابة) ----
route('GET', /^\/api\/admin\/post-reports$/, async (req, res) => {
  try {
    const rows = await cloudFetch('post_reports?select=*,posts(id,body,image_url,artisan_id,created_at)&order=created_at.desc&limit=100');
    const names = new Map(stmt.allArtisans.all().map((a) => [a.id, a.name]));
    const reports = (rows || []).map((r) => ({
      id: r.id,
      post_id: r.post_id,
      reason: r.reason,
      created_at: r.created_at,
      post: r.posts || null,
      artisan_name: r.posts ? (names.get(r.posts.artisan_id) || '') : '',
    }));
    sendJson(res, 200, { reports });
  } catch (err) {
    sendJson(res, 200, { reports: [], error: err.message });
  }
}, { auth: true });

route('DELETE', /^\/api\/admin\/post-reports\/([0-9a-fA-F-]{8,64})$/, async (req, res, url, params) => {
  try {
    await cloudFetch(`post_reports?id=eq.${params[0]}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
  } catch { /* ignore */ }
  sendJson(res, 200, { ok: true });
}, { auth: true });

route('DELETE', /^\/api\/admin\/posts\/([0-9a-fA-F-]{8,64})$/, async (req, res, url, params) => {
  try {
    await cloudFetch(`posts?id=eq.${params[0]}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
  } catch (err) {
    return sendError(res, 502, 'ما قدرناش نحذفو المنشور', { details: err.message });
  }
  sendJson(res, 200, { ok: true });
}, { auth: true });

route('GET', /^\/api\/admin\/posts$/, async (req, res) => {
  try {
    const rows = await cloudFetch('posts?select=id,artisan_id,body,image_url,images,price,service_link,created_at,likes:post_likes(count),comments:post_comments(count),views:post_views(count)&order=created_at.desc&limit=100');
    const names = new Map(stmt.allArtisans.all().map((a) => [a.id, a.name]));
    try {
      const cloudArtisans = await cloudFetch('artisans?select=id,name');
      for (const a of cloudArtisans || []) if (a.id && a.name) names.set(a.id, a.name);
    } catch { /* ignore */ }
    const countOf = (v) => (Array.isArray(v) && v[0] ? Number(v[0].count) || 0 : 0);
    const posts = (rows || []).map((p) => ({
      ...p,
      likes: countOf(p.likes),
      comments: countOf(p.comments),
      views: countOf(p.views),
      artisan_name: names.get(p.artisan_id) || '',
    }));
    sendJson(res, 200, { posts });
  } catch (err) {
    sendJson(res, 200, { posts: [], error: err.message });
  }
}, { auth: true });

route('GET', /^\/api\/admin\/posts\/([0-9a-fA-F-]{8,64})\/comments$/, async (req, res, url, params) => {
  try {
    const rows = await cloudFetch(`post_comments?post_id=eq.${params[0]}&select=*&order=created_at.asc&limit=200`);
    sendJson(res, 200, { comments: rows || [] });
  } catch (err) {
    sendJson(res, 200, { comments: [], error: err.message });
  }
}, { auth: true });

// ---- الشكاوي ----
route('GET', /^\/api\/admin\/complaints$/, async (req, res) => {
  const complaints = db.prepare('SELECT * FROM complaints ORDER BY created_at DESC').all();
  sendJson(res, 200, { complaints });
}, { auth: true });

// ---- تقييمات المستخدمين ----
route('GET', /^\/api\/admin\/artisans\/([0-9a-fA-F-]{8,64})\/ratings$/, async (req, res, url, params) => {
  const ratings = db.prepare('SELECT * FROM ratings WHERE artisan_id = ? ORDER BY created_at DESC').all(params[0]);
  sendJson(res, 200, { ratings });
}, { auth: true });

route('DELETE', /^\/api\/admin\/ratings\/([0-9a-fA-F-]{8,64})$/, async (req, res, url, params) => {
  const row = db.prepare('SELECT * FROM ratings WHERE id = ?').get(params[0]);
  if (!row) return sendError(res, 404, 'التقييم ما موجودش');
  db.prepare('DELETE FROM ratings WHERE id = ?').run(row.id);
  cloudDelete('ratings', row.id);
  const stats = db.prepare('SELECT AVG(rating) AS avg, COUNT(*) AS n FROM ratings WHERE artisan_id = ?').get(row.artisan_id);
  if (stats.n > 0) {
    db.prepare('UPDATE artisans SET reputation = ?, reviews = ?, updated_at = ? WHERE id = ?')
      .run(Math.round(stats.avg * 10) / 10, stats.n, nowIso(), row.artisan_id);
  } else {
    db.prepare('UPDATE artisans SET reputation = 0, reviews = 0, updated_at = ? WHERE id = ?').run(nowIso(), row.artisan_id);
  }
  scheduleAutoPublish();
  sendJson(res, 200, { ok: true });
}, { auth: true });

// ---- صور الأعمال ----
const WORKS_BUCKET = 'works';

async function cloudUploadWork(artisanId, filename, base64, mime) {
  const cfg = cloudConfig();
  if (!cfg) throw new Error('السحابة ما مضبوطاش');
  const safe = String(filename || 'work.jpg').replace(/[^a-zA-Z0-9._-]/g, '_');
  const objectPath = `${artisanId}/${Date.now()}-${safe}`;
  const buffer = Buffer.from(base64, 'base64');

  const res = await fetch(`${cfg.url}/storage/v1/object/${WORKS_BUCKET}/${objectPath}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.key}`,
      apikey: cfg.key,
      'Content-Type': mime || 'image/jpeg',
      'x-upsert': 'true',
    },
    body: buffer,
  });
  if (!res.ok) throw new Error('Storage ' + res.status + ': ' + (await res.text()).slice(0, 150));

  const url = `${cfg.url}/storage/v1/object/public/${WORKS_BUCKET}/${objectPath}`;
  await cloudFetch('works', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ artisan_id: artisanId, url }),
  });
  return { url, objectPath };
}

route('GET', /^\/api\/admin\/artisans\/([0-9a-fA-F-]{8,64})\/works$/, async (req, res, url, params) => {
  const works = db.prepare('SELECT id, artisan_id, url, created_at FROM works WHERE artisan_id = ? ORDER BY created_at DESC').all(params[0]);
  sendJson(res, 200, { works });
}, { auth: true });

route('POST', /^\/api\/admin\/works$/, async (req, res) => {
  const body = await readJson(req, 12 * 1024 * 1024);
  const artisanId = str(body.artisan_id, 64);
  if (!stmt.artisanById.get(artisanId)) return sendError(res, 404, 'الحرفي ما موجودش');
  const data = String(body.data || '').replace(/^data:[^,]+,/, '');
  if (!data) return sendError(res, 422, 'ما كاين حتى صورة');
  const mime = str(body.mime, 40) || 'image/jpeg';
  const filename = str(body.filename, 80) || 'work.jpg';

  try {
    const { url, objectPath } = await cloudUploadWork(artisanId, filename, data, mime);
    const id = crypto.randomUUID();
    const createdAt = nowIso();
    db.prepare('INSERT INTO works (id, artisan_id, url, path, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, artisanId, url, objectPath, createdAt);
    sendJson(res, 201, { work: { id, artisan_id: artisanId, url, created_at: createdAt } });
  } catch (err) {
    sendError(res, 502, 'ما قدرناش نرفعو الصورة', { details: err.message });
  }
}, { auth: true });

route('DELETE', /^\/api\/admin\/works\/([0-9a-fA-F-]{8,64})$/, async (req, res, url, params) => {
  const row = db.prepare('SELECT * FROM works WHERE id = ?').get(params[0]);
  if (!row) return sendError(res, 404, 'الصورة ما موجوداش');
  db.prepare('DELETE FROM works WHERE id = ?').run(row.id);

  const cfg = cloudConfig();
  if (cfg) {
    if (row.path) {
      fetch(`${cfg.url}/storage/v1/object/${WORKS_BUCKET}/${row.path}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${cfg.key}`, apikey: cfg.key },
      }).catch(() => {});
    }
    cloudFetch(`works?url=eq.${encodeURIComponent(row.url)}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    }).catch(() => {});
  }
  sendJson(res, 200, { ok: true });
}, { auth: true });

// ---- المتجر: عتاد ومستلزمات الحرفيين ----
function sanitizeProduct(input) {
  const errors = [];
  const out = {};
  out.name = str(input.name, 80);
  if (out.name.length < 2) errors.push('كتب اسم المنتج');
  out.description = str(input.description, 600);
  out.price = str(input.price, 40);
  out.phone = str(input.phone, 24);
  if (out.phone && !/^\+?[0-9][0-9\s\-()]{5,19}$/.test(out.phone)) errors.push('رقم الهاتف ماشي صحيح');
  out.category = str(input.category, 60);
  out.active = input.active === false || input.active === 0 || input.active === '0' ? 0 : 1;
  out.sold = input.sold === true || input.sold === 1 || input.sold === '1' ? 1 : 0;
  out.seller_id = str(input.seller_id, 64);
  return { value: out, errors };
}

async function cloudUploadProductImage(productId, filename, base64, mime) {
  const cfg = cloudConfig();
  if (!cfg) throw new Error('السحابة ما مضبوطاش');
  const safe = String(filename || 'product.jpg').replace(/[^a-zA-Z0-9._-]/g, '_');
  const objectPath = `store/${productId}/${Date.now()}-${safe}`;
  const buffer = Buffer.from(base64, 'base64');
  const res = await fetch(`${cfg.url}/storage/v1/object/${WORKS_BUCKET}/${objectPath}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.key}`,
      apikey: cfg.key,
      'Content-Type': mime || 'image/jpeg',
      'x-upsert': 'true',
    },
    body: buffer,
  });
  if (!res.ok) throw new Error('Storage ' + res.status + ': ' + (await res.text()).slice(0, 150));
  return { url: `${cfg.url}/storage/v1/object/public/${WORKS_BUCKET}/${objectPath}`, objectPath };
}

async function cloudUpsertProduct(row) {
  if (!cloudConfig() || !row) return;
  try {
    await cloudFetch('products?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        id: row.id, name: row.name, description: row.description, price: row.price,
        phone: row.phone, category: row.category, url: row.url, images: row.images || '[]',
        active: row.active, sold: row.sold || 0, seller_id: row.seller_id || '',
        created_at: row.created_at, updated_at: row.updated_at,
      }),
    });
  } catch (err) {
    console.error('[product push]', err.message);
  }
}

function deleteProductImage(pathValue) {
  const cfg = cloudConfig();
  if (!cfg || !pathValue) return;
  fetch(`${cfg.url}/storage/v1/object/${WORKS_BUCKET}/${pathValue}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${cfg.key}`, apikey: cfg.key },
  }).catch(() => {});
}

// صور المنتج الإضافية (JSON): [{ url, path }] — حتى 3
function parseProductImages(row) {
  try {
    const arr = JSON.parse((row && row.images) || '[]');
    if (!Array.isArray(arr)) return [];
    return arr
      .map((x) => (typeof x === 'string'
        ? { url: x, path: '' }
        : { url: String((x && x.url) || ''), path: String((x && x.path) || '') }))
      .filter((x) => x.url)
      .slice(0, 3);
  } catch {
    return [];
  }
}

async function saveExtraImages(productId, input, current) {
  const keep = [];
  const fresh = [];
  const items = Array.isArray(input) ? input.slice(0, 3) : [];
  for (const item of items) {
    if (typeof item === 'string') {
      const found = current.find((x) => x.url === item);
      if (found) keep.push(found);
    } else if (item && item.data) {
      const data = String(item.data).replace(/^data:[^,]+,/, '');
      const up = await cloudUploadProductImage(productId, item.filename, data, item.mime);
      fresh.push({ url: up.url, path: up.objectPath });
    }
  }
  // الصور اللي تحيدو من الفورم كيتمسحو من التخزين
  for (const old of current) {
    if (!keep.some((k) => k.url === old.url)) deleteProductImage(old.path);
  }
  return [...keep, ...fresh].slice(0, 3);
}

route('GET', /^\/api\/products$/, async (req, res) => {
  sendJson(res, 200, { products: stmt.publicProducts.all() });
});

route('GET', /^\/api\/admin\/products$/, async (req, res) => {
  sendJson(res, 200, { products: stmt.allProducts.all() });
}, { auth: true });

route('POST', /^\/api\/admin\/products$/, async (req, res) => {
  const body = await readJson(req, 12 * 1024 * 1024);
  const { value, errors } = sanitizeProduct(body);
  if (errors.length) return sendError(res, 422, errors[0], { errors });
  const id = crypto.randomUUID();
  const now = nowIso();
  let url = '';
  let imagePath = '';
  const data = String(body.data || '').replace(/^data:[^,]+,/, '');
  if (data) {
    try {
      const up = await cloudUploadProductImage(id, body.filename, data, body.mime);
      url = up.url;
      imagePath = up.objectPath;
    } catch (err) {
      return sendError(res, 502, 'ما قدرناش نرفعو الصورة', { details: err.message });
    }
  }
  let extras = [];
  try {
    extras = await saveExtraImages(id, body.images, []);
  } catch (err) {
    return sendError(res, 502, 'ما قدرناش نرفعو الصورة', { details: err.message });
  }
  db.prepare(`INSERT INTO products (id, name, description, price, phone, category, url, path, images, active, sold, seller_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, value.name, value.description, value.price, value.phone, value.category, url, imagePath, JSON.stringify(extras), value.active, value.sold, value.seller_id, now, now);
  const row = stmt.productById.get(id);
  if (value.active && value.seller_id) notifyFollowers(value.seller_id, 'product', value.name);
  cloudUpsertProduct(row);
  scheduleAutoPublish();
  sendJson(res, 201, { product: row });
}, { auth: true });

route('PATCH', /^\/api\/admin\/products\/([0-9a-zA-Z_-]{8,64})$/, async (req, res, url, params) => {
  const existing = stmt.productById.get(params[0]);
  if (!existing) return sendError(res, 404, 'المنتج ما موجودش');
  const body = await readJson(req, 12 * 1024 * 1024);
  const { value, errors } = sanitizeProduct({ ...existing, ...body });
  if (errors.length) return sendError(res, 422, errors[0], { errors });

  let imageUrl = existing.url;
  let imagePath = existing.path;
  const data = String(body.data || '').replace(/^data:[^,]+,/, '');
  if (data) {
    try {
      const up = await cloudUploadProductImage(existing.id, body.filename, data, body.mime);
      deleteProductImage(existing.path);
      imageUrl = up.url;
      imagePath = up.objectPath;
    } catch (err) {
      return sendError(res, 502, 'ما قدرناش نرفعو الصورة', { details: err.message });
    }
  }
  let extras = parseProductImages(existing);
  if (body.images !== undefined) {
    try {
      extras = await saveExtraImages(existing.id, body.images, extras);
    } catch (err) {
      return sendError(res, 502, 'ما قدرناش نرفعو الصورة', { details: err.message });
    }
  }
  db.prepare(`UPDATE products SET name = ?, description = ?, price = ?, phone = ?, category = ?,
    url = ?, path = ?, images = ?, active = ?, sold = ?, seller_id = ?, updated_at = ? WHERE id = ?`)
    .run(value.name, value.description, value.price, value.phone, value.category, imageUrl, imagePath, JSON.stringify(extras), value.active, value.sold, value.seller_id, nowIso(), existing.id);
  const row = stmt.productById.get(existing.id);
  if (value.active && !existing.active && value.seller_id) notifyFollowers(value.seller_id, 'product', value.name);
  cloudUpsertProduct(row);
  scheduleAutoPublish();
  sendJson(res, 200, { product: row });
}, { auth: true });

route('DELETE', /^\/api\/admin\/products\/([0-9a-zA-Z_-]{8,64})$/, async (req, res, url, params) => {
  const existing = stmt.productById.get(params[0]);
  if (!existing) return sendError(res, 404, 'المنتج ما موجودش');
  db.prepare('DELETE FROM products WHERE id = ?').run(existing.id);
  deleteProductImage(existing.path);
  for (const extra of parseProductImages(existing)) deleteProductImage(extra.path);
  cloudDelete('products', existing.id);
  scheduleAutoPublish();
  sendJson(res, 200, { ok: true });
}, { auth: true });

// ---- عروض المنتجات اللي كيبعثوها الحرفيين من التطبيق ----
route('GET', /^\/api\/admin\/product-offers$/, async (req, res) => {
  const offers = db.prepare("SELECT * FROM product_offers WHERE status = 'new' ORDER BY created_at DESC").all();
  sendJson(res, 200, { offers });
}, { auth: true });

route('POST', /^\/api\/admin\/product-offers\/([0-9a-zA-Z_-]{1,64})\/accept$/, async (req, res, url, params) => {
  const offer = db.prepare('SELECT * FROM product_offers WHERE id = ?').get(params[0]);
  if (!offer) return sendError(res, 404, 'العرض ما موجودش');
  const id = crypto.randomUUID();
  const now = nowIso();
  db.prepare(`INSERT INTO products (id, name, description, price, phone, category, url, path, images, active, sold, seller_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, '', ?, '', '[]', 1, 0, ?, ?, ?)`)
    .run(id, offer.name, offer.description, offer.price, offer.phone, offer.image_url || '', offer.artisan_id || '', now, now);
  db.prepare('DELETE FROM product_offers WHERE id = ?').run(offer.id);
  cloudDelete('product_offers', offer.id);
  const row = stmt.productById.get(id);
  cloudUpsertProduct(row);
  scheduleAutoPublish();
  sendJson(res, 201, { product: row });
}, { auth: true });

route('DELETE', /^\/api\/admin\/product-offers\/([0-9a-zA-Z_-]{1,64})$/, async (req, res, url, params) => {
  db.prepare('DELETE FROM product_offers WHERE id = ?').run(params[0]);
  cloudDelete('product_offers', params[0]);
  sendJson(res, 200, { ok: true });
}, { auth: true });

route('PATCH', /^\/api\/admin\/complaints\/([0-9a-fA-F-]{8,64})$/, async (req, res, url, params) => {
  const existing = db.prepare('SELECT * FROM complaints WHERE id = ?').get(params[0]);
  if (!existing) return sendError(res, 404, 'الشكوى ما موجوداش');
  const body = await readJson(req);
  const status = String(body.status || '');
  if (!COMPLAINT_STATUSES.has(status)) return sendError(res, 422, 'حالة الشكوى ماشي صحيحة');
  db.prepare('UPDATE complaints SET status = ?, updated_at = ? WHERE id = ?').run(status, nowIso(), existing.id);
  sendJson(res, 200, { complaint: db.prepare('SELECT * FROM complaints WHERE id = ?').get(existing.id) });
}, { auth: true });

route('DELETE', /^\/api\/admin\/complaints\/([0-9a-fA-F-]{8,64})$/, async (req, res, url, params) => {
  db.prepare('DELETE FROM complaints WHERE id = ?').run(params[0]);
  cloudDelete('complaints', params[0]);
  sendJson(res, 200, { ok: true });
}, { auth: true });

route('POST', /^\/api\/admin\/password$/, async (req, res) => {
  const body = await readJson(req);
  const current = String(body.current ?? '');
  const next = String(body.next ?? '');
  if (!verifyPassword(current, getSetting('admin_salt'), getSetting('admin_hash'))) {
    return sendError(res, 401, 'كلمة السر الحالية ماشي صحيحة');
  }
  if (next.length < 6) return sendError(res, 422, 'كلمة السر الجديدة خاصها 6 حروف على الأقل');
  const { salt, hash } = hashPassword(next);
  setSetting('admin_salt', salt);
  setSetting('admin_hash', hash);
  setSetting('password_is_default', '0');
  db.prepare('DELETE FROM sessions').run();
  createSession(res);
  sendJson(res, 200, { ok: true });
}, { auth: true });

route('GET', /^\/api\/admin\/export$/, async (req, res) => {
  const payload = {
    app: 'حرفي',
    exportedAt: nowIso(),
    artisans: stmt.allArtisans.all(),
    requests: stmt.requests.all(),
  };
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Disposition': `attachment; filename="bricol-takhmart-backup-${new Date().toISOString().slice(0, 10)}.json"`,
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}, { auth: true });

// تصدير CSV (كيفتح فـExcel)
route('GET', /^\/api\/admin\/export\/(artisans|requests)\.csv$/, async (req, res, url, params) => {
  const what = params[0];
  const rows = what === 'artisans' ? stmt.allArtisans.all() : stmt.requests.all();
  const cols = what === 'artisans'
    ? ['id', 'name', 'phone', 'specialty', 'city', 'neighborhood', 'experience', 'competence', 'reputation', 'reviews', 'status', 'verified', 'created_at']
    : ['id', 'client_name', 'client_phone', 'specialty', 'city', 'message', 'status', 'created_at'];
  const cell = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const body = '\uFEFF' + cols.join(',') + '\r\n' + rows.map((r) => cols.map((c) => cell(r[c])).join(',')).join('\r\n');
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="harfi-${what}-${new Date().toISOString().slice(0, 10)}.csv"`,
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}, { auth: true });

// ---- مزامنة تطبيق الهاتف: نشر الداتا العلنية ----
const PUBLIC_DATA_FILE = path.join(PUBLIC_DIR, 'downloads', 'data.json');
const AUTO_SYNC = process.env.BRICOL_AUTO_SYNC !== '0';
const SYNC_INTERVAL = Math.max(2000, Number(process.env.BRICOL_SYNC_INTERVAL || 5000));
let publishTimer = null;
const publishState = { inProgress: false, lastSignature: null };

function publicSignature(payload) {
  return JSON.stringify({ meta: payload.meta, artisans: payload.artisans, products: payload.products });
}

function buildPublicData() {
  return {
    generatedAt: nowIso(),
    meta: {
      name: 'حرفي',
      tagline: 'الحرفي اللي قريب منك',
      about: 'حرفي هي منصة تجمع الحرفيين والمهنيين في بلاصة وحدة. حوس على الحرفي، شوف سمعتو وكفاءتو، وعيّط عليه مباشرة.',
      specialties: SPECIALTIES,
      badges: BADGES,
      wilayas: WILAYAS,
    },
    artisans: stmt.publicArtisans.all(),
    products: stmt.publicProducts.all(),
    cities: COMMUNES,
    reviews: db.prepare(`
      SELECT artisan_id, user_name, rating, comment, created_at
      FROM ratings
      ORDER BY created_at DESC
      LIMIT 200
    `).all(),
  };
}

async function publishDataNow(payload, options) {
  const skipRemoteCheck = !!(options && options.skipRemoteCheck);
  const data = payload || buildPublicData();
  fs.mkdirSync(path.dirname(PUBLIC_DATA_FILE), { recursive: true });
  fs.writeFileSync(PUBLIC_DATA_FILE, JSON.stringify(data, null, 2) + '\n', 'utf8');

  const script = path.join(ROOT, 'tools', 'publish-data.ps1');
  if (!fs.existsSync(script)) {
    return { ok: true, uploaded: false, message: 'تكتبت الداتا محلياً (سكريبت النشر ما موجودش)' };
  }

  // ما ننشروش إلا تبدلات الداتا (غير فالطلب اليدوي)
  if (!skipRemoteCheck && await publicDataUnchanged(data)) {
    setSetting('last_sync_at', nowIso());
    setSetting('last_sync_ok', '1');
    return { ok: true, uploaded: false, message: 'الداتا ما تبدلاتش — مازال آخر نسخة' };
  }

  const child = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], { cwd: ROOT });
  let output = '';
  child.stdout.on('data', (d) => { output += d; });
  child.stderr.on('data', (d) => { output += d; });
  const code = await new Promise((resolve) => {
    const timer = setTimeout(() => { child.kill(); resolve(-1); }, 45000);
    child.on('close', (c) => { clearTimeout(timer); resolve(c); });
    child.on('error', () => { clearTimeout(timer); resolve(-1); });
  });

  setSetting('last_sync_at', nowIso());
  setSetting('last_sync_ok', code === 0 ? '1' : '0');

  if (code !== 0) {
    return {
      ok: false,
      uploaded: false,
      message: 'ما قدرناش نرفعو الداتا للسيرفر العام',
      details: output.trim().slice(-400),
    };
  }
  return {
    ok: true,
    uploaded: true,
    message: 'تنشرت الداتا — التطبيق راح يشوفها أوتوماتيكياً',
    details: output.trim().slice(-400),
  };
}

async function publicDataUnchanged(payload) {
  try {
    const res = await fetch(
      'https://api.github.com/repos/hmachikh16-boop/brikol-takhmarat/contents/public/downloads/data.json',
      { headers: { 'User-Agent': 'bricol-takhmart', Accept: 'application/vnd.github+json' } }
    );
    if (!res.ok) return false;
    const json = await res.json();
    const remote = JSON.parse(Buffer.from(String(json.content || '').replace(/\n/g, ''), 'base64').toString('utf8'));
    const strip = (d) => JSON.stringify({ meta: d.meta, artisans: d.artisans, products: d.products || [] });
    return strip(remote) === strip(payload);
  } catch {
    return false;
  }
}

// مزامنة أوتوماتيكية: كل 5 ثواني كيتحقق واش الداتا تبدلات، وإلا رفعها للتطبيق
async function syncIfChanged() {
  if (!AUTO_SYNC || publishState.inProgress) return;
  const payload = buildPublicData();
  const signature = publicSignature(payload);
  if (signature === publishState.lastSignature) return;
  publishState.inProgress = true;
  try {
    const result = await publishDataNow(payload, { skipRemoteCheck: true });
    if (result.ok) publishState.lastSignature = signature;
    console.log('[auto-sync]', result.uploaded ? 'published' : result.message);
  } catch (err) {
    console.error('[auto-sync]', err.message);
  } finally {
    publishState.inProgress = false;
  }
}

// نشر سريع من بعد أي تبديل (بلا ما نسنى الدور)
function scheduleAutoPublish() {
  if (!AUTO_SYNC) return;
  if (publishTimer) clearTimeout(publishTimer);
  publishTimer = setTimeout(() => {
    publishTimer = null;
    syncIfChanged();
  }, 1200);
}

// الفحص الدوري كل 5 ثواني
setInterval(() => { syncIfChanged(); }, SYNC_INTERVAL).unref();

// عند التشغيل: وازن مع الداتا المنشورة
setTimeout(async () => {
  if (!AUTO_SYNC) return;
  const payload = buildPublicData();
  if (await publicDataUnchanged(payload)) {
    publishState.lastSignature = publicSignature(payload);
  } else {
    syncIfChanged();
  }
}, 2500).unref();

route('POST', /^\/api\/admin\/publish-data$/, async (req, res) => {
  const result = await publishDataNow();
  sendJson(res, result.ok ? 200 : 502, result);
}, { auth: true });

// ---------------------------------------------------------------------------
// المزامنة السحابية (Supabase) — اختيارية
// ---------------------------------------------------------------------------
const CLOUD_TIMEOUT = 8000;
let cloudState = { lastPull: null, lastPush: null, lastError: null, pushing: false, pulling: false };

function cloudConfig() {
  const url = String(getSetting('cloud_url') || process.env.CLOUD_URL || '').replace(/\/+$/, '');
  const key = String(getSetting('cloud_secret') || process.env.CLOUD_SECRET || '');
  return url && key ? { url, key } : null;
}

async function cloudFetch(path, options = {}) {
  const cfg = cloudConfig();
  if (!cfg) throw new Error('السحابة ما مضبوطاش');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CLOUD_TIMEOUT);
  try {
    const res = await fetch(cfg.url + '/rest/v1/' + path, {
      ...options,
      signal: controller.signal,
      headers: {
        apikey: cfg.key,
        Authorization: 'Bearer ' + cfg.key,
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
    if (!res.ok) throw new Error('Supabase ' + res.status + ': ' + (await res.text()).slice(0, 200));
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  } finally {
    clearTimeout(timer);
  }
}

// إشعار المتابعين بجديد الحرفي (منتج جديد فالمتجر...)
async function notifyFollowers(artisanId, kind, body) {
  if (!artisanId || !cloudConfig()) return;
  try {
    await cloudFetch('rpc/_notify_followers', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ p_artisan: artisanId, p_kind: kind, p_body: body }),
    });
  } catch (err) {
    console.error('[notify followers]', err.message);
  }
}

let lastPushedSignature = null;

async function cloudPushArtisans() {
  if (!cloudConfig() || cloudState.pushing) return;
  const rows = stmt.publicArtisans.all();
  const signature = JSON.stringify(rows.map((r) => [r.id, r.updated_at]));
  if (signature === lastPushedSignature) return;
  cloudState.pushing = true;
  try {
    if (rows.length) {
      await cloudFetch('artisans?on_conflict=id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(rows.map((r) => ({ ...r }))),
      });
      const ids = rows.map((r) => r.id).join(',');
      await cloudFetch(`artisans?id=not.in.(${ids})`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    } else {
      await cloudFetch("artisans?id=neq.__none__", { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    }
    lastPushedSignature = signature;
    cloudState.lastPush = nowIso();
    cloudState.lastError = null;
  } catch (err) {
    cloudState.lastError = err.message;
  } finally {
    cloudState.pushing = false;
  }
}

async function cloudPullFeedback() {
  if (!cloudConfig() || cloudState.pulling) return;
  cloudState.pulling = true;
  try {
    async function get(path) {
      try {
        return (await cloudFetch(path)) || [];
      } catch {
        return [];
      }
    }

    const ratings = await get('ratings?select=*&order=created_at.asc');
    const complaints = await get('complaints?select=*&order=created_at.asc');
    const requests = await get('requests?select=*&order=created_at.asc');

    const insertRating = db.prepare(`
      INSERT OR IGNORE INTO ratings (id, artisan_id, device_id, user_name, rating, comment, created_at, updated_at, source)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'cloud')
    `);
    const touched = new Set();
    for (const r of ratings) {
      const res = insertRating.run(r.id, r.artisan_id, r.device_id || '', r.user_name || '', r.rating, r.comment || '', r.created_at || nowIso(), r.updated_at || nowIso());
      if (res.changes) touched.add(r.artisan_id);
    }

    // حذف التقييمات اللي تحيدو من السحابة (بحال الحذف من التطبيق فـ 5 دقايق)
    const remoteIds = new Set(ratings.map((r) => r.id));
    const localCloud = db.prepare("SELECT id, artisan_id FROM ratings WHERE source = 'cloud'").all();
    for (const r of localCloud) {
      if (!remoteIds.has(r.id)) {
        db.prepare('DELETE FROM ratings WHERE id = ?').run(r.id);
        touched.add(r.artisan_id);
      }
    }
    for (const artisanId of touched) {
      const stats = db.prepare('SELECT AVG(rating) AS avg, COUNT(*) AS n FROM ratings WHERE artisan_id = ?').get(artisanId);
      db.prepare('UPDATE artisans SET reputation = ?, reviews = ?, updated_at = ? WHERE id = ?')
        .run(Math.round(stats.avg * 10) / 10, stats.n, nowIso(), artisanId);
    }

    const insertComplaint = db.prepare(`
      INSERT OR IGNORE INTO complaints (id, artisan_id, artisan_name, client_name, client_phone, message, device_id, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const c of complaints) {
      insertComplaint.run(c.id, c.artisan_id || null, c.artisan_name || '', c.client_name || '', c.client_phone || '', c.message || '', c.device_id || '', c.status || 'new', c.created_at || nowIso(), c.updated_at || nowIso());
    }

    const insertRequest = db.prepare(`
      INSERT OR IGNORE INTO requests (id, client_name, client_phone, specialty, city, message, artisan_id, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const r of requests) {
      insertRequest.run(r.id, r.client_name || '', r.client_phone || '', r.specialty || '', r.city || '', r.message || '', r.artisan_id || '', r.status || 'new', r.created_at || nowIso(), r.updated_at || nowIso());
    }

    const applications = await get('applications?select=*&order=created_at.asc');
    const insertApplication = db.prepare(`
      INSERT OR IGNORE INTO applications (id, device_id, name, phone, specialty, city, neighborhood, experience, bio, avatar, status, artisan_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const a of applications) {
      insertApplication.run(a.id, a.device_id || '', a.name || '', a.phone || '', a.specialty || '', a.city || '', a.neighborhood || '', a.experience || 0, a.bio || '', a.avatar || '', a.status || 'new', a.artisan_id || null, a.created_at || nowIso(), a.updated_at || nowIso());
    }

    // عروض المنتجات اللي كيبعثوها الحرفيين من التطبيق
    const offers = await get('product_offers?select=*&order=created_at.asc');
    const insertOffer = db.prepare(`
      INSERT OR IGNORE INTO product_offers (id, artisan_id, artisan_name, phone, name, description, price, image_url, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const o of offers) {
      insertOffer.run(o.id, o.artisan_id || '', o.artisan_name || '', o.phone || '', o.name || '', o.description || '', o.price || '', o.image_url || '', o.status || 'new', o.created_at || nowIso(), o.updated_at || nowIso());
    }

    if (touched.size) scheduleAutoPublish();
    cloudState.lastPull = nowIso();
    cloudState.lastError = null;
  } catch (err) {
    cloudState.lastError = err.message;
  } finally {
    cloudState.pulling = false;
  }
}

async function cloudSync() {
  if (!cloudConfig()) return;
  await cloudPullFeedback();
  await cloudPushArtisans();
}

function startCloudSync() {
  if (!cloudConfig()) return;
  setTimeout(() => cloudSync().catch(() => {}), 1500).unref();
  setInterval(() => cloudSync().catch(() => {}), 10000).unref();
}

// حذف من السحابة ملي كتحذف محلياً (باش ما ترجعش)
function cloudDelete(table, id) {
  if (!cloudConfig()) return;
  cloudFetch(`${table}?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } })
    .catch((err) => { cloudState.lastError = err.message; });
}

// ---------------------------------------------------------------------------
// الملفات الثابتة
// ---------------------------------------------------------------------------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.apk': 'application/vnd.android.package-archive',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

async function serveStatic(req, res, pathname) {
  let rel = pathname;
  try {
    rel = decodeURIComponent(rel);
  } catch {
    return sendError(res, 400, 'مسار ماشي صحيح');
  }
  if (rel === '/') rel = '/index.html';
  else if (rel === '/admin' || rel === '/admin/') rel = '/admin.html';
  if (rel.includes('\u0000')) return sendError(res, 400, 'مسار ماشي صحيح');

  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  const relative = path.relative(PUBLIC_DIR, filePath);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    return sendError(res, 403, 'ممنوع');
  }

  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    return sendError(res, 404, 'الصفحة ما موجوداش');
  }
  if (stat.isDirectory()) return serveStatic(req, res, path.join(rel, 'index.html'));

  const ext = path.extname(filePath).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const noCache = ['.html', '.js', '.css', '.webmanifest'].includes(ext);
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': stat.size,
    'Cache-Control': noCache ? 'no-cache' : 'public, max-age=86400',
  });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(filePath).pipe(res);
}

// ---------------------------------------------------------------------------
// السيرفر
// ---------------------------------------------------------------------------
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'SAMEORIGIN',
  'X-Permitted-Cross-Domain-Policies': 'none',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

// CSP: كنسمحو بصور السحابة (Supabase) باش تبان فلوحة التحكم
function securityHeaders() {
  let cloudOrigin = '';
  try {
    const cfg = cloudConfig();
    if (cfg) cloudOrigin = new URL(cfg.url).origin;
  } catch { /* ignore */ }
  const imgSrc = "'self' data:" + (cloudOrigin ? ' ' + cloudOrigin : '');
  return {
    ...SECURITY_HEADERS,
    'Content-Security-Policy':
      `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src ${imgSrc}; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'`,
  };
}

const server = http.createServer(async (req, res) => {
  for (const [k, v] of Object.entries(securityHeaders())) res.setHeader(k, v);

  try {
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname;

    // حماية لوحة التحكم: متاحة غير من هاد الحاسوب (إلا إلا حطيت ADMIN_ALLOW_LAN=1)
    const isAdminArea =
      /^\/api\/(admin|login|logout|me)(\/|$)/.test(pathname) ||
      pathname === '/admin' || pathname === '/admin/' || pathname === '/admin.html';
    if (!ADMIN_ALLOW_LAN && isAdminArea && !isLocalRequest(req)) {
      return sendError(res, 403, 'لوحة التحكم متاحة غير من الحاسوب اللي فيه السيرفر');
    }

    if (pathname.startsWith('/api/')) {
      // السماح للقراءة العامة من تطبيقات أخرى (APK، تضمين...) — للـ GET فقط
      if (req.method === 'GET' && /^\/api\/(meta|version|artisans)(\/|$)/.test(pathname)) {
        res.setHeader('Access-Control-Allow-Origin', '*');
      }
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const match = r.pattern.exec(pathname);
        if (!match) continue;
        if (r.auth && !requireAuth(req, res)) return;
        if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
          const ct = req.headers['content-type'] || '';
          if (!ct.includes('application/json')) {
            return sendError(res, 415, 'خاص الطلب يكون JSON');
          }
        }
        return await r.handler(req, res, url, match.slice(1));
      }
      return sendError(res, 404, 'هاد المسار ما موجودش');
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendError(res, 405, 'الطريقة ماشي مسموحة');
    }
    return await serveStatic(req, res, pathname);
  } catch (err) {
    if (err instanceof HttpError) return sendError(res, err.status, err.message);
    console.error('[server error]', err);
    sendError(res, 500, 'وقع مشكل داخلي في السيرفر');
  }
});

// pid file باش stop.bat يقدر يوقف السيرفر
const PID_FILE = path.join(DATA_DIR, 'server.pid');
fs.writeFileSync(PID_FILE, String(process.pid));

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) out.push(net.address);
    }
  }
  return out;
}

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use - the app may already be running.`);
    if (require.main === module) process.exit(1);
    return;
  }
  console.error('[server error]', err);
});

server.listen(PORT, HOST, () => {
  console.log(`Bricol Takhmart running on http://localhost:${PORT}`);
  for (const ip of lanAddresses()) console.log(`  LAN: http://${ip}:${PORT}`);
  console.log(`Admin dashboard: http://localhost:${PORT}/admin`);
  startCloudSync();

  if (process.argv.includes('--open')) {
    const url = `http://localhost:${PORT}`;
    require('node:child_process')
      .spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' })
      .unref();
  }
});

function shutdown() {
  try { fs.unlinkSync(PID_FILE); } catch {}
  try { db.close(); } catch {}
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

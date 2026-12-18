'use strict';

/* حرفي — واجهة الناس */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

const PHONE_RE = /^\+?[0-9][0-9\s\-()]{5,19}$/;

// صور البروفيل اللي كيختار منها الحرفي
const AVATARS = Array.from({ length: 20 }, (_, i) => `assets/avatars/av-${String(i + 1).padStart(2, '0')}.jpg`);
// صور المستخدمين العاديين: رجال ونساء
const AVATARS_MEN = Array.from({ length: 15 }, (_, i) => `assets/avatars/men/m-${String(i + 1).padStart(2, '0')}.jpg`);
const AVATARS_WOMEN = Array.from({ length: 15 }, (_, i) => `assets/avatars/women/w-${String(i + 1).padStart(2, '0')}.jpg`);
const USER_AVATAR_KEY = 'bricol_user_avatar';
// خيار رفع صورة من الهاتف فكل منتقي صور
const AVATAR_UPLOAD_TILE = '<button type="button" class="avatar-choice avatar-upload" data-avatar-upload aria-label="صورة من الهاتف"><span aria-hidden="true">📷</span><small>من الهاتف</small></button>';

// المفضلة + سجل الطلبات (محليين فالهاتف)
const FAV_KEY = 'bricol_favorites';
const MY_REQUESTS_KEY = 'bricol_my_requests';

function readJson(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) || '') ?? fallback; } catch { return fallback; }
}
function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
}
function favorites() {
  const v = readJson(FAV_KEY, []);
  return Array.isArray(v) ? v : [];
}
function isFav(id) { return favorites().includes(id); }
function toggleFav(id) {
  const list = favorites();
  const i = list.indexOf(id);
  if (i > -1) list.splice(i, 1); else list.push(id);
  writeJson(FAV_KEY, list);
  return i === -1;
}
function myRequests() {
  const v = readJson(MY_REQUESTS_KEY, []);
  return Array.isArray(v) ? v : [];
}
function saveMyRequest(row) {
  const list = myRequests();
  list.unshift(row);
  writeJson(MY_REQUESTS_KEY, list.slice(0, 30));
  renderMyRequests();
}
// حرفي جديد (أقل من 30 يوم)
function isNewArtisan(a) {
  const t = Date.parse(a && a.created_at);
  return Number.isFinite(t) && Date.now() - t < 30 * 24 * 3600 * 1000;
}

// خريطة البلدية -> الولاية (من التقسيم الإداري)
let communeWilayaMap = null;
// أسماء قديمة كانت فالتطبيق (كلها فتيارت)
const OLD_CITY_ALIASES = {
  'تخمارت البالية': 'تيارت', 'البوازيد': 'تيارت', 'الطوهرية': 'تيارت', 'الكسارنة': 'تيارت',
  'ولاد بليل': 'تيارت', 'القرشة': 'تيارت', 'قرية صفراء': 'تيارت', 'العقبة': 'تيارت',
  'قرية بنيران': 'تيارت', 'قرية دقداق': 'تيارت',
};

function communeToWilaya(name) {
  const key = String(name || '').trim();
  if (!key) return '';
  if (!communeWilayaMap) {
    communeWilayaMap = new Map();
    for (const w of state.wilayas || []) {
      for (const d of w.dairas || []) {
        for (const c of d.communes || []) {
          if (!communeWilayaMap.has(c)) communeWilayaMap.set(c, w.name);
        }
      }
    }
  }
  return communeWilayaMap.get(key) || OLD_CITY_ALIASES[key] || '';
}

// اختيار المدينة: ولاية -> دائرة -> بلدية
function cityCascadeHtml(selected = '') {
  const here = selected ? dairaOfCommune(selected) : null;
  return `
    <div class="city-cascade">
      <select data-wilaya aria-label="الولاية">
        <option value="">الولاية</option>
        ${(state.wilayas || []).map((w) => `<option value="${esc(w.name)}" ${here && here.wilaya.name === w.name ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}
      </select>
      <select data-daira aria-label="الدائرة" ${here ? '' : 'disabled'}>
        <option value="">الدائرة</option>
        ${here ? here.wilaya.dairas.map((da) => `<option value="${esc(da.name)}" ${da.name === here.daira.name ? 'selected' : ''}>${esc(da.name)}</option>`).join('') : ''}
      </select>
      <select data-commune aria-label="البلدية" ${here ? '' : 'disabled'}>
        <option value="">البلدية</option>
        ${here ? here.daira.communes.map((c) => `<option value="${esc(c)}" ${c === selected ? 'selected' : ''}>${esc(c)}</option>`).join('') : ''}
      </select>
      <input type="hidden" name="city" class="cascade-value" value="${esc(selected)}">
    </div>`;
}

function fillDairas(box, wilayaName) {
  const w = (state.wilayas || []).find((x) => x.name === wilayaName);
  const daira = box.querySelector('[data-daira]');
  const commune = box.querySelector('[data-commune]');
  const value = box.querySelector('.cascade-value');
  if (value) value.value = '';
  if (commune) {
    commune.innerHTML = '<option value="">البلدية</option>';
    commune.disabled = true;
  }
  if (!daira) return;
  daira.innerHTML = '<option value="">الدائرة</option>' +
    (w ? w.dairas.map((da) => `<option value="${esc(da.name)}">${esc(da.name)}</option>`).join('') : '');
  daira.disabled = !w;
}

function fillCommunes(box, dairaName) {
  const wName = box.querySelector('[data-wilaya]')?.value;
  const w = (state.wilayas || []).find((x) => x.name === wName);
  const da = w && w.dairas.find((x) => x.name === dairaName);
  const commune = box.querySelector('[data-commune]');
  const value = box.querySelector('.cascade-value');
  if (value) value.value = '';
  if (!commune) return;
  commune.innerHTML = '<option value="">البلدية</option>' +
    (da ? da.communes.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('') : '');
  commune.disabled = !da;
}
// صورة المستخدم العادي (محلية فالهاتف)
function userAvatar() {
  const v = readJson(USER_AVATAR_KEY, null);
  return v && v.src ? v : null;
}

const EMBEDDED = window.BRICOL_EMBEDDED || null;
const CLOUD = window.BRICOL_CLOUD || null;

function cloudHeaders() {
  return {
    apikey: CLOUD.key,
    Authorization: 'Bearer ' + CLOUD.key,
    'Content-Type': 'application/json',
  };
}

function cloudUrl(path) {
  return CLOUD.url.replace(/\/+$/, '') + '/rest/v1/' + path;
}
// v2: تبدّل الاسم باش الكاش القديم (بلا امتيازات) ما يبقاش يسود على النسخة المضمّنة
const CACHE_KEY = 'bricol_cache_v2';
const OUTBOX_KEY = 'bricol_outbox_v1';
const LAST_SEEN_KEY = 'bricol_last_seen';
const LAST_SYNC_KEY = 'bricol_last_sync_at';
const AUTO_SYNC_MS = 5000;
const USER_NAME_KEY = 'bricol_user_name';
const DEVICE_KEY = 'bricol_device_id';
const MY_RATINGS_KEY = 'bricol_my_ratings';
const PUBLIC_DATA_URL = 'https://raw.githubusercontent.com/hmachikh16-boop/brikol-takhmarat/main/public/downloads/data.json';
const PUBLIC_DATA_API = 'https://api.github.com/repos/hmachikh16-boop/brikol-takhmarat/contents/public/downloads/data.json';
const PUBLIC_BASE = 'https://raw.githubusercontent.com/hmachikh16-boop/brikol-takhmarat/main/public';
const PUBLIC_VERSION_URL = PUBLIC_BASE + '/downloads/version.json';

const state = {
  artisans: [],
  cities: [],
  wilayas: [],
  specialties: [],
  q: '',
  specialty: '',
  city: '',
  sort: 'reputation',
  meta: null,
  live: false,
  screen: 'home',
  reviews: [],
  works: [],
  products: [],
  favOnly: false,
};

// رقم صاحب المتجر (الحرفي كيعيّط عليه إلا بغا يبيع عتادو)
const STORE_CONTACT = '0665003037';

// مؤقّت تبديل صور المنتجات
let storeImgTimer = null;
let storeImgStart = Date.now();

const isMobile = () => window.matchMedia('(max-width: 760px)').matches;

// ---------------------------------------------------------------------------
// أدوات
// ---------------------------------------------------------------------------
async function api(path, options = {}) {
  let res;
  try {
    res = await fetch(path, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
  } catch {
    const err = new Error('ما قدرناش نوصلو دروك');
    err.offline = true;
    throw err;
  }
  let data = null;
  try { data = await res.json(); } catch { /* ignore */ }
  if (!res.ok) throw new Error((data && data.error) || 'وقع مشكل، عاود');
  return data;
}

// الكتابة فالسحابة مباشرة
async function cloudPost(table, payload, options) {
  if (!CLOUD || !CLOUD.url || !CLOUD.key) throw new Error('السحابة ما مضبوطاش');
  const upsert = !!(options && options.upsert);
  const query = options && options.onConflict ? '?on_conflict=' + encodeURIComponent(options.onConflict) : '';
  const res = await fetch(cloudUrl(table) + query, {
    method: 'POST',
    headers: {
      ...cloudHeaders(),
      Prefer: upsert ? 'resolution=merge-duplicates,return=minimal' : 'return=minimal',
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error('سحابة ' + res.status + (detail ? ' ' + detail.slice(0, 160) : ''));
  }
  return true;
}

// نداء دالة RPC فالسحابة
async function cloudRpc(fn, body) {
  if (!CLOUD || !CLOUD.url || !CLOUD.key) throw new Error('السحابة ما مضبوطاش');
  const res = await fetch(cloudUrl('rpc/' + fn), {
    method: 'POST',
    headers: cloudHeaders(),
    body: JSON.stringify(body || {}),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error('rpc ' + fn + ' ' + res.status + (detail ? ' ' + detail.slice(0, 160) : ''));
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

function artisansSignature(rows) {
  return JSON.stringify((rows || []).map((a) => [a.id, a.name, a.reputation, a.reviews, a.featured, a.status, a.badges, a.verified, a.avatar]));
}

// جلب الحرفيين والتعليقات من القاعدة المشتركة فالسحابة
async function syncFromCloud(current) {
  if (!CLOUD || !CLOUD.url || !CLOUD.key) return false;
  let changed = false;
  try {
    // التعليقات المنشورة (view علني: بلا معرّف الهاتف)
    const reviewsRes = await fetch(cloudUrl('public_reviews?select=*&order=created_at.desc&limit=200'), {
      headers: cloudHeaders(),
      cache: 'no-store',
    });
    if (reviewsRes.ok) {
      const reviews = await reviewsRes.json();
      if (Array.isArray(reviews)) {
        state.reviews = reviews;
        changed = true;
      }
    }
  } catch { /* الـ view ما موجوداش */ }
  try {
    const worksRes = await fetch(cloudUrl('works?select=*&order=created_at.desc'), {
      headers: cloudHeaders(),
      cache: 'no-store',
    });
    if (worksRes.ok) {
      const works = await worksRes.json();
      if (Array.isArray(works)) {
        state.works = works;
        changed = true;
      }
    }
  } catch { /* جدول الأعمال ما موجوداش */ }

  // منتجات المتجر
  try {
    const res = await fetch(cloudUrl('products?select=*&order=created_at.desc'), {
      headers: cloudHeaders(),
      cache: 'no-store',
    });
    if (res.ok) {
      const rows = await res.json();
      if (Array.isArray(rows)) {
        // دمج مع المحلي: إلا جا صف سحابي ناقص (بلا صورة...) ما نضيعوش الداتا اللي عندنا
        const local = new Map((state.products || []).map((p) => [p.id, p]));
        const merged = rows.map((r) => {
          const old = local.get(r.id);
          if (!old) return r;
          return {
            ...r,
            url: r.url || old.url,
            images: (r.images && r.images !== '[]') ? r.images : (old.images || '[]'),
            description: r.description || old.description,
            price: r.price || old.price,
            phone: r.phone || old.phone,
          };
        });
        state.products = merged.filter((p) => p && p.id && Number(p.active) !== 0);
        renderStore();
        changed = true;
      }
    }
  } catch { /* جدول المتجر ما موجودش */ }

  // حالة طلب التسجيل كحرفي
  const myApp = myApplication();
  if (myApp && myApp.id) {
    try {
      const res = await fetch(
        cloudUrl('public_application_status?id=eq.' + encodeURIComponent(myApp.id) + '&select=*'),
        { headers: cloudHeaders(), cache: 'no-store' }
      );
      if (res.ok) {
        const rows = await res.json();
        const row = rows && rows[0];
        if (!row) {
          // الطلب تمسح من السحابة (مثلاً حُذف الحرفي من اللوحة): نعاودو من الصفر
          try { localStorage.removeItem(APPLICATION_KEY); } catch { /* ignore */ }
          resolvedArtisan = null;
          if (state.screen === 'request') renderJoin();
        } else if (row.status !== myApp.status || row.artisan_id !== myApp.artisan_id) {
          const becameApproved = row.status === 'approved' && myApp.status !== 'approved';
          saveApplication({ ...myApp, status: row.status, artisan_id: row.artisan_id });
          if (becameApproved) {
            toast('تم قبول طلبك! وليت حرفي ✅', 'success', 5000);
            setScreen('request');
          } else if (state.screen === 'request') {
            renderJoin();
          }
        }
      }
    } catch { /* ignore */ }
  }
  try {
    const res = await fetch(cloudUrl('artisans?select=*&order=reputation.desc,reviews.desc'), {
      headers: cloudHeaders(),
      cache: 'no-store',
    });
    if (!res.ok) return changed;
    const rows = await res.json();
    if (!Array.isArray(rows)) return changed;
    if (artisansSignature(rows) !== artisansSignature(state.artisans)) {
      const meta = (current && current.meta) || state.meta || { specialties: [] };
      applyData(meta, rows, state.cities, 'synced');
      writeCache(meta, rows, state.cities);
      changed = true;
    } else if (changed) {
      writeCache(state.meta, state.artisans, state.cities);
    }
    return changed;
  } catch {
    return changed;
  }
}

// ---------------------------------------------------------------------------
// الكاش المحلي والطلبات المعلقة (باش التطبيق يخدم بلا اتصال)
// ---------------------------------------------------------------------------
function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeCache(meta, artisans, cities, reviews) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({
      meta, artisans, cities, savedAt: new Date().toISOString(),
      reviews: reviews || state.reviews,
      products: state.products,
    }));
  } catch { /* التخزين عامر */ }
}

function relTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const min = Math.round((Date.now() - d.getTime()) / 60000);
  if (min < 1) return 'دروك';
  if (min < 60) return `قبل ${min} دقيقة`;
  const h = Math.round(min / 60);
  if (h < 24) return `قبل ${h} ساعة`;
  const days = Math.round(h / 24);
  if (days < 30) return `قبل ${days} يوم`;
  return d.toLocaleDateString('ar-DZ');
}

function offlineData() {
  const candidates = [EMBEDDED, readCache()].filter(Boolean);
  candidates.sort((a, b) =>
    new Date(b.savedAt || b.generatedAt || 0) - new Date(a.savedAt || a.generatedAt || 0));
  return candidates[0] || null;
}

function readOutbox() {
  try {
    const items = JSON.parse(localStorage.getItem(OUTBOX_KEY) || '[]');
    return items.map((item) =>
      item && item.type ? item : { type: 'request', payload: item, at: 0 });
  } catch {
    return [];
  }
}

function writeOutbox(items) {
  try { localStorage.setItem(OUTBOX_KEY, JSON.stringify(items)); } catch { /* ignore */ }
}

function queueOffline(type, payload) {
  const items = readOutbox();
  items.push({ type, payload, at: Date.now() });
  writeOutbox(items);
}

const OUTBOX_ENDPOINTS = {
  request: '/api/requests',
  rating: '/api/ratings',
  complaint: '/api/complaints',
};

async function flushOutbox() {
  const items = readOutbox();
  if (!items.length) return;
  const rest = [];
  for (const item of items) {
    const endpoint = OUTBOX_ENDPOINTS[item.type];
    try {
      if (!endpoint) throw new Error('unknown type');
      await api(endpoint, { method: 'POST', body: JSON.stringify(item.payload) });
    } catch {
      // إلا ما وصلناش للسيرفر المحلي، جرب السحابة (تقييم/شكوى/طلب)
      let sent = false;
      const cloudTable = { rating: 'ratings', complaint: 'complaints', request: 'requests' }[item.type];
      if (cloudTable) {
        try {
          await cloudPost(cloudTable, item.payload);
          sent = true;
        } catch { /* ما مشاش */ }
      }
      if (!sent) rest.push(item);
    }
  }
  writeOutbox(rest);
  if (rest.length < items.length) toast('تبعثت البيانات اللي كانت معلقة', 'success');
}

// مزامنة مع الداتا اللي تنشرت من لوحة التحكم (كتخدم حتى بلا سيرفر)
function decodeGithubContent(json) {
  try {
    const bin = atob(String(json.content || '').replace(/\n/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

async function fetchPublishedData(preferApi) {
  // 1) raw: سريع، ولكن GitHub كيخلي كاش
  let raw = null;
  try {
    const res = await fetch(PUBLIC_DATA_URL + '?t=' + Date.now(), { cache: 'no-store' });
    if (res.ok) raw = await res.json();
  } catch { /* بلا إنترنت */ }

  // 2) API بلا كاش: دايماً فالتحديث اليدوي، ولا إلا الـ raw بان قديم
  let lastSeen = '';
  try { lastSeen = localStorage.getItem(LAST_SEEN_KEY) || ''; } catch { /* ignore */ }
  // إلا كان الرابط الخام كيعرض نسخة أقدم من اللي شفنا (كاش GitHub) نطلبو من الـ API بلا كاش
  const rawOlderThanSeen = raw && raw.generatedAt && lastSeen
    && new Date(raw.generatedAt).getTime() < new Date(lastSeen).getTime();
  const needApi = preferApi || !raw || (raw.generatedAt && raw.generatedAt === lastSeen) || rawOlderThanSeen;
  if (!needApi) return raw;

  try {
    const res = await fetch(PUBLIC_DATA_API, { cache: 'no-store' });
    if (res.ok) {
      const api = decodeGithubContent(await res.json());
      if (api && (!raw || new Date(api.generatedAt) >= new Date(raw.generatedAt))) return api;
    }
  } catch { /* rate limit ولا بلا إنترنت */ }

  return raw;
}

function markSynced(ok) {
  const notice = $('#offline-notice');
  if (notice) notice.classList.toggle('hidden', ok);
}

function markSyncTime() {
  try { localStorage.setItem(LAST_SYNC_KEY, String(Date.now())); } catch { /* ignore */ }
  updateSyncLabel();
}

function updateSyncLabel() {
  const el = $('#last-sync');
  if (!el) return;
  let at = 0;
  try { at = Number(localStorage.getItem(LAST_SYNC_KEY) || 0); } catch { /* ignore */ }
  if (!at) {
    el.textContent = '';
    return;
  }
  const time = new Date(at).toLocaleTimeString('ar-DZ', { hour: '2-digit', minute: '2-digit' });
  el.textContent = 'آخر تحديث ' + time;
}

async function syncPublishedData(current, options) {
  const force = !!(options && options.force);
  try {
    const data = await fetchPublishedData(force);
    if (!data || !Array.isArray(data.artisans)) {
      markSynced(false);
      return 'failed';
    }
    const currentTime = new Date((current && (current.savedAt || current.generatedAt)) || 0).getTime();
    const newTime = new Date(data.generatedAt || 0).getTime();
    // فالتحديث اليدوي: نقبلو حتى نفس النسخة، ولكن ماشي نسخة أقدم (كاش)
    const shouldApply = force ? newTime >= currentTime : newTime > currentTime;
    if (!shouldApply) {
      markSynced(true);
      markSyncTime();
      return 'same';
    }
    const before = JSON.stringify(state.artisans);
    state.reviews = data.reviews || state.reviews;
    applyData(data.meta, data.artisans, data.cities, 'synced', data.products);
    writeCache(data.meta, data.artisans, data.cities);
    try { localStorage.setItem(LAST_SEEN_KEY, data.generatedAt); } catch { /* ignore */ }
    markSynced(true);
    markSyncTime();
    const changed = JSON.stringify(data.artisans) !== before;
    if (changed) toast('تحدّثو الحرفيين', 'success');
    return changed ? 'changed' : 'same';
  } catch {
    markSynced(false);
    return 'failed';
  }
}

// زر التحديث: يجيب الحرفيين الجدد ويحيد اللي تمسحو
async function refreshArtisans(btn) {
  if (btn) {
    btn.disabled = true;
    btn.classList.add('spinning');
  }
  try {
    // 1) إلا كان السيرفر الحي متاح (نفس الشبكة)
    try {
      const [meta, data] = await Promise.all([api('/api/meta'), api('/api/artisans')]);
      state.live = true;
      const before = JSON.stringify(state.artisans);
      state.reviews = data.reviews || state.reviews;
      applyData(meta, data.artisans, data.cities, 'live', data.products);
      writeCache(meta, data.artisans, data.cities);
      markSyncTime();
      flushOutbox();
      if (JSON.stringify(data.artisans) !== before) toast('تحدّثو الحرفيين', 'success');
      else toast('عندك آخر نسخة', 'success');
      return;
    } catch { /* ماشي متاح — نكملو بالداتا المنشورة */ }

    // 2) الداتا اللي تنشرت من لوحة التحكم
    const result = await syncPublishedData(null, { force: true });
    await syncFromCloud(offlineData());
    if (result === 'same') toast('عندك آخر نسخة', 'success');
    else if (result === 'failed') toast('ما قدرناش نجيبو التحديث. تحقق من الإنترنت.', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.classList.remove('spinning');
    }
  }
}

// هزة خفيفة فالهاتف
function haptic(ms = 6) {
  try { if (navigator.vibrate) navigator.vibrate(ms); } catch { /* ignore */ }
}

function toast(message, type = 'success', ms = 3400) {
  const wrap = $('#toast-wrap');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span aria-hidden="true">${type === 'success' ? '✅' : '⚠️'}</span><span>${esc(message)}</span>`;
  wrap.appendChild(el);
  setTimeout(() => {
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 220);
  }, ms);
}

// تأكيد صغير قبل الحذف
let confirmResolve = null;
function askConfirm(title, message, okLabel = 'حذف') {
  const t = $('#confirm-title');
  const m = $('#confirm-message');
  const ok = $('#confirm-ok');
  if (t) t.textContent = title;
  if (m) m.textContent = message;
  if (ok) ok.textContent = okLabel;
  openModal('confirm-modal');
  return new Promise((resolve) => { confirmResolve = resolve; });
}

// الخصوصية
const PRIVACY_KEY = 'bricol_privacy_ok';

function privacyTextHtml() {
  return `
    <p><strong>شنو كنجمعو:</strong></p>
    <ul>
      <li>معرّف هاتف مجهول — بلا اسم، بلا إيميل، بلا كلمة سر.</li>
      <li>الاسم والصورة اللي كتختار، والخدمة والمدينة اللي كتكتب.</li>
      <li>الرسائل والمنشورات والتفاعلات اللي كتدير.</li>
    </ul>
    <p><strong>علاش:</strong> باش توصلك الرسائل، يبانو الحرفيين، وتخدم الأخبار والدردشة.</p>
    <p><strong>ما كنديروش:</strong> ما كنبيعو حتى داتا، ما كاين حتى تتبع ولا إعلانات، وما كنجمعوش الموقع ولا جهات الاتصال ولا الكاميرا.</p>
    <p><strong>فين كتخزن:</strong> فالهاتف (محلي) وفـSupabase (السحابة).</p>
    <p><strong>حقوقك:</strong> تقدر تحذف كل داتيك من هنا بزر «حذف داتي»، ولا تبدل معلوماتك فأي وقت.</p>`;
}

function privacyOk() {
  try { return localStorage.getItem(PRIVACY_KEY) !== null; } catch { return true; }
}

// الترحيب أول تشغيل
const ONBOARD_KEY = 'bricol_onboarded';
const ONBOARD = [
  { art: '🔎', title: 'مرحبا بيك فحرفي', text: 'حوس على الحرفي اللي قريب منك، وشوف سمعتو وكفاءتو قبل ما تعيّط.' },
  { art: '📩', title: 'اطلب خدمة', text: 'عمّر طلبك، ونقترحو ليك حرفيين من بلديتك، وتواصل معاهم مباشرة.' },
  { art: '💬', title: 'تابع وتواصل', text: 'تابع الحرفيين فالأخبار، صادق أصحابك فالدردشة، وشارك أعمالك.' },
];
let onboardStep = 0;

function renderOnboarding() {
  const s = ONBOARD[onboardStep];
  if (!s) return;
  const art = $('#onboard-art');
  const title = $('#onboard-title');
  const text = $('#onboard-text');
  const dots = $('#onboard-dots');
  const next = $('#onboard-next');
  if (art) art.textContent = s.art;
  if (title) title.textContent = s.title;
  if (text) text.textContent = s.text;
  if (dots) [...dots.children].forEach((d, i) => d.classList.toggle('on', i === onboardStep));
  if (next) next.textContent = onboardStep === ONBOARD.length - 1 ? 'يلا نبداو' : 'التالي';
}

function showOnboarding() {
  onboardStep = 0;
  renderOnboarding();
  openModal('onboard-modal');
}

function finishOnboarding() {
  try { localStorage.setItem(ONBOARD_KEY, '1'); } catch { /* ignore */ }
  closeModal($('#onboard-modal'));
  if (!privacyOk()) showPrivacy(true);
  else if (!userName()) openNamePrompt();
}

function showPrivacy(force) {
  const text = $('#privacy-text');
  if (text) text.innerHTML = privacyTextHtml();
  $('#privacy-actions')?.classList.toggle('hidden', !force);
  openModal('privacy-modal');
}

async function eraseMyData() {
  const sure = await askConfirm('حذف داتي؟', 'غادي يتحيد كلشي: الاسم، الصورة، الرسائل، المنشورات والتفاعلات. ما تقدرش ترجع.', 'حذف نهائي');
  if (!sure) return;
  try {
    await cloudRpc('erase_my_data', { p_device: deviceId() });
  } catch { /* السحابة ما مفعّلة */ }
  try {
    Object.keys(localStorage).filter((k) => k.startsWith('bricol_')).forEach((k) => localStorage.removeItem(k));
  } catch { /* ignore */ }
  toast('تحيدت داتيك', 'success', 3000);
  setTimeout(() => location.reload(), 1300);
}

function telHref(phone) {
  return 'tel:' + String(phone).replace(/[^\d+]/g, '');
}

function waHref(phone) {
  let digits = String(phone).replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  // أرقام الجزائر: 05/06/07XXXXXXXX -> 213XXXXXXXXX
  else if (digits.startsWith('0') && digits.length === 10) digits = '213' + digits.slice(1);
  return 'https://wa.me/' + digits;
}

function initials(name) {
  const parts = String(name).trim().split(/\s+/);
  return (parts[0]?.[0] || '؟') + (parts[1]?.[0] || '');
}

function palette(name) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return 'pal-' + (h % 8);
}

// الاسم اللي كيختار المستخدم (بلا إيميل) + معرّف الهاتف (ما كيبانش)
function userName() {
  try { return localStorage.getItem(USER_NAME_KEY) || ''; } catch { return ''; }
}

function setUserName(name) {
  try { localStorage.setItem(USER_NAME_KEY, name); } catch { /* ignore */ }
}

function deviceId() {
  try {
    if (window.AndroidBridge && window.AndroidBridge.getDeviceId) {
      const native = window.AndroidBridge.getDeviceId();
      if (native) return 'android-' + native;
    }
  } catch { /* ignore */ }
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = 'web-' + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(16).slice(2));
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return 'web-unknown';
  }
}

// تقييمي أنا: واحد لكل حرفي، قابل للحذف فـ 5 دقايق
function myRatings() {
  try { return JSON.parse(localStorage.getItem(MY_RATINGS_KEY) || '{}'); } catch { return {}; }
}

function myRatingFor(artisanId) {
  return myRatings()[artisanId] || null;
}

function saveMyRating(artisanId, data) {
  const all = myRatings();
  all[artisanId] = data;
  try { localStorage.setItem(MY_RATINGS_KEY, JSON.stringify(all)); } catch { /* ignore */ }
}

function removeMyRating(artisanId) {
  const all = myRatings();
  delete all[artisanId];
  try { localStorage.setItem(MY_RATINGS_KEY, JSON.stringify(all)); } catch { /* ignore */ }
}

function starsHtml(rating) {
  const pct = Math.max(0, Math.min(100, (Number(rating) || 0) / 5 * 100));
  return `<span class="stars" style="--pct:${pct}%" role="img" aria-label="${esc(rating)} من 5"><i></i></span>`;
}

// تقييمات المستخدمين فبروفيل الحرفي (بحال Google Play)
function reviewsHtml(a) {
  const list = (state.reviews || []).filter((r) => r.artisan_id === a.id).slice(0, 6);
  const header = `<div class="reviews-summary">
      <strong>${Number(a.reputation).toFixed(1)}</strong>
      ${starsHtml(a.reputation)}
      <span>(${a.reviews} تقييم)</span>
    </div>`;
  if (!list.length) {
    return `<div class="reviews-box">${header}<p class="reviews-empty">ما كاين حتى تقييم بعد.</p></div>`;
  }
  return `<div class="reviews-box">
    ${header}
    ${list.map((r) => `
      <div class="review-row">
        <span class="review-avatar" aria-hidden="true">${esc(initials(r.user_name || '؟'))}</span>
        <div class="review-body">
          <div class="review-head">
            <strong>${esc(r.user_name || 'مستخدم')}</strong>
            <small>${relTime(r.created_at)}</small>
          </div>
          <span class="stars-row">${starsHtml(r.rating)}</span>
          ${r.comment ? `<p>${esc(r.comment)}</p>` : ''}
        </div>
      </div>`).join('')}
  </div>`;
}

function emojiFor(label) {
  return state.specialties.find((s) => s.label === label)?.emoji || '🛠️';
}

// تطبيع النص العربي باش البحث يلقى: التشكيل، أ/إ/آ = ا، ة = ه، ى = ي...
function normalizeText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

function catIcon(label) {
  const s = state.specialties.find((x) => x.label === label);
  if (s && s.icon) return `<img class="cat-img sm" src="${esc(s.icon)}" alt="" loading="lazy">`;
  return s ? s.emoji : '🛠️';
}

// أيقونات الامتيازات بنفس هوية أيقونات التخصصات
const BADGE_ICONS = {
  trusted: 'assets/icons/badges/trusted.svg',
  top_rated: 'assets/icons/badges/top_rated.svg',
  fast: 'assets/icons/badges/fast.svg',
  professional: 'assets/icons/badges/professional.svg',
  loyal: 'assets/icons/badges/loyal.svg',
  quality: 'assets/icons/badges/quality.svg',
};

function badgeImg(key, badge) {
  const src = (badge && badge.icon) || BADGE_ICONS[key];
  return src ? `<img class="badge-img" src="${esc(src)}" alt="" loading="lazy">` : '';
}

function lockImg() {
  return '<img class="badge-img lock-img" src="assets/icons/badges/lock.svg" alt="" loading="lazy">';
}

// شنو خاص باش تربح كل امتياز + تقدّم محسوب من داتا الحرفي
const BADGE_HINTS = {
  trusted: { hint: 'اطلب التوثيق من إدارة حرفي.' },
  top_rated: { hint: 'وصل لمعدل 4.5 على الأقل مع 5 تقييمات.' },
  fast: { hint: 'رد بسرعة على 10 طلبات خدمة.' },
  professional: { hint: 'انشر 3 صور لأعمالك.' },
  loyal: { hint: 'كن نشط فالتطبيق 7 أيام متتالية.' },
  quality: { hint: 'حافظ على رضا 90% على الأقل.' },
};

function badgeProgress(key, ctx) {
  if (key === 'top_rated') return Math.min(ctx.reviews, 5) + '/5';
  if (key === 'professional') return Math.min(ctx.works, 3) + '/3';
  if (key === 'quality') return ctx.satisfied + '%';
  return '';
}

// صورة افتراضية للحرفي المسجل (ثابتة حسب المعرّف) إلا ما اختارش وحدة
function defaultArtisanAvatar(a) {
  const key = String((a && (a.id || a.name)) || '');
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return AVATARS.length ? AVATARS[h % AVATARS.length] : '';
}

// صورة الحرفي = اللي اختارها فطلبو، ولا صورة افتراضية من المجموعة
function artisanAvatar(a, extra = '') {
  const photo = (a && a.avatar) || defaultArtisanAvatar(a);
  if (photo) {
    return `<span class="avatar avatar-photo ${extra}" aria-hidden="true"><img src="${esc(photo)}" alt="" loading="lazy"></span>`;
  }
  const s = state.specialties.find((x) => x.label === a.specialty);
  if (s && s.icon) {
    return `<span class="avatar avatar-cat ${extra}" aria-hidden="true"><img src="${esc(s.icon)}" alt="" loading="lazy"></span>`;
  }
  return `<span class="avatar ${palette(a.name)} ${extra}" aria-hidden="true">${esc(initials(a.name))}</span>`;
}

function statusHtml(status) {
  if (status === 'busy') return '<span class="status busy"><span class="dot"></span> مشغول دروك</span>';
  return '<span class="status available"><span class="dot"></span> متاح دروك</span>';
}

// ---------------------------------------------------------------------------
// أيقونات الواجهة — مجموعة موحدة: خط 24×24، سماكة 2، أطراف مدورة
// ---------------------------------------------------------------------------
const STROKE_ICONS = {
  pin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M3 12h18"/>',
  gauge: '<path d="M4.5 17a9 9 0 1 1 15 0"/><path d="m12 13.5 4-4"/><circle cx="12" cy="14" r="1.5"/>',
  star: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="m19 6-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.4 2.1L8.1 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.6 2Z"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
};

const FILL_ICONS = {
  whatsapp: '<path d="M17.5 14.4c-.3-.2-1.7-.9-2-1-.3-.1-.5-.1-.7.2s-.7 1-.9 1.2c-.2.2-.3.2-.6.1-.3-.2-1.3-.5-2.4-1.5-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.5-.5.3-.5c.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.2.2 2.1 3.2 5.1 4.5.7.3 1.3.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.7-.7 2-1.4.2-.7.2-1.3.2-1.4-.1-.2-.3-.2-.6-.4ZM12 2a10 10 0 0 0-8.6 15L2 22l5.2-1.4A10 10 0 1 0 12 2Z"/>',
};

function uiIcon(name, size = 16, extraClass = '') {
  const filled = FILL_ICONS[name];
  const body = filled || STROKE_ICONS[name];
  if (!body) return '';
  const attrs = filled
    ? 'fill="currentColor"'
    : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
  return `<svg class="ui-ic${extraClass ? ' ' + extraClass : ''}" viewBox="0 0 24 24" width="${size}" height="${size}" ${attrs} aria-hidden="true">${body}</svg>`;
}

const verifiedSvg = `<svg class="verified-badge" viewBox="0 0 24 24" width="16" height="16" fill="currentColor" role="img" aria-label="موثق"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="3.8" r="3"/><circle cx="18.2" cy="5.8" r="3"/><circle cx="20.2" cy="12" r="3"/><circle cx="18.2" cy="18.2" r="3"/><circle cx="12" cy="20.2" r="3"/><circle cx="5.8" cy="18.2" r="3"/><circle cx="3.8" cy="12" r="3"/><circle cx="5.8" cy="5.8" r="3"/><path d="m7.8 12.4 2.7 2.7 5.7-6" fill="none" stroke="#fff" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

// ---------------------------------------------------------------------------
// النوافذ
// ---------------------------------------------------------------------------
function openModal(id) {
  const modal = document.getElementById(id);
  if (!modal) return;
  modal.classList.add('open');
  document.body.style.overflow = 'hidden';
  const focusable = modal.querySelector('input, select, textarea, button, a[href]');
  if (focusable) setTimeout(() => focusable.focus({ preventScroll: true }), 60);
}

function closeModal(modal) {
  if (!modal) return;
  modal.classList.remove('open');
  if (!document.querySelector('.modal.open')) document.body.style.overflow = '';
}

document.addEventListener('click', (e) => {
  const closer = e.target.closest('[data-close]');
  if (closer) closeModal(closer.closest('.modal'));
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const open = $$('.modal.open').pop();
    if (open) closeModal(open);
  }
});

// ---------------------------------------------------------------------------
// الشاشات (فالتليفون): الرئيسية / الخدمات / الحرفيين / الطلبات
// ---------------------------------------------------------------------------
function setScreen(name) {
  state.screen = name;
  document.body.dataset.view = name;
  $$('[data-screen]').forEach((el) => el.classList.toggle('screen-active', el.dataset.screen === name));
  $$('.bottom-nav [data-tab]').forEach((el) => el.classList.toggle('active', el.dataset.tab === name));
  try { history.replaceState(null, '', '#' + name); } catch { /* ignore */ }
  if (isMobile()) window.scrollTo({ top: 0, behavior: 'smooth' });
  if (name === 'request') renderJoin();
  if (name === 'store') renderStore();
  if (name === 'friends') loadFriends();
  if (name === 'news') loadNews();
  scheduleFit();
}

function renderPending() {
  const el = $('#pending-list');
  if (!el) return;
  const items = readOutbox().filter((i) => i.type === 'request');
  el.innerHTML = items.length
    ? `<h3 class="pending-title">طلباتك المعلقة (${items.length})</h3>` + items.map((i) => `
      <div class="pending-item">
        <span>${esc(String(i.payload.message || '').slice(0, 70))}</span>
        <small>راح يتبعث ملي يرجع الإنترنت</small>
      </div>`).join('')
    : '<p class="pending-empty">ما عندك حتى طلب معلق.</p>';
}

// إحصائيات بروفيل الحرفي
async function loadArtisanStats(id) {
  try {
    const rows = await cloudRpc('artisan_stats', { p_device: deviceId(), p_artisan: id });
    const s = Array.isArray(rows) ? rows[0] : rows;
    if (!s) return;
    const set = (sel, v) => { const el = document.querySelector(sel); if (el) el.textContent = v; };
    set(`[data-followers="${id}"]`, s.followers);
    set(`[data-posts="${id}"]`, s.posts);
    set(`[data-total-likes="${id}"]`, s.likes);
    set(`[data-total-views="${id}"]`, s.views);
    const btn = $('#profile-follow-btn');
    if (btn) {
      btn.classList.toggle('on', !!s.following);
      const label = btn.querySelector('[data-follow-label]');
      if (label) label.textContent = s.following ? 'متابع ✓' : 'متابعة';
    }
  } catch { /* ignore */ }
}

async function toggleProfileFollow() {
  const btn = $('#profile-follow-btn');
  if (!btn) return;
  const id = btn.dataset.follow;
  try {
    const rows = await cloudRpc('follow_toggle', { p_device: deviceId(), p_artisan: id });
    const row = Array.isArray(rows) ? rows[0] : rows;
    if (!row) return;
    btn.classList.toggle('on', !!row.following);
    const label = btn.querySelector('[data-follow-label]');
    if (label) label.textContent = row.following ? 'متابع ✓' : 'متابعة';
    const el = document.querySelector(`[data-followers="${id}"]`);
    if (el) el.textContent = row.followers;
  } catch { toast('وقع مشكل', 'error'); }
}

// نوديك مباشرة لمنشور معيّن من الإشعار
async function openPost(id) {
  if (!id) return;
  const find = () => document.querySelector(`.post-card[data-post="${id}"]`);
  // نسنو أي تحميل جاري قبل ما نحكمو
  for (let i = 0; i < 20 && !find() && newsState.loading; i++) await new Promise((r) => setTimeout(r, 150));
  if (!find()) await loadNews(true);
  for (let i = 0; i < 20 && !find() && newsState.loading; i++) await new Promise((r) => setTimeout(r, 150));
  const card = find();
  if (!card) return toast('المنشور ما بقاش موجود', 'error');
  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  card.classList.add('post-highlight');
  setTimeout(() => card.classList.remove('post-highlight'), 2400);
}

// سجل الطلبات اللي بعثها المستخدم من هاد الهاتف
function renderMyRequests() {
  const box = $('#my-requests');
  if (!box) return;
  const rows = myRequests();
  if (!rows.length) {
    box.innerHTML = '';
    return;
  }
  box.innerHTML = `
    <div class="myreq-card">
      <div class="myreq-head">
        <h3>طلباتي</h3>
        <span>${rows.length}</span>
      </div>
      ${rows.map((r) => `
        <div class="myreq-row">
          <span class="myreq-ico" aria-hidden="true">${emojiFor(r.specialty)}</span>
          <span class="myreq-body">
            <strong>${esc(r.specialty || 'طلب خدمة')}</strong>
            <small>${esc(r.city || '')}${r.city ? ' · ' : ''}${relTime(new Date(r.at || Date.now()).toISOString())}</small>
          </span>
          <span class="myreq-state ${r.status === 'pending' ? 'pending' : 'sent'}">${r.status === 'pending' ? 'راه يتبعث' : 'تبعث'}</span>
        </div>`).join('')}
    </div>`;
}

// ---------------------------------------------------------------------------
// الإشعارات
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

async function collectNotifications() {
  const list = [];
  const app = myApplication();
  if (app) {
    const st = app.status === 'approved'
      ? { ico: '✅', title: 'طلبك تقبل', text: 'ولّيت حرفي معانا. البروفيل ديالك جاهز.' }
      : app.status === 'rejected'
        ? { ico: '⚠️', title: 'طلبك ما تقبلش', text: 'تقدر تعاود ترسلو بمعلومات أحسن من شاشة «حرفي».' }
        : { ico: '⏳', title: 'طلبك قيد المراجعة', text: 'الإدارة كتراجع طلب التسجيل ديالك.' };
    list.push({ ...st, actions: [{ act: 'request', label: 'شوف الطلب' }] });
  }
  const pending = readOutbox().filter((i) => i.type === 'request').length;
  if (pending) {
    list.push({ ico: '📤', title: 'طلبات معلقة', text: `عندك ${pending} طلب خدمة ما تبعثش مازال.`, actions: [{ act: 'request', label: 'شوفهم' }] });
  }
  const bridge = window.AndroidBridge;
  if (bridge && bridge.getAppVersion) {
    try {
      const current = bridge.getAppVersion();
      const res = await fetch(PUBLIC_VERSION_URL + '?t=' + Date.now(), { cache: 'no-store' });
      const info = res.ok ? await res.json() : null;
      if (info && cmpVersion(info.apkVersion || info.version, current) > 0) {
        let apkUrl = info.apkUrl || '';
        if (apkUrl && !/^https?:\/\//i.test(apkUrl)) apkUrl = PUBLIC_BASE + apkUrl;
        list.push({
          ico: '⬆️',
          title: `تحديث جديد v${info.apkVersion || info.version}`,
          text: info.notes || 'نسخة جديدة من التطبيق واجدة.',
          actions: [{ act: 'update', label: 'حمّل التحديث', apkUrl }],
        });
      }
    } catch { /* بلا إنترنت */ }
  }
  // إشعارات الأخبار: متابعة / إعجاب / تعليق / منشور جديد / منتج جديد
  try {
    const rows = await cloudRpc('my_notifications', { p_device: deviceId() });
    const map = {
      follow: { ico: '👤', title: 'متابع جديد', text: (n) => `${n.actor_name || 'واحد'} بدا كيتابعك`, action: 'news' },
      like: { ico: '❤️', title: 'إعجاب جديد', text: (n) => `${n.actor_name || 'واحد'} عجبو منشورك`, action: 'news' },
      comment: { ico: '💬', title: 'تعليق جديد', text: (n) => `${n.actor_name || 'واحد'} علّق: ${n.body || ''}`, action: 'news' },
      post: { ico: '📰', title: 'منشور جديد', text: (n) => `${n.actor_name || 'حرفي'} نشر منشور جديد`, action: 'news' },
      product: { ico: '🛍️', title: 'جديد فالمتجر', text: (n) => `${n.actor_name || 'حرفي'} زاد منتج فالمتجر`, action: 'store' },
      request: { ico: '📩', title: 'طلب خدمة جديد', text: (n) => `${n.actor_name || 'واحد'} بعث طلب: ${n.body || ''}`, action: 'request' },
    };
    (Array.isArray(rows) ? rows : []).filter((n) => !n.seen).slice(0, 6).forEach((n) => {
      const m = map[n.kind] || { ico: '🔔', title: 'إشعار', text: () => n.body || '', action: 'news' };
      list.push({ ico: m.ico, title: m.title, text: m.text(n), actions: [{ act: m.action, label: m.action === 'store' ? 'شوف المتجر' : 'عرض', post: n.post_id || '' }] });
    });
  } catch { /* ignore */ }
  return list;
}

function updateNotifDot(count) {
  const el = $('#notif-count');
  if (!el) return;
  const n = Number(count) || 0;
  el.textContent = n > 9 ? '9+' : String(n);
  el.classList.toggle('hidden', !n);
}

async function cloudNotifCount() {
  try {
    const rows = await cloudRpc('my_notifications', { p_device: deviceId() });
    return (Array.isArray(rows) ? rows : []).filter((n) => !n.seen).length;
  } catch { return 0; }
}

// أرقام الهيدر: إشعارات / رسائل غير مقروءة / طلبات صداقة
async function refreshHeaderCounts() {
  const set = (sel, n) => {
    const el = $(sel);
    if (!el) return;
    n = Number(n) || 0;
    el.textContent = n > 9 ? '9+' : String(n);
    el.classList.toggle('hidden', !n);
  };
  updateNotifDot(await cloudNotifCount());
  try {
    const friends = await cloudRpc('my_friends', { p_device: deviceId() });
    set('#chat-count', (Array.isArray(friends) ? friends : []).reduce((s, fr) => s + (Number(fr.unread) || 0), 0));
  } catch { /* ignore */ }
  try {
    const n = await cloudRpc('friend_request_badge', { p_device: deviceId() });
    set('#friends-count', n);
  } catch { /* ignore */ }
}

async function openNotifications() {
  const box = $('#notif-list');
  if (!box) return;
  box.innerHTML = '<p class="notif-empty">راه يتحقق...</p>';
  openModal('notif-modal');
  const list = await collectNotifications();
  updateNotifDot(0);
  cloudRpc('notifications_mark_read', { p_device: deviceId() }).catch(() => {});
  box.innerHTML = list.length
    ? list.map((n) => `
      <div class="notif-item">
        <span class="notif-ico" aria-hidden="true">${n.ico}</span>
        <span class="notif-body">
          <strong>${esc(n.title)}</strong>
          <p>${esc(n.text)}</p>
          <span class="notif-acts">${(n.actions || []).map((a) => `<button class="notif-act ${a.cls || ''}" type="button" data-notif="${esc(a.act)}"${a.id ? ` data-id="${esc(a.id)}"` : ''}${a.post ? ` data-post="${esc(a.post)}"` : ''}${a.apkUrl ? ` data-apk="${esc(a.apkUrl)}"` : ''}>${esc(a.label)}</button>`).join('')}</span>
        </span>
      </div>`).join('')
    : '<div class="notif-empty"><span>🔔</span>ما عندك حتى إشعار جديد.</div>';
}

async function refreshNotifDot() {
  try {
    updateNotifDot(await cloudNotifCount());
  } catch { /* ignore */ }
}

// تنبيه إلا السحابة مازال ما فيها الدوال الجديدة
async function checkCloudSchema() {
  try {
    if (sessionStorage.getItem('bricol_schema_warned') === 'off') return;
  } catch { /* ignore */ }
  try {
    await cloudRpc('react_message', { p_device: '__check__', p_id: '00000000-0000-4000-8000-000000000000', p_reaction: 'like' });
  } catch (err) {
    if (/ 404\b/.test(String(err.message))) $('#schema-banner')?.classList.remove('hidden');
  }
}

// بلا إنترنت؟
function updateOnlineState() {
  $('#offline-banner')?.classList.toggle('hidden', !!navigator.onLine);
}

// تحديث التطبيق: بانر واضح فوق + إشعار
let appUpdateInfo = null;
async function checkAppUpdate() {
  const bridge = window.AndroidBridge;
  if (!bridge || !bridge.getAppVersion) return;
  try {
    const current = bridge.getAppVersion();
    const res = await fetch(PUBLIC_VERSION_URL + '?t=' + Date.now(), { cache: 'no-store' });
    const info = res.ok ? await res.json() : null;
    if (!info || cmpVersion(info.apkVersion || info.version, current) <= 0) return;
    let apkUrl = info.apkUrl || '';
    if (apkUrl && !/^https?:\/\//i.test(apkUrl)) apkUrl = PUBLIC_BASE + apkUrl;
    appUpdateInfo = { version: info.apkVersion || info.version, apkUrl };
    let off = '';
    try { off = sessionStorage.getItem('bricol_update_off') || ''; } catch { /* ignore */ }
    if (off !== String(appUpdateInfo.version)) {
      $('#update-banner')?.classList.remove('hidden');
      const ver = $('#update-banner-ver');
      if (ver) ver.textContent = 'v' + appUpdateInfo.version;
    }
    updateNotifDot((await cloudNotifCount()) + 1);
  } catch { /* بلا إنترنت */ }
}


// ---------------------------------------------------------------------------
// الأصدقاء والدردشة
// ---------------------------------------------------------------------------
let friendsChat = null;
let friendsTimer = null;
let chatOnlineTimer = null;

function friendPhoto(row) {
  const avatar = row && row.avatar ? row.avatar : '';
  if (avatar) return `<span class="avatar avatar-photo friend-avatar" aria-hidden="true"><img src="${esc(avatar)}" alt="" loading="lazy"></span>`;
  if (row && row.specialty) return `<span class="avatar avatar-cat friend-avatar" aria-hidden="true">${catIcon(row.specialty)}</span>`;
  return `<span class="avatar friend-avatar ${palette((row && row.name) || '؟')}" aria-hidden="true">${esc(initials((row && row.name) || '؟'))}</span>`;
}

function renderFriendRequests(rows) {
  const box = $('#friend-requests');
  if (!box) return;
  box.innerHTML = rows.length ? `
    <h3 class="friends-sub">طلبات الصداقة (${rows.length})</h3>
    ${rows.map((r) => {
      const outgoing = r.direction === 'out';
      return `
      <div class="friend-req">
        ${friendPhoto(r)}
        <span class="friend-req-body">
          <strong>${esc(r.name || 'مستخدم')} ${verifiedOf(r.from_ref)}</strong>
          <small>${outgoing ? 'طلب مرسل — في الانتظار' : (r.specialty ? esc(r.specialty) + ' · ' : '') + 'بغا يتصادق معاك'}</small>
        </span>
        <span class="friend-req-actions">
          ${outgoing
            ? `<button class="fr-btn no" type="button" data-fr-cancel="${esc(r.from_ref)}" aria-label="إلغاء الطلب">✕</button>`
            : `<button class="fr-btn ok" type="button" data-fr-accept="${esc(r.id)}" aria-label="قبول">✓</button>
               <button class="fr-btn no" type="button" data-fr-decline="${esc(r.id)}" aria-label="رفض">✕</button>`}
        </span>
      </div>`;
    }).join('')}` : '';
}

function renderFriendsList(rows) {
  const box = $('#friends-list');
  if (!box) return;
  box.innerHTML = rows.length ? `
    <h3 class="friends-sub">أصدقاؤك (${rows.length})</h3>
    ${rows.map((fr) => `
      <div class="friend-row">
        <button class="friend-main" type="button" data-chat="${esc(fr.friend_ref)}" data-name="${esc(fr.name || '')}" data-avatar="${esc(fr.avatar || '')}" data-specialty="${esc(fr.specialty || '')}" data-kind="${esc(fr.kind || '')}">
          <span class="avatar-wrap">${friendPhoto(fr)}${fr.online ? '<span class="online-dot" title="متصل دابا"></span>' : ''}</span>
          <span class="friend-row-body">
            <strong>${esc(fr.name || 'صديق')} ${verifiedOf(fr.friend_ref)}${fr.unread ? ` <span class="friend-unread">${fr.unread}</span>` : ''}</strong>
            <small>${esc(fr.last_message || fr.specialty || 'صديق جديد')}</small>
          </span>
          <span class="friend-row-time">${fr.last_at ? relTime(fr.last_at) : ''}</span>
        </button>
        <span class="friend-row-acts">
          <button class="friend-act" type="button" data-remove-ref="${esc(fr.friend_ref)}" aria-label="حذف الصديق" title="حذف الصديق">✕</button>
          <button class="friend-act" type="button" data-block-ref="${esc(fr.friend_ref)}" aria-label="حظر" title="حظر">⛔</button>
        </span>
      </div>`).join('')}`
    : '<p class="friends-note">ما عندك حتى صديق بعد. شارك الكود ديالك ولا اكتب كود صاحبك فوق.</p>';
}

let friendsProfile = { code: '', kind: '', city: '' };

async function loadFriends() {
  const codeEl = $('#friend-code');
  const listEl = $('#friends-list');
  if (!codeEl || !listEl) return;
  listEl.innerHTML = '<p class="friends-note">راه يجيب...</p>';
  try {
    const reg = await cloudRpc('friend_register', { p_device: deviceId(), p_name: userName() || 'مستخدم', p_avatar: (userAvatar() && userAvatar().src) || '' });
    const regRow = Array.isArray(reg) ? reg[0] : reg;
    friendsProfile = { code: (regRow && regRow.code) || '', kind: (regRow && regRow.kind) || '', city: (regRow && regRow.city) || '' };
    codeEl.textContent = friendsProfile.code || '—';
    renderFriendPlace();
    loadFriendSuggestions();
    const [friends, requests] = await Promise.all([
      cloudRpc('my_friends', { p_device: deviceId() }),
      cloudRpc('my_friend_requests', { p_device: deviceId() }),
    ]);
    renderFriendRequests(Array.isArray(requests) ? requests : []);
    renderFriendsList(Array.isArray(friends) ? friends : []);
  } catch (err) {
    codeEl.textContent = '—';
    listEl.innerHTML = '<p class="friends-note">ما قدرناش نحمّلو الأصدقاء. تحقق من الإنترنت.</p>';
  }
}

// بلاصة المستخدم (لاقتراحات الصداقة)
function myPlaceCity() {
  const app = myApplication();
  const me = app && app.status === 'approved' ? findMyArtisan(app) : null;
  if (me && me.city) return me.city;
  return friendsProfile.city || '';
}

function dairaOfCommune(commune) {
  for (const w of state.wilayas || []) {
    for (const da of w.dairas || []) {
      if (da.communes.includes(commune)) return { wilaya: w, daira: da };
    }
  }
  return null;
}

function renderFriendPlace() {
  const el = $('#friend-place-value');
  if (el) el.textContent = myPlaceCity() || 'ما محددةش';
  // الحرفي بلاصتو من بروفيلو
  $('#friend-place-btn')?.classList.toggle('hidden', friendsProfile.kind === 'artisan');
}

function placeScope(city) {
  const mine = dairaOfCommune(myPlaceCity());
  const other = dairaOfCommune(city);
  if (!mine || !other) return '';
  if (city === myPlaceCity()) return 'نفس البلدية';
  if (mine.daira.name === other.daira.name) return 'نفس الدائرة';
  if (mine.wilaya.name === other.wilaya.name) return 'نفس الولاية';
  return '';
}

async function loadFriendSuggestions() {
  const box = $('#friend-suggestions');
  if (!box) return;
  const city = myPlaceCity();
  const here = city ? dairaOfCommune(city) : null;
  if (!here) {
    box.innerHTML = '';
    return;
  }
  const wilayaCommunes = here.wilaya.dairas.reduce((acc, da) => acc.concat(da.communes), []);
  box.innerHTML = '<p class="friends-note">راه يقترح ليك...</p>';
  try {
    const rows = await cloudRpc('friend_suggestions', {
      p_device: deviceId(),
      p_commune: city,
      p_daira: here.daira.communes,
      p_wilaya: wilayaCommunes,
    });
    renderFriendSuggestions(Array.isArray(rows) ? rows : []);
  } catch {
    box.innerHTML = '';
  }
}

function renderFriendSuggestions(rows) {
  const box = $('#friend-suggestions');
  if (!box) return;
  box.innerHTML = rows.length ? `
    <h3 class="friends-sub">اقتراحات ليك <span class="suggest-scope">حسب بلاصتك</span></h3>
    ${rows.map((r) => `
      <div class="suggest-row">
        ${friendPhoto(r)}
        <span class="suggest-body">
          <strong>${esc(r.name || 'واحد')} ${verifiedOf(r.ref)}</strong>
          <small>${esc(r.specialty || '')}${r.specialty && r.city ? ' · ' : ''}${esc(r.city || '')}${placeScope(r.city) ? ' · ' + esc(placeScope(r.city)) : ''}</small>
        </span>
        <button class="suggest-add" type="button" data-add-ref="${esc(r.ref)}">+ صداقة</button>
      </div>`).join('')}` : '';
}

async function savePlace() {
  const city = $('#friend-place-city .cascade-value')?.value || '';
  if (!city) return toast('اختار البلدية', 'error');
  try {
    await cloudRpc('set_my_place', { p_device: deviceId(), p_city: city });
    friendsProfile.city = city;
    $('#friend-place-picker')?.classList.add('hidden');
    renderFriendPlace();
    loadFriendSuggestions();
    toast('تسجلت بلاصتك ✅', 'success');
  } catch {
    toast('ما قدرناش نحفظو البلاصة', 'error');
  }
}

async function addSuggestedFriend(ref) {
  try {
    const result = await cloudRpc('send_friend_request_ref', { p_device: deviceId(), p_ref: ref });
    const msg = result === 'sent' ? 'تبعثت طلب الصداقة ✅'
      : result === 'mixed' ? 'الصداقة غير بين نفس النوع'
        : result === 'already' ? 'كاين طلب من قبل' : 'وقع مشكل';
    toast(msg, result === 'sent' ? 'success' : 'error', 3500);
    if (result === 'sent') loadFriends();
  } catch { toast('ما قدرناش نبعثو الطلب', 'error'); }
}

async function addFriend(code) {
  const value = String(code || '').trim();
  if (!value) return toast('اكتب كود الصديق', 'error');
  try {
    const result = await cloudRpc('send_friend_request', { p_device: deviceId(), p_code: value });
    const map = {
      sent: ['تبعثت طلب الصداقة ✅', 'success'],
      already: ['كاين طلب ولا صداقة من قبل', 'error'],
      not_found: ['ما لقيناش هاد الكود', 'error'],
      mixed: ['الصداقة غير بين حرفي وحرفي، ولا بين مستخدم ومستخدم', 'error'],
      self: ['هاد الكود ديالك نتا', 'error'],
    };
    const entry = map[result] || ['وقع مشكل، عاود', 'error'];
    toast(entry[0], entry[1], 4500);
    if (result === 'sent') {
      const input = $('#friend-code-input');
      if (input) input.value = '';
      loadFriends();
    }
  } catch { toast('ما قدرناش نبعثو الطلب', 'error'); }
}

async function respondFriend(id, accept) {
  try {
    const ok = await cloudRpc('respond_friend_request', { p_device: deviceId(), p_id: id, p_accept: accept });
    if (!ok) return toast('الطلب ما بقاش موجود', 'error');
    toast(accept ? 'ولّى صديقك ✅' : 'ترفض الطلب', accept ? 'success' : 'info');
    loadFriends();
  } catch { toast('وقع مشكل، عاود', 'error'); }
}

async function cancelFriendRequest(ref) {
  try {
    await cloudRpc('cancel_friend_request', { p_device: deviceId(), p_ref: ref });
    toast('تلغى الطلب', 'success', 2000);
    loadFriends();
  } catch { toast('وقع مشكل', 'error'); }
}

// واش هاد الواحد متصل دابا؟
async function checkOnline(ref) {
  if (!ref) return false;
  try {
    return !!(await cloudRpc('friend_online', { p_ref: ref }));
  } catch { return false; }
}

function chatTime(iso) {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return String(dt.getHours()).padStart(2, '0') + ':' + String(dt.getMinutes()).padStart(2, '0');
}

const MSG_REACTIONS = { love: '❤️', like: '👍', haha: '😂', wow: '😮', sad: '😢' };

function reactionChips(text) {
  return String(text || '').split(',').filter(Boolean).map((part) => {
    const [r, c] = part.split(':');
    return `<i>${MSG_REACTIONS[r] || '❤️'}${Number(c) > 1 ? ' ' + c : ''}</i>`;
  }).join('');
}

// شريط التفاعلات على رسالة
function showMsgReactions(bubble) {
  document.querySelectorAll('.msg-react-bar').forEach((b) => b.remove());
  const id = bubble.dataset.msg;
  if (!id) return;
  const bar = document.createElement('span');
  bar.className = 'msg-react-bar';
  bar.innerHTML = Object.entries(MSG_REACTIONS).map(([k, emoji]) => `<button type="button" data-msg-react="${k}" data-msg-id="${id}">${emoji}</button>`).join('');
  bubble.appendChild(bar);
  setTimeout(() => bar.remove(), 6000);
}

function chatBubbleHtml(m) {
  const meta = `<span class="chat-meta">${chatTime(m.created_at)}${m.mine ? `<span class="chat-ticks ${m.read_at ? 'read' : ''}" title="${m.read_at ? 'تمت المشاهدة' : 'تم الإرسال'}">${m.read_at ? '✓✓' : '✓'}</span>` : ''}${m.mine && m.id ? `<button class="chat-del" type="button" data-del-msg="${esc(m.id)}" aria-label="حذف الرسالة">✕</button>` : ''}</span>`;
  const rx = m.reactions ? `<span class="msg-reactions">${reactionChips(m.reactions)}</span>` : '';
  if (m.type === 'image' || (m.image_url && !m.body)) {
    const media = m.image_url
      ? `<img src="${esc(m.image_url)}" alt="" loading="lazy">`
      : '<span class="chat-img-broken">ما وصلاتش الصورة</span>';
    return `<div class="chat-bubble ${m.mine ? 'mine' : 'theirs'} chat-img" data-msg="${esc(m.id || '')}">${media}${meta}${rx}</div>`;
  }
  if (m.type === 'post' && m.post_id) {
    return `<div class="chat-bubble ${m.mine ? 'mine' : 'theirs'} chat-post" data-msg="${esc(m.id || '')}" data-open-post="${esc(m.post_id)}" role="button" tabindex="0">
      <span class="cp-head">📰 ${esc(m.post_author || 'حرفي')}</span>
      ${m.post_image ? `<img src="${esc(m.post_image)}" alt="" loading="lazy">` : ''}
      ${m.post_body ? `<p>${esc(String(m.post_body).slice(0, 120))}</p>` : ''}
      ${meta}${rx}
    </div>`;
  }
  return `<div class="chat-bubble ${m.mine ? 'mine' : 'theirs'}" data-msg="${esc(m.id || '')}">${m.body ? `<p>${esc(m.body)}</p>` : '<p class="chat-empty-msg">📎 مرفق قديم ما بانش</p>'}${meta}${rx}</div>`;
}

async function loadChat(scroll) {
  if (!friendsChat) return;
  // ما نعاودوش نرسم والحوار ديال التفاعلات مفتوح (باش ما يختفيش)
  if (document.querySelector('.msg-react-bar')) return;
  const body = $('#chat-body');
  const prev = body ? body.scrollTop : 0;
  const atBottom = body ? body.scrollHeight - body.scrollTop - body.clientHeight < 40 : true;
  try {
    const rows = await cloudRpc('friend_messages', { p_device: deviceId(), p_with: friendsChat.ref, p_limit: 100 });
    const list = (Array.isArray(rows) ? rows : []).slice().reverse();
    if (!body) return;
    const html = list.length
      ? (() => {
          let lastDay = '';
          return list.map((m) => {
            const day = dayLabel(m.created_at);
            let sep = '';
            if (day && day !== lastDay) {
              sep = `<div class="chat-day"><span>${esc(day)}</span></div>`;
              lastDay = day;
            }
            return sep + chatBubbleHtml(m);
          }).join('');
        })()
      : '<div class="chat-empty"><span>💬</span><p>ما كاين حتى رسالة. بدا الدردشة</p></div>';
    // ما نعاودوش نرسم إلا تبدل شي حاجة (بلا وميض)
    if (body.innerHTML === html) return;
    body.innerHTML = html;
    body.scrollTop = (scroll || atBottom) ? body.scrollHeight : prev;
  } catch {
    if (body && !body.querySelector('.chat-bubble')) {
      body.innerHTML = '<div class="chat-empty"><span>⚠️</span><p>ما قدرناش نحمّلو الرسائل</p></div>';
    }
  }
}

async function openChat(btn) {
  const row = {
    ref: btn.dataset.chat,
    name: btn.dataset.name,
    avatar: btn.dataset.avatar,
    specialty: btn.dataset.specialty,
    kind: btn.dataset.kind,
  };
  if (!row.ref) return;
  friendsChat = row;
  $('#chat-title').innerHTML = esc(row.name || 'صديق') + ' ' + verifiedOf(row.ref);
  $('#chat-sub').textContent = row.specialty || (row.kind === 'artisan' ? 'حرفي' : 'مستخدم');
  $('#chat-avatar').innerHTML = `<span class="avatar-wrap">${friendPhoto(row)}<span class="online-dot hidden" id="chat-online-dot"></span></span>`;
  $('#chat-body').innerHTML = '<p class="chat-note">راه يجيب الرسائل...</p>';
  openModal('chat-modal');

  const setOnline = (on) => {
    $('#chat-online-dot')?.classList.toggle('hidden', !on);
    const sub = $('#chat-sub');
    if (sub) sub.textContent = on ? 'متصل دابا' : (row.specialty || (row.kind === 'artisan' ? 'حرفي' : 'مستخدم'));
  };
  setOnline(await checkOnline(row.ref));

  await loadChat(true);
  clearInterval(friendsTimer);
  friendsTimer = setInterval(() => {
    if (!friendsChat || !$('#chat-modal')?.classList.contains('open')) {
      clearInterval(friendsTimer);
      friendsTimer = null;
      friendsChat = null;
      return;
    }
    if (!document.hidden) loadChat(false);
  }, 1000);

  clearInterval(chatOnlineTimer);
  chatOnlineTimer = setInterval(async () => {
    if (!friendsChat || !$('#chat-modal')?.classList.contains('open')) {
      clearInterval(chatOnlineTimer);
      return;
    }
    setOnline(await checkOnline(friendsChat.ref));
  }, 30000);
}

async function sendChat(e) {
  e.preventDefault();
  const input = $('#chat-input');
  const body = ((input && input.value) || '').trim();
  if (!body || !friendsChat) return;
  input.value = '';
  try {
    await cloudRpc('send_message', { p_device: deviceId(), p_to: friendsChat.ref, p_body: body });
    // كتبان دغيا حتى قبل ما نعاودو نجيبو
    const box = $('#chat-body');
    if (box) {
      box.querySelector('.chat-empty')?.remove();
      box.insertAdjacentHTML('beforeend', chatBubbleHtml({ body, mine: true, created_at: new Date().toISOString() }));
      box.scrollTop = box.scrollHeight;
    }
    loadChat(true);
  } catch {
    toast('ما تبعثتش الرسالة', 'error');
    if (input) input.value = body;
  }
}

async function copyFriendCode() {
  const code = ($('#friend-code')?.textContent || '').trim();
  if (!code || code === '—') return;
  try {
    await navigator.clipboard.writeText(code);
    toast('تنسخ الكود', 'success', 1800);
  } catch { toast(code, 'info', 4000); }
}

async function shareFriendCode() {
  const code = ($('#friend-code')?.textContent || '').trim();
  if (!code || code === '—') return;
  const text = `كود الصداقة ديالي ف تطبيق حرفي: ${code}`;
  if (navigator.share) {
    try { await navigator.share({ title: 'حرفي', text }); return; } catch (err) { if (err && err.name === 'AbortError') return; }
  }
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
}

// ---------------------------------------------------------------------------
// الأخبار (فيد الحرفيين)
// ---------------------------------------------------------------------------
let newsCommentPost = null;

const ICO_EYE = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
const ICO_HEART = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 14c1.5-1.4 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.7 0-3.2.8-4.5 2.3C10.7 3.8 9.2 3 7.5 3A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.1 3 5.5l7 6.5z"/></svg>';
const ICO_CHAT = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
const ICO_USERS = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
const ICO_SHARE = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>';

const ICO_LINK = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5"/></svg>';
const ICO_POST = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 8h10M7 12h10M7 16h6"/></svg>';
const ICO_TRASH = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="m19 6-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>';

const REACTIONS = { love: '❤️', like: '👍', fire: '🔥' };
const REACTION_LABELS = { love: 'إعجاب', like: 'مزيان', fire: 'نار' };

const newsState = { before: null, loading: false, done: false, sort: 'new', q: '', firstId: null, count: 0, lastDay: '', adSlot: 0 };
let composeFiles = [];
let newsLiveTimer = null;

function hiddenPostIds() {
  const v = readJson('bricol_hidden_posts', []);
  return Array.isArray(v) ? v : [];
}

function hidePost(id) {
  const list = hiddenPostIds();
  if (!list.includes(id)) list.push(id);
  writeJson('bricol_hidden_posts', list);
}

// المنشورات المحفوظة (محلية)
const SAVED_POSTS_KEY = 'bricol_saved_posts';
function savedPosts() {
  const v = readJson(SAVED_POSTS_KEY, []);
  return Array.isArray(v) ? v : [];
}
function isPostSaved(id) {
  return savedPosts().some((p) => p.id === id);
}
function toggleSavePost(id) {
  const list = savedPosts();
  const i = list.findIndex((p) => p.id === id);
  if (i > -1) {
    list.splice(i, 1);
    writeJson(SAVED_POSTS_KEY, list);
    return false;
  }
  const card = document.querySelector(`.post-card[data-post="${id}"]`);
  list.unshift({
    id,
    name: card?.querySelector('.post-who strong')?.textContent.trim() || '',
    body: card?.querySelector('.post-body')?.textContent || '',
    image: card?.querySelector('.post-image img, .post-gallery img')?.getAttribute('src') || '',
    at: Date.now(),
  });
  writeJson(SAVED_POSTS_KEY, list.slice(0, 100));
  return true;
}

function savedCardHtml(s) {
  return `
    <article class="post-card saved-card" data-post="${esc(s.id)}">
      <header class="post-head">
        <span class="avatar-wrap"><span class="avatar friend-avatar" aria-hidden="true">🔖</span></span>
        <div class="post-who">
          <strong>${esc(s.name || 'منشور محفوظ')}</strong>
          <small>محفوظ · ${relTime(new Date(s.at || Date.now()).toISOString())}</small>
        </div>
        <button class="post-menu-btn" type="button" data-unsave="${esc(s.id)}" aria-label="حيد من المحفوظات">✕</button>
      </header>
      ${s.body ? `<p class="post-body">${esc(s.body)}</p>` : ''}
      ${s.image ? `<div class="post-image"><img src="${esc(s.image)}" alt="" loading="lazy"></div>` : ''}
    </article>`;
}

function renderSavedPosts() {
  const box = $('#news-feed');
  if (!box) return;
  const rows = savedPosts();
  $('#news-empty')?.classList.toggle('hidden', rows.length > 0);
  box.innerHTML = rows.map(savedCardHtml).join('');
  const more = $('#news-more');
  if (more) more.innerHTML = '';
}

function dayLabel(iso) {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const now = new Date();
  const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const d1 = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
  const diff = Math.round((d0 - d1) / 86400000);
  if (diff === 0) return 'اليوم';
  if (diff === 1) return 'أمس';
  return dt.toLocaleDateString('ar-DZ', { day: 'numeric', month: 'long', year: 'numeric' });
}

function postImageList(p) {
  let list = [];
  try { list = typeof p.images === 'string' ? JSON.parse(p.images || '[]') : (p.images || []); } catch { list = []; }
  if (!Array.isArray(list)) list = [];
  if (p.image_url && !list.includes(p.image_url)) list.unshift(p.image_url);
  return list.filter(Boolean).slice(0, 4);
}

// ملخص التفاعلات: ❤️🔥👍
function reactionsEmojis(p) {
  const counts = {};
  String(p.reactions || '').split(',').filter(Boolean).forEach((part) => {
    const [r, c] = part.split(':');
    counts[r] = Number(c) || 0;
  });
  const emojis = ['love', 'fire', 'like'].filter((r) => counts[r]).map((r) => REACTIONS[r]).join('');
  return emojis || ICO_HEART;
}

function postGalleryHtml(p) {
  const imgs = postImageList(p);
  if (!imgs.length) return '';
  if (imgs.length === 1) return `<div class="post-image"><img src="${esc(imgs[0])}" alt="" loading="lazy"></div>`;
  return `<div class="post-gallery count-${imgs.length}">${imgs.map((u) => `<img src="${esc(u)}" alt="" loading="lazy">`).join('')}</div>`;
}

// عرض الصورة بحجم كامل
function openImageLightbox(url) {
  let lb = $('#work-lightbox');
  if (!lb) {
    lb = document.createElement('div');
    lb.id = 'work-lightbox';
    lb.className = 'work-lightbox';
    lb.innerHTML = '<button class="wl-close" type="button" aria-label="إغلاق">×</button><img alt="">';
    document.body.appendChild(lb);
    lb.addEventListener('click', (e) => {
      if (e.target === lb || e.target.classList.contains('wl-close')) lb.classList.remove('open');
    });
  }
  const img = lb.querySelector('img');
  if (img) img.src = url;
  lb.classList.add('open');
}

function skeletonPosts(n) {
  return Array.from({ length: n }, () => `
    <div class="post-skel" aria-hidden="true">
      <div class="ps-head"><span class="ps-av"></span><span class="ps-lines"><i></i><i></i></span></div>
      <div class="ps-row"></div>
      <div class="ps-row short"></div>
      <div class="ps-img"></div>
    </div>`).join('');
}

// إعلان احترافي فالأخبار: منتجات المتجر كتدور بيناتها
function adProducts() {
  return (state.products || []).filter((x) => x && x.id && Number(x.active) !== 0 && !x.sold);
}

function adContentHtml(p) {
  const pics = productImageList(p).slice(0, 4);
  const seller = (state.artisans || []).find((a) => a.id === p.seller_id);
  const phone = p.phone || (seller && seller.phone) || STORE_CONTACT;
  return `
    <header class="ad-head">
      <span class="ad-label">إعلان</span>
      <span class="ad-store">متجر الحرفيين</span>
    </header>
    ${pics.length ? `<div class="ad-image">
      <div class="fade-slides">${pics.map((u, i) => `<img src="${esc(u)}" alt="" class="${i === 0 ? 'active' : ''}" loading="lazy">`).join('')}</div>
      ${pics.length > 1 ? `<div class="ad-dots">${pics.map((_, i) => `<i class="${i === 0 ? 'on' : ''}"></i>`).join('')}</div>` : ''}
      ${pics.length > 1 ? `<span class="ad-count">${pics.length} صور</span>` : ''}
    </div>` : ''}
    <div class="ad-body">
      <strong>${esc(p.name || 'منتج')}</strong>
      ${p.price ? `<span class="ad-price">${esc(formatPrice(p.price))}</span>` : ''}
      ${p.description ? `<p>${esc(String(p.description).slice(0, 90))}</p>` : ''}
      ${seller ? `<small>من ${esc(seller.name)}</small>` : ''}
    </div>
    <div class="product-actions ad-actions">
      <a class="btn-call" href="${esc(telHref(phone))}">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.4 2.1L8.1 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.6 2Z"/></svg>
        عيّط
      </a>
      <a class="btn-wa" href="${esc(waHref(phone))}" target="_blank" rel="noopener">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M17.5 14.4c-.3-.2-1.7-.9-2-1-.3-.1-.5-.1-.7.2s-.7 1-.9 1.2c-.2.2-.3.2-.6.1-.3-.2-1.3-.5-2.4-1.5-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.5-.5.3-.5c.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.2.2 2.1 3.2 5.1 4.5.7.3 1.3.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.7-.7 2-1.4.2-.7.2-1.3.2-1.4-.1-.2-.3-.2-.6-.4ZM12 2a10 10 0 0 0-8.6 15L2 22l5.2-1.4A10 10 0 1 0 12 2Z"/></svg>
        واتساب
      </a>
    </div>
    <button class="ad-cta" type="button" data-ad-product="${esc(p.id)}">شوف فالمتجر</button>`;
}

function adCardHtml(index) {
  const list = adProducts();
  if (!list.length) return '';
  const idx = index % list.length;
  return `
    <article class="post-card ad-card" data-ad-card data-ad-index="${idx}">
      <div class="ad-content">${adContentHtml(list[idx])}</div>
      ${list.length > 1 ? `<div class="ad-pager">${list.map((_, i) => `<i class="${i === idx ? 'on' : ''}"></i>`).join('')}</div>` : ''}
    </article>`;
}

function showAdProduct(card, idx) {
  const list = adProducts();
  if (!list.length) return;
  const content = card.querySelector('.ad-content');
  if (!content) return;
  card.dataset.adIndex = idx;
  content.classList.add('ad-out');
  setTimeout(() => {
    content.innerHTML = adContentHtml(list[idx % list.length]);
    content.classList.remove('ad-out');
    card.querySelectorAll('.ad-pager i').forEach((d, i) => d.classList.toggle('on', i === idx % list.length));
  }, 220);
}

// دوران الإعلانات بين المنتجات
let adRotateTimer = null;
function startAdRotation() {
  if (adRotateTimer) return;
  adRotateTimer = setInterval(() => {
    if (document.hidden) return;
    const list = adProducts();
    if (list.length < 2) return;
    document.querySelectorAll('[data-ad-card]').forEach((card) => {
      showAdProduct(card, (Number(card.dataset.adIndex) + 1) % list.length);
    });
  }, 5000);
}

// سحب الإعلان يمين/يسار
function bindAdSwipe() {
  document.addEventListener('pointerdown', (e) => {
    const card = e.target.closest('[data-ad-card]');
    if (!card || e.target.closest('a,button')) return;
    card._swipe = { x: e.clientX, dx: 0, content: card.querySelector('.ad-content') };
  }, { passive: true });
  document.addEventListener('pointermove', (e) => {
    const card = e.target.closest('[data-ad-card]');
    const sw = card && card._swipe;
    if (!sw || !sw.content) return;
    sw.dx = e.clientX - sw.x;
    sw.content.style.transition = 'none';
    sw.content.style.transform = `translateX(${Math.max(-90, Math.min(90, sw.dx))}px)`;
  }, { passive: true });
  const end = (e) => {
    const card = e.target.closest && e.target.closest('[data-ad-card]');
    const sw = card && card._swipe;
    if (!sw) return;
    card._swipe = null;
    if (sw.content) {
      sw.content.style.transition = '';
      sw.content.style.transform = '';
    }
    if (Math.abs(sw.dx) > 50) {
      const list = adProducts();
      const idx = ((Number(card.dataset.adIndex) + (sw.dx < 0 ? 1 : -1)) % list.length + list.length) % list.length;
      showAdProduct(card, idx);
    }
  };
  document.addEventListener('pointerup', end, { passive: true });
  document.addEventListener('pointercancel', end, { passive: true });
}

function postCardHtml(p, myId) {  const id = esc(p.id);
  const mine = myId && myId === p.artisan_id;
  const reaction = p.my_reaction || '';
  return `
    <article class="post-card" data-post="${id}">
      <header class="post-head">
        <span class="avatar-wrap">${friendPhoto({ name: p.name, avatar: p.avatar, specialty: p.specialty })}</span>
        <div class="post-who">
          <strong>${esc(p.name || 'حرفي')} ${verifiedOf(p.artisan_id)}</strong>
          <small>${esc(p.specialty || '')} · ${relTime(p.created_at)}</small>
        </div>
        ${mine ? '' : `<button class="follow-btn ${p.following ? 'on' : ''}" type="button" data-follow="${esc(p.artisan_id)}">${p.following ? '✓ متابع' : '+ متابعة'}</button>`}
        <button class="post-menu-btn" type="button" data-post-menu="${id}" aria-label="خيارات المنشور">⋯</button>
        <div class="post-menu hidden" data-post-menu-box="${id}">
          ${p.body ? `<button type="button" data-post-copy="${id}">نسخ النص</button>` : ''}
          <button type="button" data-hide-post="${id}">خفّي المنشور</button>
          <button type="button" data-save-post="${id}">${isPostSaved(p.id) ? 'حيد من المحفوظات' : 'حفظ المنشور'}</button>
          ${mine
            ? `<button type="button" class="danger" data-del-post="${id}">حذف المنشور</button>`
            : `<button type="button" class="danger" data-report="${id}">تبليغ</button>`}
        </div>
      </header>
      ${p.body ? `<p class="post-body ${String(p.body).length > 220 ? 'clamped' : ''}">${esc(p.body)}</p>${String(p.body).length > 220 ? '<button class="post-more" type="button" data-more>شوف المزيد</button>' : ''}` : ''}
      ${postGalleryHtml(p)}
      <div class="post-stats">
        <span title="مشاهدات">${ICO_EYE} <b data-views="${id}">${Number(p.views) || 0}</b></span>
        <span class="post-reactions" title="تفاعلات">${reactionsEmojis(p)} <b data-likes="${id}">${Number(p.likes) || 0}</b></span>
        <span title="تعليقات">${ICO_CHAT} <b data-comments="${id}">${Number(p.comments) || 0}</b></span>
        <span class="post-followers" title="متابعين الحرفي">${ICO_USERS} <b data-followers="${esc(p.artisan_id)}">${Number(p.followers) || 0}</b></span>
      </div>
      <div class="post-actions">
        <div class="react-wrap">
          <button class="post-act react-btn ${reaction ? 'on' : ''}" type="button" data-react="${id}" data-mine="${esc(reaction)}">
            <span class="react-emoji">${reaction ? REACTIONS[reaction] : ICO_HEART}</span> ${reaction ? REACTION_LABELS[reaction] : 'إعجاب'}
          </button>
          <div class="react-bar hidden" data-react-bar="${id}">
            <button type="button" data-pick="love" data-post="${id}" aria-label="إعجاب">❤️</button>
            <button type="button" data-pick="like" data-post="${id}" aria-label="مزيان">👍</button>
            <button type="button" data-pick="fire" data-post="${id}" aria-label="نار">🔥</button>
          </div>
        </div>
        <button class="post-act" type="button" data-comment="${id}" data-name="${esc(p.name || '')}">${ICO_CHAT} تعليق</button>
        <button class="post-act" type="button" data-share-post data-share-id="${id}" data-name="${esc(p.name || '')}" data-body="${esc(String(p.body || '').slice(0, 120))}">${ICO_SHARE} مشاركة</button>
      </div>
    </article>`;
}

function markViews(list) {
  cloudRpc('post_views_mark', { p_device: deviceId(), p_ids: list.map((p) => p.id) })
    .then((counts) => {
      (Array.isArray(counts) ? counts : []).forEach((row) => {
        const el = document.querySelector(`[data-views="${row.post_id}"]`);
        if (el) el.textContent = row.cnt;
      });
    })
    .catch(() => {});
}

async function loadNews(reset = true) {
  const box = $('#news-feed');
  if (!box || newsState.loading) return;
  if (newsState.sort === 'saved') {
    renderSavedPosts();
    return;
  }
  if (!reset && newsState.done) return;
  renderCompose();
  newsState.loading = true;
  if (reset) {
    newsState.before = null;
    newsState.done = false;
    newsState.count = 0;
    newsState.firstId = null;
    newsState.lastDay = '';
    newsState.adSlot = 0;
    box.innerHTML = skeletonPosts(3);
    $('#news-empty')?.classList.add('hidden');
    $('#news-new-pill')?.classList.add('hidden');
    const more = $('#news-more');
    if (more) more.innerHTML = '';
  }
  try {
    const rows = await cloudRpc('feed_list', {
      p_device: deviceId(),
      p_limit: 10,
      p_before: newsState.before,
      p_sort: newsState.sort === 'top' ? 'top' : 'new',
      p_q: newsState.q,
      p_following: newsState.sort === 'following',
    });
    const list = Array.isArray(rows) ? rows : [];
    if (reset) box.innerHTML = '';
    if (!list.length) {
      newsState.done = true;
      if (!newsState.count) {
        box.innerHTML = '';
        $('#news-empty')?.classList.remove('hidden');
      }
    } else {
      const app = myApplication();
      const me = app && app.status === 'approved' ? findMyArtisan(app) : null;
      const adsCount = adProducts().length;
      const hidden = hiddenPostIds();
      const shown = list.filter((p) => !hidden.includes(p.id));
      let html = '';
      let lastDay = newsState.lastDay || '';
      shown.forEach((p, i) => {
        const day = dayLabel(p.created_at);
        if (day && day !== lastDay) {
          html += `<div class="feed-day"><span>${esc(day)}</span></div>`;
          lastDay = day;
        }
        html += postCardHtml(p, me && me.id);
        // إعلان كل 3 منشورات
        if (adsCount && (i + 1) % 3 === 0) {
          html += adCardHtml(newsState.adSlot || 0);
          newsState.adSlot = ((newsState.adSlot || 0) + 1) % adsCount;
        }
      });
      newsState.lastDay = lastDay;
      box.insertAdjacentHTML('beforeend', html);
      markViews(shown);
      newsState.count += list.length;
      newsState.before = list[list.length - 1].created_at;
      if (!newsState.firstId) newsState.firstId = list[0].id;
      if (list.length < 10) newsState.done = true;
      markViews(list);
    }
    const more = $('#news-more');
    if (more) more.innerHTML = newsState.done && newsState.count ? '<span>وصلت للنهاية</span>' : '';
  } catch {
    if (reset) box.innerHTML = '<p class="news-note">ما قدرناش نحمّلو الأخبار. تحقق من الإنترنت.</p>';
  } finally {
    newsState.loading = false;
  }
}

function renderCompose() {
  const box = $('#news-compose');
  if (!box) return;
  const app = myApplication();
  const artisan = app && app.status === 'approved' ? findMyArtisan(app) : null;
  box.classList.toggle('hidden', !artisan);
  if (artisan) $('#compose-avatar').innerHTML = artisanAvatar(artisan);
  $('#news-fab')?.classList.toggle('hidden', !artisan);
}

async function uploadPostImage(file, folder = 'posts') {
  if (!CLOUD || !CLOUD.url || !CLOUD.key) throw new Error('ما كاين حتى اتصال بالسحابة');
  const dataUrl = await resizeImage(file);
  const base64 = dataUrl.replace(/^data:[^,]+,/, '');
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const objectPath = folder + '/' + Date.now() + '-' + Math.random().toString(16).slice(2, 8) + '.jpg';
  const base = CLOUD.url.replace(/\/+$/, '');
  const res = await fetch(base + '/storage/v1/object/works/' + objectPath, {
    method: 'POST',
    headers: { apikey: CLOUD.key, Authorization: 'Bearer ' + CLOUD.key, 'Content-Type': 'image/jpeg', 'x-upsert': 'true' },
    body: bytes,
  });
  if (!res.ok) throw new Error('ما قدرناش نرفعو الصورة');
  return base + '/storage/v1/object/public/works/' + objectPath;
}

function renderComposePreviews() {
  const box = $('#compose-previews');
  if (!box) return;
  box.innerHTML = composeFiles.map((file, i) => `
    <span class="nc-thumb">
      <img src="${file._url}" alt="">
      <button type="button" data-nc-remove="${i}" aria-label="حيد الصورة">✕</button>
    </span>`).join('');
}

async function submitPost() {
  const body = ($('#post-body')?.value || '').trim();
  if (!body && !composeFiles.length) return toast('كتب شي حاجة ولا زيد صورة', 'error');
  const btn = $('#post-submit');
  if (btn) btn.disabled = true;
  try {
    const urls = [];
    for (const file of composeFiles) urls.push(await uploadPostImage(file));
    await cloudRpc('post_create', {
      p_device: deviceId(),
      p_body: body,
      p_image: urls[0] || '',
      p_images: urls,
      p_price: '',
      p_service: '',
    });
    const ta = $('#post-body');
    if (ta) ta.value = '';
    $('#nc-editor')?.classList.add('hidden');
    composeFiles.forEach((file) => URL.revokeObjectURL(file._url));
    composeFiles = [];
    renderComposePreviews();
    toast('تنشر المنشور ✅', 'success');
    loadNews(true);
  } catch (err) {
    toast(/daily limit/i.test(String(err.message)) ? 'وصلت للحد الأقصى ديال النشر اليوم' : 'ما قدرناش ننشرو. عاود.', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function setReaction(postId, reaction) {
  try {
    const n = await cloudRpc('post_like', { p_device: deviceId(), p_post: postId, p_reaction: reaction });
    const btn = document.querySelector(`[data-react="${postId}"]`);
    if (btn) {
      const next = btn.dataset.mine === reaction ? '' : reaction;
      btn.dataset.mine = next;
      btn.classList.toggle('on', !!next);
      btn.innerHTML = `<span class="react-emoji">${next ? REACTIONS[next] : ICO_HEART}</span> ${next ? REACTION_LABELS[next] : 'إعجاب'}`;
    }
    const el = document.querySelector(`[data-likes="${postId}"]`);
    if (el) el.textContent = n;
  } catch {
    toast('وقع مشكل', 'error');
  }
}

async function reportPost(btn) {
  const id = btn.dataset.report;
  try {
    await cloudRpc('post_report', { p_device: deviceId(), p_post: id, p_reason: 'محتوى غير مناسب' });
    btn.closest('.post-card')?.remove();
    toast('تبلغنا على المنشور، شكراً', 'success');
  } catch {
    toast('وقع مشكل', 'error');
  }
}

async function toggleFollow(btn) {
  const id = btn.dataset.follow;
  try {
    const rows = await cloudRpc('follow_toggle', { p_device: deviceId(), p_artisan: id });
    const row = Array.isArray(rows) ? rows[0] : rows;
    if (!row) return;
    btn.classList.toggle('on', !!row.following);
    btn.textContent = row.following ? '✓ متابع' : '+ متابعة';
    const el = document.querySelector(`[data-followers="${id}"]`);
    if (el) el.textContent = row.followers;
  } catch { toast('وقع مشكل', 'error'); }
}

let sharePostData = null;

// مشاركة المنشور: فالدردشة ولا خارجياً
async function openSharePost(btn) {
  sharePostData = { id: btn.dataset.shareId, name: btn.dataset.name || '', body: btn.dataset.body || '' };
  if (!sharePostData.id) return;
  openModal('share-post-modal');
  const box = $('#share-friends-list');
  if (!box) return;
  box.innerHTML = '<p class="friends-note">راه يجيب...</p>';
  try {
    const rows = await cloudRpc('my_friends', { p_device: deviceId() });
    const list = Array.isArray(rows) ? rows : [];
    box.innerHTML = list.length
      ? list.map((fr) => `
        <div class="friend-row">
          <button class="friend-main" type="button" data-share-to="${esc(fr.friend_ref)}" data-name="${esc(fr.name || '')}">
            <span class="avatar-wrap">${friendPhoto(fr)}</span>
            <span class="friend-row-body"><strong>${esc(fr.name || 'صديق')}</strong><small>${esc(fr.specialty || '')}</small></span>
          </button>
        </div>`).join('')
      : '<p class="friends-note">ما عندك حتى صديق بعد.</p>';
  } catch {
    box.innerHTML = '<p class="friends-note">ما قدرناش نحمّلو الأصدقاء.</p>';
  }
}

async function sharePostTo(ref, name) {
  if (!sharePostData) return;
  try {
    await cloudRpc('send_message', { p_device: deviceId(), p_to: ref, p_body: '', p_type: 'post', p_post: sharePostData.id });
    toast('تبعث المنشور لـ' + (name || 'صديقك'), 'success');
    closeModal($('#share-post-modal'));
  } catch {
    toast('ما قدرناش نبعثو', 'error');
  }
}

async function sharePostText() {
  if (!sharePostData) return;
  const text = `🔨 ${sharePostData.name || 'حرفي'} ف تطبيق حرفي${sharePostData.body ? ':\n' + sharePostData.body : ''}`;
  if (navigator.share) {
    try { await navigator.share({ title: 'حرفي', text }); return; } catch (err) { if (err && err.name === 'AbortError') return; }
  }
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
}

let commentsTimer = null;

async function openComments(postId, name) {
  newsCommentPost = postId;
  const sub = $('#comments-sub');
  if (sub) sub.textContent = name ? 'على منشور ' + name : '';
  const list = $('#comments-list');
  if (list) list.innerHTML = '<p class="chat-note">راه يجيب...</p>';
  openModal('comments-modal');
  await loadComments();
  // تحديث سريع (كل ثانية) باش التعليقات تبان دغيا
  clearInterval(commentsTimer);
  commentsTimer = setInterval(() => {
    if (!newsCommentPost || !$('#comments-modal')?.classList.contains('open')) {
      clearInterval(commentsTimer);
      commentsTimer = null;
      return;
    }
    if (!document.hidden) loadComments();
  }, 1000);
}

async function loadComments() {
  if (!newsCommentPost) return;
  const box = $('#comments-list');
  const prev = box ? box.scrollTop : 0;
  const atBottom = box ? box.scrollHeight - box.scrollTop - box.clientHeight < 40 : true;
  try {
    const rows = await cloudRpc('post_comments_list', { p_post: newsCommentPost });
    const list = Array.isArray(rows) ? rows : [];
    if (!box) return;
    const html = list.length
      ? list.map((c) => `
        <div class="comment-row">
          <span class="review-avatar" aria-hidden="true">${esc(initials(c.user_name || '؟'))}</span>
          <div class="comment-body">
            <strong>${esc(c.user_name || 'مستخدم')} <small>${relTime(c.created_at)}</small></strong>
            <p>${esc(c.body)}</p>
          </div>
        </div>`).join('')
      : '<p class="chat-note">ما كاين حتى تعليق. كن أول واحد 💬</p>';
    if (box.innerHTML === html) return;
    box.innerHTML = html;
    box.scrollTop = atBottom ? box.scrollHeight : prev;
  } catch { /* ignore */ }
}

async function submitComment(e) {
  e.preventDefault();
  const input = $('#comment-input');
  const body = ((input && input.value) || '').trim();
  if (!body || !newsCommentPost) return;
  input.value = '';
  try {
    await cloudRpc('post_comment', { p_device: deviceId(), p_post: newsCommentPost, p_body: body });
    const cnt = document.querySelector(`[data-comments="${newsCommentPost}"]`);
    if (cnt) cnt.textContent = (Number(cnt.textContent) || 0) + 1;
    loadComments();
  } catch { toast('ما تبعثش التعليق', 'error'); }
}

// تحديث شبه لحظي: إلا كاين منشور جديد نبانو زر بدل ما نقفزو الفيد
function startNewsLive() {
  clearInterval(newsLiveTimer);
  newsLiveTimer = setInterval(async () => {
    if (document.hidden) return;
    if (isMobile() && state.screen !== 'news') return;
    if (newsState.loading) return;
    try {
      const rows = await cloudRpc('feed_list', { p_device: deviceId(), p_limit: 1, p_before: null, p_sort: 'new', p_q: newsState.q, p_following: false });
      const latest = Array.isArray(rows) && rows[0];
      if (latest && newsState.firstId && latest.id !== newsState.firstId) {
        $('#news-new-pill')?.classList.remove('hidden');
      }
    } catch { /* ignore */ }
  }, 20000);
}

// سحب للأسفل باش تحدّث (فالهاتف)
let newsPullStart = null;
function bindNewsPull() {
  const screen = $('#news');
  if (!screen || screen.dataset.pullBound) return;
  screen.dataset.pullBound = '1';
  const ind = $('#news-pull');
  screen.addEventListener('touchstart', (e) => {
    if (window.scrollY > 0 || e.touches.length !== 1) { newsPullStart = null; return; }
    newsPullStart = e.touches[0].clientY;
  }, { passive: true });
  screen.addEventListener('touchmove', (e) => {
    if (newsPullStart == null || !ind) return;
    const dy = e.touches[0].clientY - newsPullStart;
    if (dy > 0) {
      ind.classList.add('show');
      ind.style.height = Math.min(56, dy) + 'px';
    }
  }, { passive: true });
  screen.addEventListener('touchend', () => {
    const h = parseInt((ind && ind.style.height) || '0', 10);
    if (ind) { ind.classList.remove('show'); ind.style.height = ''; }
    if (h >= 48) loadNews(true);
    newsPullStart = null;
  }, { passive: true });
}

// ---------------- أزرار الصداقة فبروفيل الحرفي (بحال فيسبوك) ----------------

function friendActionsHtml(st, ref) {
  const b = (act, cls, label) => `<button class="fa-btn ${cls}" type="button" data-fa="${act}" data-ref="${esc(ref)}">${label}</button>`;
  if (st === 'friends') return b('remove', 'ok', '✓ أصدقاء') + b('block', 'ghost', 'حظر');
  if (st === 'outgoing') return b('cancel', 'warn', 'إلغاء الطلب') + b('block', 'ghost', 'حظر');
  if (st === 'incoming') return b('accept', 'primary', 'قبول الصداقة') + b('decline', 'ghost', 'رفض');
  if (st === 'blocked') return b('unblock', 'warn', 'إلغاء الحظر');
  if (st === 'blocked_by') return '<span class="fa-note">محظور</span>';
  return b('add', 'primary', '👤+ أضف صديق');
}

async function renderProfileFriendActions(a) {
  const box = $('#friend-actions');
  if (!box || !a) return;
  const app = myApplication();
  const mine = app && app.status === 'approved' ? findMyArtisan(app) : null;
  // الصداقة بين الحرفيين فقط، وما كتظهرش فبروفيلك نتا
  if (!mine || mine.id === a.id) {
    box.innerHTML = '';
    return;
  }
  box.innerHTML = '<span class="fa-loading">···</span>';
  try {
    const st = await cloudRpc('friend_state', { p_device: deviceId(), p_ref: a.id });
    box.innerHTML = friendActionsHtml(st, a.id);
  } catch {
    box.innerHTML = '';
  }
}

async function runFriendAction(btn) {
  const act = btn.dataset.fa;
  const ref = btn.dataset.ref;
  if (!act || !ref) return;
  const calls = {
    add: ['send_friend_request_artisan', { p_device: deviceId(), p_artisan: ref }],
    cancel: ['cancel_friend_request', { p_device: deviceId(), p_ref: ref }],
    accept: ['respond_friend_by_ref', { p_device: deviceId(), p_ref: ref, p_accept: true }],
    decline: ['respond_friend_by_ref', { p_device: deviceId(), p_ref: ref, p_accept: false }],
    block: ['block_friend', { p_device: deviceId(), p_ref: ref }],
    unblock: ['unblock_friend', { p_device: deviceId(), p_ref: ref }],
    remove: ['remove_friend', { p_device: deviceId(), p_ref: ref }],
  };
  const call = calls[act];
  if (!call) return;
  btn.disabled = true;
  try {
    const result = await cloudRpc(call[0], call[1]);
    if (act === 'add') {
      const msg = result === 'sent' ? 'تبعثت طلب الصداقة ✅'
        : result === 'already' ? 'كاين طلب ولا صداقة من قبل'
          : result === 'blocked' ? 'ما تقدرش: كاين حظر'
            : result === 'mixed' ? 'الصداقة بين الحرفيين فقط' : 'وقع مشكل';
      toast(msg, result === 'sent' ? 'success' : 'error', 3500);
    } else {
      toast('تم ✅', 'success', 2000);
    }
    const artisan = state.artisans.find((x) => x.id === ref);
    if (artisan) renderProfileFriendActions(artisan);
    loadFriends();
  } catch {
    toast('ما قدرناش نكملو العملية', 'error');
  } finally {
    btn.disabled = false;
  }
}


function specialtyCardHtml(s, count) {
  return `
    <button type="button" class="specialty-card ${state.specialty === s.label ? 'active' : ''}" data-specialty="${esc(s.label)}">
      <span class="specialty-emoji" aria-hidden="true">${s.icon ? `<img class="cat-img" src="${esc(s.icon)}" alt="" loading="lazy">` : s.emoji}</span>
      <strong>${esc(s.label)}</strong>
      <small>${count ? count + ' حرفي' : 'قريباً'}</small>
    </button>`;
}

function renderSpecialties() {
  const counts = {};
  state.artisans.forEach((a) => { counts[a.specialty] = (counts[a.specialty] || 0) + 1; });

  // البحث داخل الخدمات
  const searchEl = $('#service-search');
  const query = normalizeText(searchEl ? searchEl.value : '');
  const matches = state.specialties.filter((s) => !query || normalizeText(s.label).includes(query));

  const grid = $('#specialty-grid');
  if (grid) {
    grid.classList.remove('marquee');
    grid.innerHTML = matches.map((s) => specialtyCardHtml(s, counts[s.label] || 0)).join('');
  }

  // الأكثر طلباً (أول 4 حسب عدد الحرفيين)
  const top = $('#specialty-top');
  const topGroup = $('#services-top-group');
  if (top && topGroup) {
    const topRows = state.specialties
      .filter((s) => counts[s.label])
      .sort((a, b) => counts[b.label] - counts[a.label])
      .slice(0, 4)
      .filter((s) => !query || normalizeText(s.label).includes(query));
    top.innerHTML = topRows.map((s) => specialtyCardHtml(s, counts[s.label] || 0)).join('');
    topGroup.classList.toggle('hidden', !topRows.length);
  }

  const countEl = $('#services-count');
  if (countEl) countEl.textContent = matches.length ? matches.length + ' خدمة' : '';

  const allIcon = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>';
  const chip = (label, icon, active) => `<button type="button" class="chip ${active ? 'active' : ''}" data-specialty="${esc(label)}"><span class="chip-ico">${icon}</span><span class="chip-label">${esc(label || 'الكل')}</span></button>`;
  const chips = [chip('', allIcon, !state.specialty && !state.favOnly)];
  const favIcon = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 14c1.5-1.4 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.7 0-3.2.8-4.5 2.3C10.7 3.8 9.2 3 7.5 3A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.1 3 5.5l7 6.5z"/></svg>';
  chips.push(`<button type="button" class="chip fav-chip ${state.favOnly ? 'active' : ''}" data-fav-filter="1"><span class="chip-ico">${favIcon}</span><span class="chip-label">المفضلة</span></button>`);
  state.specialties.forEach((s) => {
    if (!counts[s.label]) return;
    chips.push(chip(s.label, s.icon ? `<img class="cat-img sm" src="${esc(s.icon)}" alt="">` : s.emoji, state.specialty === s.label));
  });
  $('#filter-chips').innerHTML = chips.join('');

  const citySelect = $('#city-filter');
  const current = state.city;
  citySelect.innerHTML = `<option value="">كل الولايات</option>` +
    (state.wilayas || []).map((w) => `<option value="${esc(w.name)}" ${w.name === current ? 'selected' : ''}>${esc(w.name)}</option>`).join('');
}

function visibleArtisans() {
  let rows = state.artisans.slice();
  const q = normalizeText(state.q);
  if (q) {
    rows = rows.filter((a) =>
      normalizeText([a.name, a.specialty, a.city, a.neighborhood, a.phone].join(' ')).includes(q)
    );
  }
  if (state.specialty) rows = rows.filter((a) => a.specialty === state.specialty);
  if (state.city) rows = rows.filter((a) => communeToWilaya(a.city) === state.city);
  if (state.favOnly) rows = rows.filter((a) => isFav(a.id));

  const sorters = {
    reputation: (a, b) => b.reputation - a.reputation || b.reviews - a.reviews,
    experience: (a, b) => b.experience - a.experience || b.reputation - a.reputation,
    competence: (a, b) => b.competence - a.competence || b.reputation - a.reputation,
    newest: (a, b) => String(b.created_at).localeCompare(String(a.created_at)),
  };
  rows.sort(sorters[state.sort] || sorters.reputation);
  return rows;
}

function renderArtisans() {
  const rows = visibleArtisans();
  const list = $('#artisan-list');
  const empty = $('#empty-state');

  $('#result-count').textContent = rows.length ? `${rows.length} حرفي` : '';

  if (!rows.length) {
    list.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');

  list.innerHTML = rows.map((a, i) => `
    <article class="artisan-card" data-id="${esc(a.id)}" tabindex="0" role="button"
      aria-label="تفاصيل ${esc(a.name)}" style="animation-delay:${Math.min(i, 8) * 40}ms">
      <div class="artisan-top">
        ${artisanAvatar(a)}
        <div class="artisan-headline">
          <div class="artisan-name">${esc(a.name)} ${a.verified ? verifiedSvg : ''}${isNewArtisan(a) ? '<span class="tag-new">جديد</span>' : ''}</div>
          <div class="artisan-meta">
            <span>${catIcon(a.specialty)} ${esc(a.specialty)}</span>
            ${a.city ? `<span>${uiIcon('pin', 11)} ${esc(a.city)}${a.neighborhood ? ' — ' + esc(a.neighborhood) : ''}</span>` : ''}
          </div>
        </div>
        ${statusHtml(a.status)}
      </div>
      <div class="artisan-stats">
        <span class="stars-row">
          ${starsHtml(a.reputation)}
          <span class="rating-num">${Number(a.reputation).toFixed(1)}</span>
          <span class="reviews-count">(${a.reviews} تقييم)</span>
        </span>
        <span class="artisan-fact">${a.experience} عام خبرة</span>
        <span class="artisan-fact">كفاءة ${a.competence}/5</span>
        <button class="fav-btn ${isFav(a.id) ? 'on' : ''}" type="button" data-fav="${esc(a.id)}" aria-label="${isFav(a.id) ? 'حيد من المفضلة' : 'زيد فالمفضلة'}">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="${isFav(a.id) ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 14c1.5-1.4 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.7 0-3.2.8-4.5 2.3C10.7 3.8 9.2 3 7.5 3A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.1 3 5.5l7 6.5z"/></svg>
        </button>
      </div>
      <div class="artisan-actions">
        <a class="btn-call" href="${esc(telHref(a.phone))}" aria-label="اتصل ب ${esc(a.name)}">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.4 2.1L8.1 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.6 2Z"/></svg>
          عيّط دروك
        </a>
        <a class="btn-wa" href="${esc(waHref(a.phone))}" target="_blank" rel="noopener" aria-label="واتساب ${esc(a.name)}">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M17.5 14.4c-.3-.2-1.7-.9-2-1-.3-.1-.5-.1-.7.2s-.7 1-.9 1.2c-.2.2-.3.2-.6.1-.3-.2-1.3-.5-2.4-1.5-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.5-.5.3-.5c.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.2.2 2.1 3.2 5.1 4.5.7.3 1.3.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.7-.7 2-1.4.2-.7.2-1.3.2-1.4-.1-.2-.3-.2-.6-.4ZM12 2a10 10 0 0 0-8.6 15L2 22l5.2-1.4A10 10 0 1 0 12 2Z"/></svg>
        </a>
      </div>
    </article>`).join('');
}

// ---------------------------------------------------------------------------
// المتجر (عتاد ومستلزمات الحرفيين)
// ---------------------------------------------------------------------------
// كل صور المنتج: الرئيسية + الإضافية (حتى 4)
function productImageList(p) {
  const list = [];
  if (p && p.url) list.push(p.url);
  let extra = [];
  try {
    extra = typeof p.images === 'string' ? JSON.parse(p.images || '[]') : (p.images || []);
  } catch { extra = []; }
  if (Array.isArray(extra)) {
    for (const x of extra) {
      const u = typeof x === 'string' ? x : (x && x.url);
      if (u && !list.includes(u) && list.length < 4) list.push(u);
    }
  }
  return list;
}

// السعر مع رمز العملة (دج) إلا ما كانش مكتوب فيه رمز
function formatPrice(price) {
  const text = String(price || '').trim();
  if (!text) return '';
  return /[a-zA-Z\u0600-\u06FF]/.test(text) ? text : text + ' دج';
}

// مفضلة المنتجات
const FAV_PRODUCTS_KEY = 'bricol_fav_products';
function favProducts() {
  const v = readJson(FAV_PRODUCTS_KEY, []);
  return Array.isArray(v) ? v : [];
}
function isProductFav(id) {
  return favProducts().includes(id);
}
function toggleProductFav(id) {
  const list = favProducts();
  const i = list.indexOf(id);
  if (i > -1) list.splice(i, 1);
  else list.push(id);
  writeJson(FAV_PRODUCTS_KEY, list);
  return i === -1;
}

// تفاصيل المنتج
function openProductView(id) {
  const p = (state.products || []).find((x) => x.id === id);
  if (!p) return;
  const pics = productImageList(p);
  const seller = (state.artisans || []).find((a) => a.id === p.seller_id);
  const phone = p.phone || (seller && seller.phone) || STORE_CONTACT;
  const related = (state.products || []).filter((x) => x.id !== p.id && Number(x.active) !== 0 && !x.sold).slice(0, 3);
  const body = $('#product-view-body');
  if (!body) return;
  body.innerHTML = `
    <div class="pv-gallery">
      ${pics.length ? `<div class="fade-slides">${pics.map((u, i) => `<img src="${esc(u)}" alt="" class="${i === 0 ? 'active' : ''}" loading="lazy">`).join('')}</div>` : ''}
      <button class="product-fav ${isProductFav(p.id) ? 'on' : ''}" type="button" data-fav-product="${esc(p.id)}" aria-label="مفضلة">${isProductFav(p.id) ? '❤️' : '♡'}</button>
    </div>
    <h3 class="pv-title" id="product-view-title">${esc(p.name)}</h3>
    <div class="pv-meta">
      ${p.price ? `<span class="product-price">${esc(formatPrice(p.price))}</span>` : ''}
      ${p.category ? `<span class="product-cat">${esc(p.category)}</span>` : ''}
      ${p.sold ? '<span class="product-state sold"><span class="dot"></span>مباع</span>' : '<span class="product-state available"><span class="dot"></span>متوفر</span>'}
    </div>
    ${seller ? `<p class="pv-seller">${artisanAvatar(seller)}<span>${esc(seller.name)}${seller.specialty ? ' · ' + esc(seller.specialty) : ''}</span></p>` : ''}
    ${p.description ? `<p class="pv-desc">${esc(p.description)}</p>` : ''}
    <div class="product-actions">
      <a class="btn-call" href="${esc(telHref(phone))}">عيّط</a>
      <a class="btn-wa" href="${esc(waHref(phone))}" target="_blank" rel="noopener">واتساب</a>
    </div>
    ${related.length ? `<div class="pv-related"><h4>منتجات أخرى</h4><div class="pv-related-row">${related.map((x) => `<button type="button" class="pv-mini" data-view-product="${esc(x.id)}">${x.url ? `<img src="${esc(x.url)}" alt="" loading="lazy">` : ''}<span>${esc(x.name)}</span></button>`).join('')}</div></div>` : ''}`;
  openModal('product-view-modal');
}

function renderStore() {
  const grid = $('#store-grid');
  if (!grid) return;
  const rows = state.products || [];
  const empty = $('#store-empty');
  if (empty) empty.classList.toggle('hidden', rows.length > 0);
  const count = $('#store-count');
  if (count) count.textContent = rows.length ? rows.length + ' منتج' : '';
  const contact = $('#store-contact');
  if (contact) contact.href = telHref(STORE_CONTACT);
  // الحرفي المفعّل ليه البيع: زر «عرض منتج» فبلاصة «عيّط»
  const myApp = myApplication();
  const me = myApp ? findMyArtisan(myApp) : null;
  const canOffer = !!(me && me.can_sell);
  contact?.classList.toggle('hidden', canOffer);
  $('#store-offer')?.classList.toggle('hidden', !canOffer);

  const keepScroll = grid.scrollLeft;
  grid.innerHTML = rows.map((p) => {
    const seller = (state.artisans || []).find((a) => a.id === p.seller_id);
    const phone = p.phone || (seller && seller.phone) || STORE_CONTACT;
    const pics = productImageList(p);
    return `
    <article class="product-card ${p.sold ? 'sold' : ''}" data-id="${esc(p.id)}">
      <div class="product-img" data-view-product="${esc(p.id)}">
        ${pics.length
          ? `<div class="fade-slides">${pics.map((u, i) => `<img src="${esc(u)}" alt="${i === 0 ? esc(p.name) : ''}" class="${i === 0 ? 'active' : ''}" loading="lazy">`).join('')}</div>`
          : `<span class="product-ph" aria-hidden="true"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-2.4z"/></svg></span>`}
        ${pics.length > 1 ? `<div class="product-thumbs">${pics.map((u, i) => `<button class="product-thumb ${i === 0 ? 'active' : ''}" type="button" data-full="${esc(u)}" aria-label="شوف الصورة ${i + 1}"><img src="${esc(u)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
        <button class="product-fav ${isProductFav(p.id) ? 'on' : ''}" type="button" data-fav-product="${esc(p.id)}" aria-label="مفضلة">${isProductFav(p.id) ? '❤️' : '♡'}</button>
      </div>
      <div class="product-body">
        <div class="product-top">
          <strong class="product-name">${esc(p.name)}</strong>          ${p.price ? `<span class="product-price">${esc(formatPrice(p.price))}</span>` : ''}
        </div>
        <div class="product-meta-row">
          <span class="product-state ${p.sold ? 'sold' : 'available'}"><span class="dot"></span>${p.sold ? 'مباع' : 'متوفر'}</span>
          ${seller ? `<span class="product-seller" title="البائع">🛍️ ${esc(seller.name)}</span>` : ''}
          ${p.category ? `<span class="product-cat">${esc(p.category)}</span>` : ''}
          ${p.created_at ? `<span class="product-date">${esc(relTime(p.created_at))}</span>` : ''}
        </div>
        ${p.description ? `<p class="product-desc">${esc(p.description)}</p>` : ''}
        <div class="product-actions">
          <a class="btn-call" href="${esc(telHref(phone))}" aria-label="اتصل ببائع ${esc(p.name)}">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.4 2.1L8.1 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.6 2Z"/></svg>
            عيّط
          </a>
          <a class="btn-wa" href="${esc(waHref(phone))}" target="_blank" rel="noopener" aria-label="واتساب ${esc(p.name)}">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M17.5 14.4c-.3-.2-1.7-.9-2-1-.3-.1-.5-.1-.7.2s-.7 1-.9 1.2c-.2.2-.3.2-.6.1-.3-.2-1.3-.5-2.4-1.5-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.5-.5.3-.5c.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.2.2 2.1 3.2 5.1 4.5.7.3 1.3.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.7-.7 2-1.4.2-.7.2-1.3.2-1.4-.1-.2-.3-.2-.6-.4ZM12 2a10 10 0 0 0-8.6 15L2 22l5.2-1.4A10 10 0 1 0 12 2Z"/></svg>
            واتساب
          </a>
        </div>
      </div>
    </article>`;
  }).join('');

  // فالتليفون: المنتجات كتدور بشكل متواصل بلا توقف (نفس آلية الخدمات)
  grid.classList.toggle('marquee', isMobile() && rows.length > 1);
  if (isMobile() && rows.length > 1) {
    grid.innerHTML += grid.innerHTML;
    if (keepScroll) grid.scrollLeft = keepScroll;
    startMarquee(grid, 30);
  }

  // تبديل أوتوماتيكي للصور (مؤقت واحد دايم — ما كيتصفّرش مع كل مزامنة)
  startStoreImageLoop();

  // الضغط على صورة مصغّرة كيبدل الصورة الكبيرة (تفويض الحدث باش يخدم حتى بعد التكرار)
  if (!grid.dataset.thumbsBound) {
    grid.dataset.thumbsBound = '1';
    grid.addEventListener('click', (e) => {
      if (e.target.closest('[data-fav-product]')) return;
      const thumb = e.target.closest('.product-thumb');
      if (thumb) {
        const card = thumb.closest('.product-card');
        const slides = card && card.querySelector('.fade-slides');
        const thumbs = card ? [...card.querySelectorAll('.product-thumb')] : [];
        const idx = thumbs.indexOf(thumb);
        if (slides) [...slides.children].forEach((im, i) => im.classList.toggle('active', i === idx));
        thumbs.forEach((x) => x.classList.toggle('active', x === thumb));
        return;
      }
      const view = e.target.closest('[data-view-product]');
      if (view) openProductView(view.dataset.viewProduct);
    });
  }
}

const STORE_IMG_MS = 3000;

function startStoreImageLoop() {
  if (storeImgTimer) return;
  storeImgTimer = setInterval(() => {
    if (document.hidden) return;
    $$('.fade-slides').forEach((slides) => {
      const imgs = [...slides.children];
      if (imgs.length < 2) return;
      const i = Math.max(0, imgs.findIndex((x) => x.classList.contains('active')));
      // نلقاو الصورة الجاية اللي كتحمّل مزيان
      let next = i;
      for (let k = 1; k <= imgs.length; k++) {
        const cand = (i + k) % imgs.length;
        const im = imgs[cand];
        if (!im.complete || im.naturalWidth > 0) { next = cand; break; }
      }
      if (next === i) return;
      imgs.forEach((x) => x.classList.remove('active'));
      imgs[next].classList.add('active');
      const card = slides.closest('.product-card, .ad-card');
      if (!card) return;
      [...card.querySelectorAll('.product-thumb')].forEach((t, k) => t.classList.toggle('active', k === next));
      [...card.querySelectorAll('.ad-dots i')].forEach((t, k) => t.classList.toggle('on', k === next));
    });
  }, 2200);
}

function renderAll() {
  renderSpecialties();
  renderHome();
  renderArtisans();
  renderStore();
  // الحرفي المقبول: نعاودو نرسمو بروفيلو ملي تبدل الداتا (بلا ما نمسو الفورم)
  const app = myApplication();
  if (state.screen === 'request' && app && app.status === 'approved') renderJoin();
}

function renderHome() {
  const quick = $('#quick-services');
  if (quick) {
    const counts = {};
    state.artisans.forEach((a) => { counts[a.specialty] = (counts[a.specialty] || 0) + 1; });
    const items = state.specialties
      .filter((s) => counts[s.label])
      .sort((a, b) => counts[b.label] - counts[a.label])
      .slice(0, 6);
    quick.innerHTML = items.map((s) => `
      <button type="button" class="quick-item" data-specialty="${esc(s.label)}">
        <span class="quick-icon">${s.icon ? `<img src="${esc(s.icon)}" alt="">` : s.emoji}</span>
        <span>${esc(s.label)}</span>
      </button>`).join('');
  }

  const featured = $('#featured-artisans');
  if (featured) {
    const head = document.querySelector('.home-featured-head');
    const rows = state.artisans
      .filter((a) => a.featured)
      .sort((a, b) => b.reputation - a.reputation || b.reviews - a.reviews)
      .slice(0, 50);

    // ما كيبانش القسم كامل حتى نفعّلو «مميز» على شي حرفي
    if (!rows.length) {
      featured.innerHTML = '';
      featured.classList.add('hidden');
      if (head) head.classList.add('hidden');
      if (featured._marquee) clearInterval(featured._marquee);
      return;
    }
    featured.classList.remove('hidden');
    if (head) head.classList.remove('hidden');

    featured.innerHTML = rows.map((a) => `
      <button type="button" class="spot-card is-featured" data-id="${esc(a.id)}">
        <span class="spot-avatar">${artisanAvatar(a)}</span>
        <span class="spot-main">
          <span class="spot-name">${esc(a.name)} ${a.verified ? verifiedSvg : ''}</span>
          <span class="spot-sub">${catIcon(a.specialty)} ${esc(a.specialty)}</span>
          <span class="stars-row">${starsHtml(a.reputation)}<b class="rating-num">${Number(a.reputation).toFixed(1)}</b><span class="reviews-count">(${a.reviews} تقييم)</span></span>
        </span>
        <span class="spot-side">
          <span class="spot-fav" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.5-1.4 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.7 0-3.2.8-4.5 2.3C10.7 3.8 9.2 3 7.5 3A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.1 3 5.5l7 6.5z"/></svg>
          </span>
          <span class="spot-info">
            ${a.city ? `<span class="spot-loc">${uiIcon('pin', 12)} ${esc(a.city)}</span>` : ''}
            <span class="spot-exp">${a.experience} عام خبرة</span>
          </span>
          <span class="spot-cta">احجز الآن</span>
        </span>
      </button>`).join('');
    // نسخة ثانية باش الدوران يكمل بلا ما يرجع للور
    if (rows.length > 1) featured.innerHTML += featured.innerHTML;
    startSpotlight();
  }
  scheduleFit();
}

// دوران متواصل بلا توقف (المحتوى خاصو يكون مكرر جوج مرات)
// بالـtransform (طبقة GPU) + سحب يدوي: سلس، وما كاينش scroll طبيعي باش يتعارك معاه
function marqueeInner(track) {
  const first = track.firstElementChild;
  if (first && first.classList.contains('marquee-inner')) return first;
  const inner = document.createElement('div');
  inner.className = 'marquee-inner';
  const gap = getComputedStyle(track).columnGap;
  if (gap && gap !== 'normal' && gap !== '0px') inner.style.gap = gap;
  while (track.firstChild) inner.appendChild(track.firstChild);
  track.appendChild(inner);
  return inner;
}

function startMarquee(track, speed) {
  if (!track) return;
  let kids = [...track.children];
  if (kids.length === 1 && kids[0].classList.contains('marquee-inner')) kids = [...kids[0].children];
  // خاص المحتوى يكون مكرر جوج مرات بالضبط
  if (kids.length < 4 || kids.length % 2) return;
  const half = kids.length / 2;
  if (!kids[0].isEqualNode(kids[half])) return;
  const loopWidth = Math.abs(kids[half].offsetLeft - kids[0].offsetLeft);
  if (!loopWidth) return;

  const inner = marqueeInner(track);
  track._inner = inner;
  track._loopWidth = loopWidth;
  track.classList.add('marquee-track');

  const mod = (v, m) => ((v % m) + m) % m;

  if (!track.dataset.marqueeDrag) {
    track.dataset.marqueeDrag = '1';
    let drag = null;
    track.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      track._suppressClick = false;
      track._fling = 0;
      drag = { id: e.pointerId, x: e.clientX, offset: track._offset || 0, moved: 0, lastX: e.clientX, lastT: performance.now(), v: 0 };
      track._dragTarget = track._offset || 0;
      track._dragging = true;
      track.classList.add('dragging');
      try { track.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    }, { passive: true });
    track.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const now = performance.now();
      const dt = now - drag.lastT;
      if (dt >= 4) {
        // سرعة اليد (px/ms) بنعومة وبلا قفزات
        const inst = Math.max(-3, Math.min(3, (e.clientX - drag.lastX) / dt));
        drag.v = drag.v * 0.65 + inst * 0.35;
        drag.lastX = e.clientX;
        drag.lastT = now;
      }
      const dx = e.clientX - drag.x;
      drag.moved = Math.max(drag.moved, Math.abs(dx));
      if (drag.moved > 8) track._suppressClick = true;
      // كنحفظو غير الهدف، والرسم كيتم مرة وحدة فكل إطار (60fps)
      track._dragTarget = mod(drag.offset + dx, track._loopWidth || 1);
    }, { passive: true });
    const end = () => {
      if (!drag) return;
      // نكملو السحب بسرعة اليد كتتلاشى تدريجياً (إفلات طبيعي)
      if (performance.now() - drag.lastT < 120 && Math.abs(drag.v) > 0.05) {
        track._fling = Math.max(-1200, Math.min(1200, drag.v * 1000));
      }
      drag = null;
      track._dragging = false;
      track._dragTarget = null;
      track.classList.remove('dragging');
    };
    track.addEventListener('pointerup', end);
    track.addEventListener('pointercancel', end);
    track.addEventListener('lostpointercapture', end);
    // السحب ما يفتحش الكارت بالغلط
    track.addEventListener('click', (e) => {
      if (!track._suppressClick) return;
      track._suppressClick = false;
      e.preventDefault();
      e.stopPropagation();
    }, true);
  }

  if (track._marqueeRAF) cancelAnimationFrame(track._marqueeRAF);
  track._offset = mod(track._offset || 0, loopWidth);
  let last = performance.now();

  const step = (now) => {
    const dt = Math.min(64, now - last);
    last = now;
    if (track._dragging) {
      // حتى فالسحب: كتابة وحدة فالإطار = 60fps
      if (track._dragTarget != null) track._offset = track._dragTarget;
      if (track._inner) track._inner.style.transform = `translate3d(${track._offset}px, 0, 0)`;
    } else if (!document.hidden) {
      if (track._fling) {
        track._offset = mod(track._offset + (track._fling * dt) / 1000, loopWidth);
        track._fling *= Math.pow(0.92, dt / 16.7);
        if (Math.abs(track._fling) < speed) track._fling = 0;
      } else {
        track._offset = (track._offset + (speed * dt) / 1000) % loopWidth;
      }
      if (track._inner) track._inner.style.transform = `translate3d(${track._offset}px, 0, 0)`;
    }
    track._marqueeRAF = requestAnimationFrame(step);
  };

  track._marqueeRAF = requestAnimationFrame(step);
}

// دوران متواصل لكروت الحرفيين المميزين
function startSpotlight() {
  startMarquee($('#featured-artisans'), 34);
}

// ---------------------------------------------------------------------------
// نافذة الحرفي
// ---------------------------------------------------------------------------
function openArtisan(id) {
  const a = state.artisans.find((x) => x.id === id);
  if (!a) return;
  $('#artisan-modal-body').innerHTML = `
    <button class="modal-close" type="button" data-close aria-label="سد">✕</button>
    <div class="profile profile-hero">
      <span class="avatar-wrap">${artisanAvatar(a)}<span class="online-dot hidden" id="profile-online-dot" title="متصل دابا"></span></span>
      <div class="ph-id">
        <h3 id="artisan-modal-title">${esc(a.name)} ${a.verified ? verifiedSvg : ''}</h3>
        <div class="artisan-meta">
          <span>${catIcon(a.specialty)} ${esc(a.specialty)}</span>
          ${a.city ? `<span>${uiIcon('pin', 13)} ${esc(a.city)}${a.neighborhood ? ' — ' + esc(a.neighborhood) : ''}</span>` : ''}
        </div>
        <div class="stars-row">
          ${starsHtml(a.reputation)}
          <span class="rating-num">${Number(a.reputation).toFixed(1)}</span>
          <span class="reviews-count">(${a.reviews} تقييم)</span>
        </div>
      </div>
    </div>

    <div class="profile-social">
      <button class="ps-tile" type="button" id="profile-follow-btn" data-follow="${esc(a.id)}">
        <span class="ps-ico">${ICO_USERS}</span>
        <strong data-followers="${esc(a.id)}">0</strong>
        <small data-follow-label>متابعة</small>
      </button>
      <div class="ps-tile">
        <span class="ps-ico">${ICO_POST}</span>
        <strong data-posts="${esc(a.id)}">0</strong>
        <small>منشور</small>
      </div>
      <div class="ps-tile">
        <span class="ps-ico">${ICO_HEART}</span>
        <strong data-total-likes="${esc(a.id)}">0</strong>
        <small>إعجاب</small>
      </div>
      <div class="ps-tile">
        <span class="ps-ico">${ICO_EYE}</span>
        <strong data-total-views="${esc(a.id)}">0</strong>
        <small>مشاهدة</small>
      </div>
    </div>

    <div class="friend-actions" id="friend-actions"></div>
    <div class="profile-stats">
      <div class="profile-stat"><span class="pstat-ic tone-emerald">${uiIcon('briefcase', 15)}</span><strong>${a.experience}</strong><span>عام خبرة</span></div>
      <div class="profile-stat"><span class="pstat-ic tone-slate">${uiIcon('gauge', 15)}</span><strong>${a.competence}/5</strong><span>الكفاءة</span></div>
      <div class="profile-stat"><span class="pstat-ic tone-amber">${uiIcon('star', 15)}</span><strong>${Number(a.reputation).toFixed(1)}</strong><span>السمعة</span></div>
    </div>
    <p class="profile-bio">${esc(a.bio || 'هاد الحرفي مسجل في حرفي. عيّط عليه باش تعرف أكثر على الخدمات اللي يقدم.')}</p>

    ${(() => {
      const works = (state.works || []).filter((w) => w.artisan_id === a.id);
      return works.length
        ? `<button class="works-btn" type="button" id="profile-works-btn" data-id="${esc(a.id)}" data-name="${esc(a.name)}">
             ${uiIcon('image', 15)}
             أعمالي
             <span class="works-count">${works.length}</span>
           </button>`
        : '';
    })()}
    <div class="profile-actions">
      <a class="btn-call" href="${esc(telHref(a.phone))}">
        ${uiIcon('phone', 16)}
        عيّط دروك
      </a>
      <a class="btn-wa" href="${esc(waHref(a.phone))}" target="_blank" rel="noopener">
        ${uiIcon('whatsapp', 17)}
        واتساب
      </a>
      <button class="btn-fav ${isFav(a.id) ? 'on' : ''}" type="button" data-fav="${esc(a.id)}" aria-label="${isFav(a.id) ? 'حيد من المفضلة' : 'زيد فالمفضلة'}">
        <svg viewBox="0 0 24 24" width="17" height="17" fill="${isFav(a.id) ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 14c1.5-1.4 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.7 0-3.2.8-4.5 2.3C10.7 3.8 9.2 3 7.5 3A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.1 3 5.5l7 6.5z"/></svg>
      </button>
      <button class="btn-fav" type="button" id="share-artisan" aria-label="شارك الحرفي">
        ${uiIcon('send', 16)}
      </button>
    </div>
    ${reviewsHtml(a)}

    <div class="rate-box">
      <h4>قيّم هاد الحرفي</h4>
      <div class="rate-stars" id="rate-stars" role="radiogroup" aria-label="التقييم من 5">
        ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="rate-star" data-star="${n}" role="radio" aria-checked="false" aria-label="${n} من 5">★</button>`).join('')}
      </div>
      <textarea id="rate-comment" rows="2" maxlength="400" placeholder="تعليق قصير (اختياري)"></textarea>
      <button class="btn btn-primary btn-block" type="button" id="rate-submit" disabled>ابعث التقييم</button>
      <button class="wa-rate" type="button" id="rate-wa">${uiIcon('send', 13)} ولا بعثو فواتساب مباشرة</button>
      <p class="rate-warning">${uiIcon('alert', 14)} <span>لا تفترِ ولا تكذب على حرفي — هاذي خبزة أولاده، والله سبحانه كيعاقب اللي كيكذب عليه.</span></p>
      <p class="rate-note">يمكنك تغيير التعليق لمدة 5 دقائق فقط.</p>
    </div>

    ${myRatingHtml(a)}

    <button class="link-btn" type="button" id="profile-complaint-btn" data-id="${esc(a.id)}" data-name="${esc(a.name)}">
      ${uiIcon('alert', 14)} عندك شكوى على هاد الحرفي؟
    </button>

    <p class="profile-note">حرفي ما تاخذ حتى فلوس منك — الاتصال مباشر مع الحرفي.</p>`;
  openModal('artisan-modal');
  renderProfileFriendActions(a);
  $('#profile-follow-btn')?.addEventListener('click', toggleProfileFollow);
  loadArtisanStats(a.id);
  checkOnline(a.id).then((on) => {
    if (on) $('#profile-online-dot')?.classList.remove('hidden');
  });

  let selectedRating = 0;
  $$('#rate-stars .rate-star').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedRating = Number(btn.dataset.star);
      $$('#rate-stars .rate-star').forEach((b) => {
        const on = Number(b.dataset.star) <= selectedRating;
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', String(Number(b.dataset.star) === selectedRating));
      });
      $('#rate-submit').disabled = false;
    });
  });
  $('#rate-submit').addEventListener('click', () => submitRating(a.id, selectedRating));
  $('#delete-my-rating')?.addEventListener('click', () => deleteMyRating(a));
  $('#rate-wa').addEventListener('click', () => {
    const comment = ($('#rate-comment').value || '').trim();
    const text = [
      '⭐ تقييم جديد من حرفي',
      'الحرفي: ' + a.name,
      'النجوم: ' + (selectedRating ? selectedRating + '/5' : 'بلا نجوم'),
      'التعليق: ' + (comment || 'بلا تعليق'),
      'الاسم: ' + (userName() || 'مستخدم'),
    ].join('\n');
    window.open('https://wa.me/213665003037?text=' + encodeURIComponent(text), '_blank');
  });
  $('#profile-complaint-btn').addEventListener('click', (e) => {
    closeModal($('#artisan-modal'));
    openComplaint(e.currentTarget.dataset.id, e.currentTarget.dataset.name);
  });
  $('#profile-works-btn')?.addEventListener('click', (e) => {
    openWorks(e.currentTarget.dataset.id, e.currentTarget.dataset.name);
  });
  $('#share-artisan')?.addEventListener('click', async () => {
    const text = `🔨 ${a.name}${a.specialty ? ' - ' + a.specialty : ''}${a.city ? ' · ' + a.city : ''}\n📞 ${a.phone}\nمن حرفي`;
    if (navigator.share) {
      try { await navigator.share({ title: a.name, text }); return; } catch (err) { if (err && err.name === 'AbortError') return; }
    }
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
  });
}

async function submitRating(artisanId, rating) {
  if (!userName()) {
    openNamePrompt();
    return;
  }
  if (myRatingFor(artisanId)) {
    toast('راك قيمت هاد الحرفي — تقدر تحذف تقييمك من البروفيل', 'error');
    return;
  }
  const comment = ($('#rate-comment').value || '').trim();
  const ratingId = (window.crypto && crypto.randomUUID)
    ? crypto.randomUUID()
    : 'r-' + Date.now() + '-' + Math.random().toString(16).slice(2);
  const payload = {
    id: ratingId,
    artisan_id: artisanId,
    rating,
    comment,
    user_name: userName(),
    device_id: deviceId(),
  };
  const btn = $('#rate-submit');
  const old = btn.textContent;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> راه يبعث...';
  try {
    const result = await api('/api/ratings', { method: 'POST', body: JSON.stringify(payload) });
    const i = state.artisans.findIndex((x) => x.id === artisanId);
    if (i > -1 && result.artisan) state.artisans[i] = result.artisan;
    saveMyRating(artisanId, { id: null, at: Date.now(), rating, comment, cloud: false });
    addLocalReview(artisanId, rating, comment);
    renderArtisans();
    closeModal($('#artisan-modal'));
    toast('يعطيك الصحة على التقييم 🌟', 'success');
  } catch (err) {
    if (err.offline) {
      let sent = false;
      try {
        await cloudPost('ratings', payload);
        sent = true;
      } catch (cloudErr) {
        if (String(cloudErr.message).includes('409')) {
          toast('راك قيمت هاد الحرفي من قبل', 'error');
          return;
        }
      }
      saveMyRating(artisanId, { id: ratingId, at: Date.now(), rating, comment, cloud: sent });
      if (sent) {
        addLocalReview(artisanId, rating, comment);
      } else {
        queueOffline('rating', payload);
      }
      applyLocalRating(artisanId, rating);
      closeModal($('#artisan-modal'));
      toast(
        sent ? 'تسجل تقييمك وتبعث للسحابة 🌟' : 'تسجل تقييمك في التيليفون — راح يتبعث ملي يرجع الإنترنت',
        sent ? 'success' : 'error',
        5200
      );
    } else {
      toast(err.message, 'error');
    }
  } finally {
    btn.disabled = false;
    btn.textContent = old;
  }
}

// تقييمي: كيبان مع إمكانية الحذف فـ 5 دقايق
function myRatingHtml(a) {
  const mine = myRatingFor(a.id);
  if (!mine) return '';
  const canDelete = (Date.now() - mine.at) < 5 * 60 * 1000;
  return `<div class="my-rating">
    <div class="my-rating-head">
      <strong>تقييمك</strong>
      <span class="stars-row">${starsHtml(mine.rating)}</span>
    </div>
    ${mine.comment ? `<p>${esc(mine.comment)}</p>` : ''}
    ${canDelete
      ? `<button class="link-btn danger" type="button" id="delete-my-rating">${uiIcon('trash', 13)} حذف التقييم</button>
         <small>يمكنك تغيير التعليق لمدة 5 دقائق فقط.</small>`
      : '<small>ما تقدرش تبدل التقييم من بعد 5 دقايق.</small>'}
  </div>`;
}

async function deleteMyRating(artisan) {
  const mine = myRatingFor(artisan.id);
  if (!mine) return;
  if ((Date.now() - mine.at) >= 5 * 60 * 1000) {
    toast('ما تقدرش تحذف التقييم من بعد 5 دقايق', 'error');
    return;
  }
  const btn = $('#delete-my-rating');
  if (btn) btn.disabled = true;
  try {
    if (mine.id) {
      const res = await fetch(cloudUrl('rpc/delete_my_rating'), {
        method: 'POST',
        headers: cloudHeaders(),
        body: JSON.stringify({ p_id: mine.id, p_device: deviceId() }),
      });
      if (!res.ok) throw new Error('ما قدرناش نحذفو دروك');
    }
    // نحيدوه حتى من الطابور إلا كان مازال ما تصيفطش
    writeOutbox(readOutbox().filter((item) =>
      !(item.type === 'rating' && item.payload && item.payload.artisan_id === artisan.id)));
    removeMyRating(artisan.id);
    state.reviews = state.reviews.filter((r) =>
      !(r.artisan_id === artisan.id &&
        r.user_name === (userName() || 'مستخدم') &&
        Number(r.rating) === Number(mine.rating) &&
        (r.comment || '') === (mine.comment || '')));
    closeModal($('#artisan-modal'));
    toast('تحذف تقييمك', 'success');
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

function addLocalReview(artisanId, rating, comment) {
  state.reviews.unshift({
    artisan_id: artisanId,
    user_name: userName() || 'مستخدم',
    rating,
    comment: comment || '',
    created_at: new Date().toISOString(),
  });
}

function applyLocalRating(artisanId, rating) {
  const a = state.artisans.find((x) => x.id === artisanId);
  if (!a) return;
  const total = Number(a.reputation) * Number(a.reviews) + rating;
  a.reviews = Number(a.reviews) + 1;
  a.reputation = Math.round((total / a.reviews) * 10) / 10;
  renderArtisans();
}

function openComplaint(artisanId, artisanName) {
  const form = $('#complaint-form');
  form.reset();
  form.elements.artisan_id.value = artisanId || '';
  form.elements.artisan_name.value = artisanName || '';
  form.elements.client_name.value = userName();
  $('#complaint-about').textContent = artisanName ? `بخصوص: ${artisanName}` : 'وصف لينا واش وقع.';
  openModal('complaint-modal');
}

async function submitComplaint(e) {
  e.preventDefault();
  const form = e.currentTarget;
  const fd = new FormData(form);
  const data = {
    artisan_id: String(fd.get('artisan_id') || ''),
    artisan_name: String(fd.get('artisan_name') || ''),
    client_name: String(fd.get('client_name') || '').trim(),
    client_phone: String(fd.get('client_phone') || '').trim(),
    message: String(fd.get('message') || '').trim(),
    device_id: deviceId(),
  };

  const nameEl = form.elements.client_name;
  const phoneEl = form.elements.client_phone;
  const msgEl = form.elements.message;
  [nameEl, phoneEl, msgEl].forEach((el) => el.classList.remove('invalid'));
  if (data.client_name.length < 2) { nameEl.classList.add('invalid'); return toast('كتب سميتك', 'error'); }
  if (!PHONE_RE.test(data.client_phone)) { phoneEl.classList.add('invalid'); return toast('رقم التيليفون ماشي صحيح', 'error'); }
  if (data.message.length < 10) { msgEl.classList.add('invalid'); return toast('وصف الشكوى تاعك', 'error'); }

  const btn = $('#complaint-submit');
  const old = btn.textContent;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> راه يبعث...';
  try {
    await api('/api/complaints', { method: 'POST', body: JSON.stringify(data) });
    form.reset();
    closeModal($('#complaint-modal'));
    toast('وصلتنا الشكوى تاعك، راح نراجعوها', 'success', 4200);
  } catch (err) {
    if (err.offline) {
      let sent = false;
      try {
        await cloudPost('complaints', {
          artisan_id: data.artisan_id || null,
          artisan_name: data.artisan_name,
          client_name: data.client_name,
          client_phone: data.client_phone,
          message: data.message,
          device_id: data.device_id,
        });
        sent = true;
      } catch { /* نسجلوها محلياً */ }
      if (!sent) queueOffline('complaint', data);
      form.reset();
      closeModal($('#complaint-modal'));
      toast(
        sent ? 'تبعثت الشكوى للسحابة' : 'تسجلت الشكوى في التيليفون — راح تتبعث ملي يرجع الإنترنت',
        sent ? 'success' : 'error',
        5200
      );
    } else {
      toast(err.message, 'error');
    }
  } finally {
    btn.disabled = false;
    btn.textContent = old;
  }
}

function openNamePrompt() {
  openModal('name-modal');
  setTimeout(() => $('#name-form [name=user_name]')?.focus(), 120);
}

// ---------------------------------------------------------------------------
// التسجيل كحرفي
// ---------------------------------------------------------------------------
const APPLICATION_KEY = 'bricol_application';

function myApplication() {
  try { return JSON.parse(localStorage.getItem(APPLICATION_KEY) || 'null'); } catch { return null; }
}

// الحرفي المرتبط بهاد الهاتف (من اللائحة ولا من السحابة مباشرة)
let resolvedArtisan = null;

// الحرفي المرتبط بهاد الهاتف: غير بالمعرّف اللي جا من الطلب (بلا مطابقة الأسماء)
function findMyArtisan(app) {
  if (!app || !app.artisan_id) return null;
  return state.artisans.find((x) => x.id === app.artisan_id)
    || (resolvedArtisan && resolvedArtisan.id === app.artisan_id ? resolvedArtisan : null)
    || null;
}

// علامة التوثيق ديال حرفي بمعرّفو (من اللائحة المحلية)
function verifiedOf(ref) {
  if (!ref) return '';
  const a = state.artisans.find((x) => x.id === ref);
  return a && a.verified ? verifiedSvg : '';
}

async function resolveMyArtisanFromCloud(app) {
  if (!CLOUD || !CLOUD.url || !CLOUD.key || !app || !app.artisan_id) return;
  const urls = ['artisans?id=eq.' + encodeURIComponent(app.artisan_id) + '&select=*'];
  for (const u of urls) {
    try {
      const res = await fetch(cloudUrl(u), { headers: cloudHeaders(), cache: 'no-store' });
      if (!res.ok) continue;
      const rows = await res.json();
      if (rows && rows[0]) {
        resolvedArtisan = rows[0];
        if (state.screen === 'request') renderJoin();
        return;
      }
    } catch { /* ignore */ }
  }
}

function saveApplication(data) {
  try { localStorage.setItem(APPLICATION_KEY, JSON.stringify(data)); } catch { /* ignore */ }
}

// إلا تمسحت داتا التطبيق: نلقاو الطلب من معرّف الهاتف
async function findApplicationByDevice() {
  if (!CLOUD || !CLOUD.url || !CLOUD.key) return null;
  const device = deviceId();
  if (!device) return null;
  try {
    const res = await fetch(cloudUrl('rpc/my_application'), {
      method: 'POST',
      headers: cloudHeaders(),
      body: JSON.stringify({ p_device: device }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const row = Array.isArray(data) ? data[0] : data;
    return row && row.id ? row : null;
  } catch {
    return null;
  }
}

async function restoreApplication() {
  const saved = myApplication();
  const row = await findApplicationByDevice();
  if (!row) return;
  // نزامنو الحالة والحرفي المرتبط (باش ما يبقاش الهاتف مربوط بحساب قديم)
  const same = saved && saved.status === row.status && (saved.artisan_id || null) === (row.artisan_id || null);
  if (same) return;
  saveApplication({ ...(saved || {}), id: row.id, at: (saved && saved.at) || Date.now(), status: row.status, artisan_id: row.artisan_id });
  // الاسم اللي كان مسبقاً فالهاتف (ملي تتمسح الداتا)
  if (!userName() && row.name) setUserName(row.name);
  renderJoin();
}

// تتبع حالة الطلب: تنبيه ملي تبدل (قبول / رفض) بلا ما يعاود يحل التطبيق
async function checkApplicationUpdate() {
  const app = myApplication();
  if (!app || app.status === 'approved' || document.hidden) return;
  const row = await findApplicationByDevice();
  if (!row || !row.status) return;
  if (row.status === app.status && (row.artisan_id || null) === (app.artisan_id || null)) return;
  const statusChanged = row.status !== app.status;
  saveApplication({ ...app, status: row.status, artisan_id: row.artisan_id || app.artisan_id });
  renderJoin();
  if (!statusChanged) return;
  if (row.status === 'approved') toast('🎉 تقبل طلبك — ولّيت حرفي معانا!', 'success', 6000);
  else if (row.status === 'rejected') toast('للأسف ما تقبلش طلبك. تقدر تعاود من شاشة «حرفي».', 'error', 6000);
  else toast('تبدلت حالة طلبك', 'info', 4000);
}

function renderJoin() {
  const me = $('#me-card');
  const area = $('#join-area');
  if (!me || !area) return;
  renderMyRequests();

  const LEVELS = [
    { min: 0, name: 'مبتدئ', icon: '🌱' },
    { min: 6, name: 'محترف', icon: '🔧' },
    { min: 16, name: 'خبير', icon: '🏅' },
    { min: 40, name: 'أسطورة', icon: '👑' },
  ];

  const QUOTES = [
    'السمية الحسنة خبزة أولادك.',
    'الأمانة مفتاح الرزق.',
    'الحرفة الشريفة ما تعرف العطلة.',
    'الصبر مفتاح الفرج.',
    'كل خدمة مليحة كترجع ليك.',
    'خير الكسب ما كان من يدك.',
  ];

  const name = userName() || 'مستخدم';
  const app = myApplication();
  const approved = !!(app && app.status === 'approved');
  if (!approved) $('#request')?.classList.remove('approved-view');

  const meSub = approved
    ? 'حرفي معتمد معانا'
    : app && app.status === 'new'
      ? 'طلبك قيد المراجعة'
      : app && app.status === 'rejected'
        ? 'طلبك مرفوض'
        : 'مرحبا بيك معانا';

  const ua = userAvatar();
  const mePhoto = (ua && ua.src) || (app && app.avatar) || '';
  me.innerHTML = `
    <span class="me-avatar-wrap">
      ${mePhoto
        ? `<span class="avatar avatar-photo me-avatar" aria-hidden="true"><img src="${esc(mePhoto)}" alt=""></span>`
        : `<span class="avatar me-avatar ${palette(name)}" aria-hidden="true">${esc(initials(name))}</span>`}
      <button class="me-avatar-edit" type="button" id="user-avatar-btn" aria-label="بدّل صورة البروفيل">
        <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>
      </button>
    </span>
    <span class="me-info">
      <strong>${esc(name)}</strong>
      <small>${esc(meSub)}</small>
    </span>
    <span class="role-badge ${approved ? 'artisan' : ''}">
      ${approved
        ? '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-2.4z"/></svg> حرفي'
        : 'مستخدم'}
    </span>`;

  // سطر التشخيص مخفي بال-default — غير ضغط مطوّل على شعار البطاقة كيظهره
  const devDiag = localStorage.getItem('bricol_dev_diag') === '1';
  const diag = devDiag ? `
    <p class="diag-line">
      السحابة: ${CLOUD && CLOUD.url ? 'مربوطة' : 'لا'} ·
      حرفيين: ${state.artisans.length} ·
      الاسم: ${esc(userName() || '-')} ·
      الحرفي: ${esc(String((app && app.artisan_id) || '-').slice(0, 8))} ·
      الحالة: ${esc(app ? app.status : '-')}
    </p>` : '';

  if (approved) {
    const myArtisan = findMyArtisan(app);
    const artisanId = myArtisan ? myArtisan.id : app.artisan_id;
    $('#request')?.classList.add('approved-view');
    area.innerHTML = renderArtisanProfile(app) + diag;

    // فتح صورة العمل بملء الشاشة
    if (!window.__workLightboxReady) {
      const lb = document.createElement('div');
      lb.id = 'work-lightbox';
      lb.className = 'work-lightbox';
      lb.innerHTML = '<button class="wl-close" type="button" aria-label="إغلاق">×</button><img alt="">';
      document.body.appendChild(lb);
      lb.addEventListener('click', (e) => {
        if (e.target === lb || e.target.classList.contains('wl-close')) lb.classList.remove('open');
      });
      window.__workLightboxReady = true;
    }
    $$('#join-area .work-thumb').forEach((b) => b.addEventListener('click', () => {
      const lb = $('#work-lightbox');
      lb.querySelector('img').src = b.dataset.work;
      lb.classList.add('open');
    }));

    // عرض كل التقييمات / أول تقييم
    $('#reviews-more')?.addEventListener('click', () => {
      const panel = $('#reviews-more').closest('.ap');
      panel.classList.remove('collapsed');
      $('#reviews-more').remove();
    });
    $('#rate-first')?.addEventListener('click', () => {
      toast('التقييم كيبان فصفحة الحرفي اللي خدمك', 'info');
    });

    // عرض منتج للبيع (إلا كانت صلاحية البيع مفعّلة)
    $('#artisan-offer-product')?.addEventListener('click', openOfferModal);

    //طلب خدمة عبر واتساب
    $('#artisan-request-service')?.addEventListener('click', () => {
      const digits = String((myArtisan && myArtisan.phone) || '').replace(/[^\d]/g, '').replace(/^0/, '213');
      if (!digits) return toast('ما كاينش رقم واتساب لهاد الحرفي', 'error');
      const msg = 'السلام عليكم، بغيت نطلب خدمتكم عبر حرفي.';
      window.open('https://wa.me/' + digits + '?text=' + encodeURIComponent(msg), '_blank');
    });

    // تبديل سطر التشخيص بضغط مطوّل على شعار البطاقة
    let diagTimer = null;
    const logo = $('#join-area .mc-logo');
    logo?.addEventListener('pointerdown', () => {
      diagTimer = setTimeout(() => {
        const on = localStorage.getItem('bricol_dev_diag') === '1';
        localStorage.setItem('bricol_dev_diag', on ? '0' : '1');
        toast(on ? 'خفيت سطر التشخيص' : 'بان سطر التشخيص');
        renderJoin();
      }, 700);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) =>
      logo?.addEventListener(ev, () => { if (diagTimer) clearTimeout(diagTimer); diagTimer = null; })
    );

    $('#join-view-profile')?.addEventListener('click', () => openArtisan(artisanId));
    $('#artisan-share')?.addEventListener('click', async () => {
      const text = `🔨 ${myArtisan ? myArtisan.name : (userName() || 'حرفي')}${myArtisan ? ' - ' + myArtisan.specialty : ''}${myArtisan && myArtisan.city ? ' - ' + myArtisan.city : ''}\nمن حرفي`;
      if (navigator.share) {
        try {
          await navigator.share({ title: 'حرفي', text });
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
    });
    $('#artisan-works-btn')?.addEventListener('click', () => {
      if (myArtisan) openWorks(myArtisan.id, myArtisan.name);
    });
    $('#change-avatar-btn')?.addEventListener('click', openAvatarModal);
    $('#certificate-btn')?.addEventListener('click', openCertificate);

    $$('#join-area .at').forEach((btn) => {
      btn.addEventListener('click', () => {
        $$('#join-area .at').forEach((b) => {
          b.classList.toggle('active', b === btn);
          b.setAttribute('aria-selected', b === btn ? 'true' : 'false');
        });
        $$('#join-area .ap').forEach((p) => {
          const on = p.dataset.apanel === btn.dataset.atab;
          p.classList.toggle('active', on);
          p.setAttribute('aria-hidden', on ? 'false' : 'true');
        });
      });
    });

    $$('#join-area .badge-tile').forEach((tile) => {
      tile.addEventListener('click', () => {
        const all = (state.meta && state.meta.badges) || [];
        const badge = all.find((b) => b.key === tile.dataset.badge);
        $$('#join-area .badge-tile').forEach((t) => t.classList.toggle('selected', t === tile));
        const note = $('#badge-note');
        if (note && badge) {
          const hint = (BADGE_HINTS[badge.key] || {}).hint || '';
          note.innerHTML = `${badgeImg(badge.key, badge)} <strong>${esc(badge.label)}:</strong> ${esc(badge.desc || '')}` +
            (hint ? `<em class="badge-hint">${esc(hint)}</em>` : '');
        }
      });
    });
    return;
  }

  function motivateFor(average, count) {
    if (!count) return { emoji: '🌱', title: 'البداية تاعك', text: 'أول تقييم قريب! خدمتك مزيانة وسمعتك راح تكبر.' };
    if (average >= 4.5) return { emoji: '🌟', title: 'سمعتك ممتازة', text: 'الناس راضيين على خدمتك — كمّل هكذا!' };
    if (average >= 3) return { emoji: '💪', title: 'خدمة مزيانة', text: 'ردود الناس مزيانة. ردّ على الملاحظات باش توصل للأعلى.' };
    return { emoji: '🎯', title: 'فرصة للتحسين', text: 'شوف التعليقات وحدّث خدمتك — السمية الحسنة خبزة أولادك.' };
  }

  function artisanLevel(reviewsCount, experience) {
    const score = reviewsCount * 2 + Number(experience || 0);
    let i = 0;
    for (let k = 0; k < LEVELS.length; k++) if (score >= LEVELS[k].min) i = k;
    const current = LEVELS[i];
    const next = LEVELS[i + 1] || null;
    const progress = next
      ? Math.min(100, Math.round(((score - current.min) / (next.min - current.min)) * 100))
      : 100;
    return { score, current, next, progress };
  }

  function renderArtisanProfile(app) {
    const artisan = findMyArtisan(app);
    if (!artisan) resolveMyArtisanFromCloud(app);
    const artisanId = artisan ? artisan.id : app.artisan_id;
    const isVerified = !!(artisan && artisan.verified);
    const myReviews = (state.reviews || []).filter((r) => r.artisan_id === artisanId);
    const avgNum = myReviews.length
      ? myReviews.reduce((sum, r) => sum + Number(r.rating), 0) / myReviews.length
      : Number(artisan ? artisan.reputation : 0) || 0;
    const avg = avgNum.toFixed(1);
    const allBadges = (state.meta && state.meta.badges) || [];
    const owned = String((artisan && artisan.badges) || '').split(',').filter(Boolean);
    const nextBadge = allBadges.find((b) => !owned.includes(b.key)) || null;
    const level = artisanLevel(myReviews.length, artisan ? artisan.experience : 0);
    const motivate = motivateFor(avgNum, myReviews.length);

    const sameCity = state.artisans.filter((a) => artisan && a.city === artisan.city);
    const rank = artisan
      ? sameCity.slice().sort((a, b) => b.reputation - a.reputation).findIndex((a) => a.id === artisan.id) + 1
      : 0;

    const satisfied = myReviews.length
      ? Math.round((myReviews.filter((r) => Number(r.rating) >= 4).length / myReviews.length) * 100)
      : 0;

    const works = (state.works || []).filter((w) => w.artisan_id === artisanId);
    const badgeCtx = { reviews: myReviews.length, works: works.length, satisfied };
    const serial = artisan ? String(parseInt(artisan.id.replace(/-/g, '').slice(0, 4), 16) % 1000).padStart(3, '0') : '000';
    const quote = QUOTES[new Date().getDate() % QUOTES.length];
    const celebratedKey = 'bricol_celebrated_' + app.id;
    const showConfetti = !localStorage.getItem(celebratedKey);
    if (showConfetti) {
      try { localStorage.setItem(celebratedKey, '1'); } catch { /* ignore */ }
    }

    return `
      ${showConfetti ? `<div class="confetti" aria-hidden="true">${Array.from({ length: 14 }, (_, i) => `<i class="cf cf-${i % 7}"></i>`).join('')}</div>` : ''}

      <div class="member-card">
        <div class="mc-shine" aria-hidden="true"></div>
        <div class="mc-top">
          <span class="mc-logo">
            <svg viewBox="0 0 64 64" width="22" height="22" aria-hidden="true"><rect width="64" height="64" rx="16" fill="#FF7A00"/><path d="M18 46 L36 28" stroke="#fff" stroke-width="7" stroke-linecap="round"/><path d="M33 21 L45 33" stroke="#fff" stroke-width="13" stroke-linecap="round"/></svg>
          </span>
          <span class="mc-brand">حرفي</span>
          <span class="mc-serial">N° ${serial}</span>
        </div>
        <div class="mc-body">
          <span class="mc-avatar">
            ${artisan ? artisanAvatar(artisan) : ''}
            ${artisan && artisan.verified ? '<span class="mc-check" title="موثق"><svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg></span>' : ''}
            ${artisan ? '<button class="mc-avatar-edit" type="button" id="change-avatar-btn" aria-label="بدّل صورة البروفيل"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>' : ''}
          </span>
          <div class="mc-id">
            <strong>${esc((artisan && artisan.name) || userName() || 'حرفي')}</strong>
            ${artisan && artisan.verified ? '<span class="mc-verified">✓ موثق</span>' : ''}
            ${artisan && artisan.can_sell ? '<span class="mc-seller">🛍️ بائع فالمتجر</span>' : ''}
            <small>${esc((artisan && artisan.specialty) || '')}${artisan && artisan.city ? ' · ' + esc(artisan.city) : ''}</small>
          </div>
          ${isVerified ? '<span class="mc-medal" title="حرفي موثق"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-2.4z"/></svg></span>' : ''}
        </div>
        <div class="mc-bottom">
          <span>${isVerified ? '✓ حرفي موثق' : (approved ? 'طلب معتمد — بانتظار التوثيق' : 'حرفي')}</span>
          <span class="mc-chip" aria-hidden="true"></span>
        </div>
        <div class="mc-level">
          <div class="mc-level-top">
            <span class="mc-level-name"><span aria-hidden="true">${level.current.icon}</span> ${esc(level.current.name)}</span>
            <span class="mc-level-score">${level.score} نقطة</span>
          </div>
          <div class="level-bar"><span style="width:${level.progress}%"></span></div>
          <div class="mc-level-foot">
            <small>${level.next ? 'باقي ' + (level.next.min - level.score) + ' نقطة باش توصل ' + esc(level.next.name) : 'وصلت لأعلى مستوى 👑'}</small>
            <small class="mc-level-pct">${level.progress}%</small>
          </div>
        </div>
      </div>

      <div class="profile-cta">
        ${artisan && artisan.can_sell
          ? `<button class="pcta call" type="button" id="artisan-offer-product"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg> عرض منتج</button>`
          : ((artisan && artisan.phone) ? `<a class="pcta call" href="${esc(telHref(artisan.phone))}" aria-label="اتصل ب ${esc(artisan.name)}"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.4 2.1L8.1 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.6 2Z"/></svg> اتصل بالحرفي</a>` : '')}
        <button class="pcta request" type="button" id="artisan-request-service"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg> اطلب خدمة</button>
        <button class="pcta share" type="button" id="artisan-share"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg> شارك</button>
        <button class="pcta cert" type="button" id="certificate-btn">🎖️ شهادة</button>
      </div>

      <div class="profile-stats-grid">
        <div class="psg-item">
          <span class="rate-ring" style="--pct:${Math.round((avgNum / 5) * 100)}%"><span>${avg}</span></span>
          <small>المعدل</small>
        </div>
        <div class="psg-item"><strong>${myReviews.length}</strong><small>تقييم</small></div>
        <div class="psg-item"><strong>${myReviews.length ? satisfied + '%' : '—'}</strong><small>رضا</small></div>
        <div class="psg-item"><strong>${rank ? '#' + rank : '-'}</strong><small>في مدينتك</small></div>
      </div>

      <p class="motivate-line"><span aria-hidden="true">${motivate.emoji}</span> ${motivate.text}</p>

      <div class="artisan-tabs" role="tablist">
        <button class="at active" type="button" role="tab" aria-selected="true" data-atab="reviews">التقييمات</button>
        <button class="at" type="button" role="tab" aria-selected="false" data-atab="badges">الامتيازات</button>
        <button class="at" type="button" role="tab" aria-selected="false" data-atab="works">الأعمال</button>
      </div>
      <div class="artisan-panels">
        <div class="ap active ${myReviews.length > 5 ? 'collapsed' : ''}" role="tabpanel" aria-hidden="false" data-apanel="reviews">
          <div class="panel-mini-head">
            <strong>${avg}</strong>
            ${starsHtml(avgNum)}
            <span>(${myReviews.length} تقييم)</span>
          </div>
          ${myReviews.length
            ? myReviews.map((r, ri) => `
              <div class="review-row ${ri >= 5 ? 'extra' : ''}">
                <span class="review-avatar" aria-hidden="true">${esc(initials(r.user_name || '؟'))}</span>
                <div class="review-body">
                  <div class="review-head">
                    <strong>${esc(r.user_name || 'مستخدم')}</strong>
                    <small>${relTime(r.created_at)}</small>
                  </div>
                  <span class="stars-row">${starsHtml(r.rating)}</span>
                  ${r.comment ? `<p>${esc(r.comment)}</p>` : ''}
                </div>
              </div>`).join('') + (myReviews.length > 5 ? `<button class="panel-more" type="button" id="reviews-more">شوف كل التقييمات (${myReviews.length}) ▾</button>` : '')
            : '<div class="panel-empty"><span>⭐</span><p>ما كاين حتى تقييم بعد</p><small>أول تقييم يجيك غادي يبان هنا</small><button class="panel-more" type="button" id="rate-first">كن أول من يقيّم</button></div>'}
        </div>

        <div class="ap" role="tabpanel" aria-hidden="true" data-apanel="badges">
          ${allBadges.length
            ? `<div class="ach-progress">
                 <span>${owned.length} من ${allBadges.length}</span>
                 <div class="ach-bar"><span style="width:${Math.round((owned.length / allBadges.length) * 100)}%"></span></div>
               </div>
               <div class="badge-grid">
                 ${allBadges.map((b) => owned.includes(b.key)
                   ? `<button class="badge-tile on" type="button" data-badge="${esc(b.key)}"><span class="bt-icon">${badgeImg(b.key, b)}</span><span class="bt-label">${esc(b.label)}</span></button>`
                   : `<button class="badge-tile locked" type="button" data-badge="${esc(b.key)}"><span class="bt-icon">${badgeImg(b.key, b)}<span class="bt-lock">${lockImg()}</span></span><span class="bt-label">${esc(b.label)}</span>${badgeProgress(b.key, badgeCtx) ? `<span class="bt-goal">${esc(badgeProgress(b.key, badgeCtx))}</span>` : ''}</button>`).join('')}
               </div>
               <p class="badge-note" id="badge-note">اضغط على امتياز باش تعرف واش معناه.</p>`
            : '<p class="reviews-empty">ما كاين حتى امتياز.</p>'}
        </div>

        <div class="ap" role="tabpanel" aria-hidden="true" data-apanel="works">
          ${works.length
            ? `<div class="works-thumbs">${works.slice(0, 4).map((w, wi) => `<button class="work-thumb" type="button" data-work="${esc(w.url)}" aria-label="شوف الصورة ${wi + 1}"><img src="${esc(w.url)}" alt="" loading="lazy"></button>`).join('')}${works.length > 4 ? `<span class="works-count">+${works.length - 4}</span>` : ''}</div>`
            : '<p class="works-empty">ما عندك حتى صورة تاع الخدمة — زيدها في اللوحة باش الناس يثقو فيك أكثر.</p>'}
          <p class="works-hint">اضغط على أي صورة باش تشوفها كاملة.</p>
        </div>
      </div>`;
  }

  if (app && app.status === 'new') {
    area.innerHTML = `
      <div class="join-status">
        <div class="js-head">
          <span class="avatar js-avatar ${app.avatar ? 'avatar-photo' : palette(name)}" aria-hidden="true">${app.avatar ? `<img src="${esc(app.avatar)}" alt="">` : esc(initials(name))}</span>
          <span class="js-id">
            <strong>${esc(name)}</strong>
            <small>طلبك في المراجعة</small>
          </span>
          <span class="js-badge"><span class="dot"></span> قيد المراجعة</span>
        </div>
        <ol class="js-steps">
          <li class="done"><span class="js-dot"></span> أرسلت الطلب${app.at ? ` · <b>${relTime(new Date(app.at).toISOString())}</b>` : ''}</li>
          <li class="active"><span class="js-dot"></span> الإدارة كتراجع</li>
          <li><span class="js-dot"></span> القبول والتوثيق</li>
        </ol>
        <p class="js-note">غادي نتواصلو معاك إلا احتجنا شي معلومة. الطلب محفوظ حتى إلا سديت التطبيق.</p>
      </div>` + diag;
    return;
  }

  const rejected = !!(app && app.status === 'rejected');
  area.innerHTML = `
    <div class="join-cta">
      <span class="join-cta-art" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-2.4z"/></svg>
      </span>
      <h3>${rejected ? 'عاود أرسل طلبك' : 'ولّي حرفي معانا'}</h3>
      <p>${rejected ? 'ما تقبلش الطلب السابق. تقدر تعاود بمعلومات أحسن.' : 'سجل بروفيلك باش الناس فولايتك يلقاوك ويتواصلو معاك مباشرة.'}</p>
      <ul class="join-benefits">
        <li><span>✓</span> بروفيل بالاسم والحرفة والمدينة</li>
        <li><span>✓</span> اتصال وواتساب مباشر</li>
        <li><span>✓</span> تقييمات، امتيازات ومستوى</li>
      </ul>
      <button class="btn btn-primary btn-block" type="button" data-join-open>${rejected ? 'عاود أرسل الطلب' : 'طلب سجل كحرفي'}</button>
    </div>` + diag;
}

// استمارة التسجيل — كتفتح فالنافذة
function joinFormHtml(rejected) {
  return `
    ${rejected ? '<div class="join-rejected"><strong>ما تقبلش الطلب السابق.</strong> صحح المعلومات وأعد الإرسال.</div>' : ''}
    <form id="join-form" class="join-form join-form-modal" novalidate>
      <div class="form-grid">
        <label class="field"><span>الاسم <em>*</em></span><input name="name" maxlength="80" value="${esc(userName() || '')}" placeholder="سميتك الكاملة"></label>
        <label class="field"><span>التيليفون <em>*</em></span><input name="phone" inputmode="tel" maxlength="24" placeholder="06 00 00 00 00"></label>
        <label class="field"><span>الحرفة <em>*</em></span><select name="specialty"><option value="">اختار الحرفة</option>${state.specialties.map((s) => `<option value="${esc(s.label)}">${esc(s.label)}</option>`).join('')}</select></label>
        <div class="field"><span>المدينة</span>${cityCascadeHtml()}</div>
        <label class="field"><span>الحي</span><input name="neighborhood" maxlength="60" placeholder="الحي / المنطقة"></label>
        <label class="field"><span>سنوات الخبرة</span><input name="experience" type="number" min="0" max="70" value="0"></label>
        <div class="field field-full">
          <span>صورة البروفيل <em>*</em></span>
          <div class="avatar-picker" role="radiogroup" aria-label="اختار صورة البروفيل">
            ${AVATARS.map((src, i) => `<button type="button" class="avatar-choice" role="radio" aria-checked="false" data-avatar="${esc(src)}" aria-label="صورة ${i + 1}"><img src="${esc(src)}" alt="" loading="lazy"></button>`).join('')}${AVATAR_UPLOAD_TILE}
          </div>
          <input type="hidden" name="avatar" class="avatar-value" value="">
        </div>
        <label class="field field-full"><span>وصف قصير</span><textarea name="bio" rows="3" maxlength="500" placeholder="واش تعرف تدير، واش من الخدمات..."></textarea></label>
      </div>
      <div class="form-actions">
        <button class="btn btn-primary" type="submit">أرسل الطلب</button>
        <button class="btn btn-ghost" type="button" data-close>إلغاء</button>
      </div>
    </form>`;
}

function openJoinForm() {
  const slot = $('#join-form-slot');
  if (!slot) return;
  const app = myApplication();
  slot.innerHTML = joinFormHtml(!!(app && app.status === 'rejected'));
  openModal('join-modal');
}

// تبديل صورة البروفيل من الحساب
function openAvatarModal() {
  const me = findMyArtisan(myApplication() || {});
  const current = (me && me.avatar) || '';
  const picker = $('#avatar-modal-picker');
  const value = $('#avatar-modal-value');
  if (!picker || !value) return;
  value.value = current;
  picker.innerHTML = AVATARS.map((src, i) => `<button type="button" class="avatar-choice ${src === current ? 'selected' : ''}" role="radio" aria-checked="${src === current}" data-avatar="${esc(src)}" aria-label="صورة ${i + 1}"><img src="${esc(src)}" alt="" loading="lazy"></button>`).join('') + AVATAR_UPLOAD_TILE;
  openModal('avatar-modal');
}

async function saveAvatarChoice() {
  const chosen = $('#avatar-modal-value')?.value || '';
  if (!chosen) return toast('اختار صورة', 'error');
  if (!CLOUD || !CLOUD.url || !CLOUD.key) return toast('ما كاين حتى اتصال بالسحابة', 'error');
  const btn = $('#avatar-save-btn');
  if (btn) btn.disabled = true;
  try {
    const res = await fetch(cloudUrl('rpc/set_my_avatar'), {
      method: 'POST',
      headers: cloudHeaders(),
      body: JSON.stringify({ p_device: deviceId(), p_avatar: chosen }),
    });
    if (!res.ok) throw new Error('سحابة ' + res.status);
    const me = findMyArtisan(myApplication() || {});
    if (me) me.avatar = chosen;
    closeModal($('#avatar-modal'));
    renderJoin();
    toast('تبدلت صورة البروفيل ✅', 'success');
  } catch (err) {
    toast('ما قدرناش نبدلو الصورة. عاود من بعد.', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

// صورة المستخدم العادي: نختارو رجل/مرأة ومن بعد الصورة
function openUserAvatarPicker() {
  $('#gender-step')?.classList.remove('hidden');
  $('#gender-picker')?.classList.add('hidden');
  // رقم النسخة المثبتة (باش تعرف واش التطبيق محدّث)
  const versionEl = $('#app-version');
  if (versionEl) {
    let v = '';
    try { v = window.AndroidBridge && window.AndroidBridge.getAppVersion ? window.AndroidBridge.getAppVersion() : ''; } catch { v = ''; }
    versionEl.textContent = v ? 'النسخة المثبتة: ' + v : 'نسخة الويب';
  }
  const nameInput = $('#user-name-input');
  if (nameInput) nameInput.value = userName() || '';
  const current = userAvatar();
  const value = $('#user-avatar-value');
  if (value) value.value = current ? current.src : '';
  // إلا كانت عندو صورة، نبانو الصور ديال نوعها مباشرة
  if (current && current.src) {
    showGenderPicker(current.gender || (String(current.src).includes('/women/') ? 'women' : 'men'));
    const selected = $$('#user-avatar-picker .avatar-choice').find((b) => b.dataset.avatar === current.src);
    if (selected) selected.click();
  }
  const place = $('#user-place');
  if (place) place.innerHTML = cityCascadeHtml(myPlaceCity());
  openModal('user-avatar-modal');
}

function showGenderPicker(gender) {
  const list = gender === 'women' ? AVATARS_WOMEN : AVATARS_MEN;
  const current = userAvatar();
  $('#gender-step')?.classList.add('hidden');
  $('#gender-picker')?.classList.remove('hidden');
  $('#gender-actions')?.classList.remove('hidden');
  const label = $('#gender-label');
  if (label) label.textContent = gender === 'women' ? 'صور النساء' : 'صور الرجال';
  const picker = $('#user-avatar-picker');
  if (!picker) return;
  picker.dataset.gender = gender;
  picker.innerHTML = list.map((src, i) => {
    const on = !!(current && current.src === src);
    return `<button type="button" class="avatar-choice ${on ? 'selected' : ''}" role="radio" aria-checked="${on}" data-avatar="${esc(src)}" aria-label="صورة ${i + 1}"><img src="${esc(src)}" alt="" loading="lazy"></button>`;
  }).join('') + AVATAR_UPLOAD_TILE;
  const value = $('#user-avatar-value');
  if (value) value.value = current && list.includes(current.src) ? current.src : '';
}

function saveUserAvatar() {
  const name = ($('#user-name-input')?.value || '').trim();
  const src = $('#user-avatar-value')?.value || '';
  const gender = $('#user-avatar-picker')?.dataset.gender || 'men';
  const city = $('#user-place .cascade-value')?.value || '';
  if (name.length >= 2) setUserName(name);
  if (src) writeJson(USER_AVATAR_KEY, { src, gender });
  if (city) friendsProfile.city = city;
  if (CLOUD && CLOUD.url && CLOUD.key) {
    const push = async () => {
      if (city) await cloudRpc('set_my_place', { p_device: deviceId(), p_city: city });
      await cloudRpc('friend_register', { p_device: deviceId(), p_name: name || userName() || 'مستخدم', p_avatar: src || (userAvatar() && userAvatar().src) || '' });
    };
    push().catch(() => {});
  }
  closeModal($('#user-avatar-modal'));
  renderJoin();
  toast('تسجلت المعلومات ✅', 'success');
}

// نافذة الرسائل (الدردشات)
async function openMessages() {
  openModal('messages-modal');
  // شفناهم: نمسحو العدد ونعلموهم مقروءين
  const countEl = $('#chat-count');
  if (countEl) {
    countEl.textContent = '0';
    countEl.classList.add('hidden');
  }
  cloudRpc('mark_messages_read', { p_device: deviceId() }).catch(() => {});
  const searchEl = $('#messages-search');
  if (searchEl) searchEl.value = '';
  const box = $('#messages-list');
  if (!box) return;
  box.innerHTML = '<p class="friends-note">راه يجيب...</p>';
  try {
    const rows = await cloudRpc('my_friends', { p_device: deviceId() });
    const list = Array.isArray(rows) ? rows : [];
    box.innerHTML = list.length
      ? list.map((fr) => `
        <div class="friend-row">
          <button class="friend-main" type="button" data-chat="${esc(fr.friend_ref)}" data-name="${esc(fr.name || '')}" data-avatar="${esc(fr.avatar || '')}" data-specialty="${esc(fr.specialty || '')}" data-kind="${esc(fr.kind || '')}">
            <span class="avatar-wrap">${friendPhoto(fr)}${fr.online ? '<span class="online-dot" title="متصل دابا"></span>' : ''}</span>
            <span class="friend-row-body">
              <strong>${esc(fr.name || 'صديق')} ${verifiedOf(fr.friend_ref)}${fr.unread ? ` <span class="friend-unread">${fr.unread}</span>` : ''}</strong>
              <small>${esc(fr.last_message || fr.specialty || 'بدا الدردشة')}</small>
            </span>
            <span class="friend-row-time">${fr.last_at ? relTime(fr.last_at) : ''}</span>
          </button>
        </div>`).join('')
      : '<p class="friends-note">ما عندك حتى صديق بعد. زيد صديق من تبويب «أصدقاء».</p>';
  } catch {
    box.innerHTML = '<p class="friends-note">ما قدرناش نحمّلو الرسائل. تحقق من الإنترنت.</p>';
  }
}

// شهادة الحرفي
function certData() {
  const app = myApplication() || {};
  const artisan = findMyArtisan(app);
  const name = (artisan && artisan.name) || userName() || 'حرفي';
  const specialty = (artisan && artisan.specialty) || '';
  const city = (artisan && artisan.city) || '';
  const reviews = (state.reviews || []).filter((r) => artisan && r.artisan_id === artisan.id).length;
  const score = reviews * 2 + Number((artisan && artisan.experience) || 0);
  const level = score >= 40 ? 'أسطورة' : score >= 16 ? 'خبير' : score >= 6 ? 'محترف' : 'مبتدئ';
  const icon = score >= 40 ? '👑' : score >= 16 ? '🏅' : score >= 6 ? '🔧' : '🌱';
  const serial = artisan ? String(parseInt(artisan.id.replace(/-/g, '').slice(0, 4), 16) % 1000).padStart(3, '0') : '000';
  return { name, specialty, city, level, icon, serial, date: new Date().toLocaleDateString('ar-DZ') };
}

function openCertificate() {
  const data = certData();
  const box = $('#cert-preview');
  if (box) {
    box.innerHTML = `
      <div class="cert-card">
        <span class="cert-brand">حرفي</span>
        <span class="cert-title">شهادة حرفي معتمد</span>
        <span class="cert-name">${esc(data.name)}</span>
        <span class="cert-spec">${esc(data.specialty)}${data.city ? ' · ' + esc(data.city) : ''}</span>
        <span class="cert-level">${data.icon} ${esc(data.level)}</span>
        <span class="cert-foot"><b>N° ${esc(data.serial)}</b><span>${esc(data.date)}</span></span>
      </div>`;
  }
  openModal('cert-modal');
}

function certCanvas(data) {
  const c = document.createElement('canvas');
  c.width = 1080;
  c.height = 1350;
  const x = c.getContext('2d');
  const bg = x.createLinearGradient(0, 0, 1080, 1350);
  bg.addColorStop(0, '#1E3A5F');
  bg.addColorStop(1, '#0F2440');
  x.fillStyle = bg;
  x.fillRect(0, 0, 1080, 1350);
  x.strokeStyle = '#FF7A00';
  x.lineWidth = 10;
  x.strokeRect(40, 40, 1000, 1270);
  x.strokeStyle = 'rgba(255,255,255,.18)';
  x.lineWidth = 3;
  x.strokeRect(70, 70, 940, 1210);
  x.textAlign = 'center';
  x.direction = 'rtl';
  x.fillStyle = '#FF7A00';
  x.font = 'bold 44px "Segoe UI", Tahoma, sans-serif';
  x.fillText('حرفي', 540, 220);
  x.fillStyle = '#FFFFFF';
  x.font = 'bold 74px "Segoe UI", Tahoma, sans-serif';
  x.fillText('شهادة حرفي معتمد', 540, 360);
  x.fillStyle = '#FFB067';
  x.font = 'bold 96px "Segoe UI", Tahoma, sans-serif';
  x.fillText(data.name, 540, 620);
  x.strokeStyle = '#FF7A00';
  x.lineWidth = 4;
  x.beginPath();
  x.moveTo(340, 700);
  x.lineTo(740, 700);
  x.stroke();
  x.fillStyle = '#FFFFFF';
  x.font = '48px "Segoe UI", Tahoma, sans-serif';
  x.fillText(data.specialty + (data.city ? ' · ' + data.city : ''), 540, 800);
  x.fillStyle = '#FF7A00';
  x.font = 'bold 52px "Segoe UI", Tahoma, sans-serif';
  x.fillText(data.level, 540, 920);
  x.fillStyle = 'rgba(255,255,255,.66)';
  x.font = '34px "Segoe UI", Tahoma, sans-serif';
  x.fillText('N° ' + data.serial + ' · ' + data.date, 540, 1180);
  x.fillText('منصة الحرفيين والخدمات · تخمارت، الجزائر', 540, 1240);
  return c;
}

function downloadCert() {
  const c = certCanvas(certData());
  const a = document.createElement('a');
  a.href = c.toDataURL('image/png');
  a.download = 'bricol-certificate.png';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

async function shareCert() {
  const c = certCanvas(certData());
  const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/png'));
  const file = blob && new File([blob], 'bricol-certificate.png', { type: 'image/png' });
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'شهادة حرفي' });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  toast('المشاركة ما متوفرةش فهاد التطبيق — حمّل الصورة', 'error');
}

async function submitJoin(e) {
  e.preventDefault();
  const form = e.target;
  const fd = new FormData(form);
  const data = {
    id: (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'app-' + Date.now() + '-' + Math.random().toString(16).slice(2),
    device_id: deviceId(),
    name: String(fd.get('name') || '').trim(),
    phone: String(fd.get('phone') || '').trim(),
    specialty: String(fd.get('specialty') || ''),
    city: String(fd.get('city') || ''),
    neighborhood: String(fd.get('neighborhood') || '').trim(),
    experience: Number(fd.get('experience') || 0),
    bio: String(fd.get('bio') || '').trim(),
    avatar: String(fd.get('avatar') || ''),
    status: 'new',
    artisan_id: null,
  };
  if (data.name.length < 2) return toast('كتب سميتك', 'error');
  if (!PHONE_RE.test(data.phone)) return toast('رقم التيليفون ماشي صحيح', 'error');
  if (!data.specialty) return toast('اختار الحرفة', 'error');
  if (!data.avatar) return toast('اختار صورة البروفيل باش نتعرفو عليك', 'error');

  // ممنوع جوج طلبات من نفس الهاتف
  const existingRow = await findApplicationByDevice();
  if (existingRow) {
    saveApplication({ id: existingRow.id, at: Date.now(), status: existingRow.status, artisan_id: existingRow.artisan_id, avatar: existingRow.avatar || '' });
    closeModal($('#join-modal'));
    renderJoin();
    toast('عندك طلب من قبل من هاد الهاتف', 'error', 4500);
    return;
  }

  const btn = form.querySelector('button[type="submit"]');
  if (btn) { btn.disabled = true; btn.textContent = 'راه يبعث...'; }
  try {
    await cloudPost('applications', data);
    saveApplication({ id: data.id, at: Date.now(), status: 'new', artisan_id: null, avatar: data.avatar });
    closeModal($('#join-modal'));
    renderJoin();
    toast('تبعث طلبك — راح نراجعوه', 'success');
  } catch (err) {
    const msg = String((err && err.message) || '');
    if (/duplicate key|unique|23505/i.test(msg)) toast('هاد رقم الهاتف مستعمل من حساب آخر', 'error', 5000);
    else toast('ما قدرناش نبعثو الطلب. تحقق من الإنترنت.', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'أرسل الطلب'; }
  }
}

// منطقة رفع صورة المنتج: اختيار / سحب وإفلات / معاينة / حذف
function initOfferUpload() {
  const input = $('#offer-photo');
  const box = $('#offer-upload-box');
  if (!input || !box) return;

  const showFile = (file) => {
    const preview = $('#offer-photo-preview');
    const title = $('#offer-upload-title');
    const remove = $('#offer-photo-remove');
    if (!file) {
      preview?.classList.add('hidden');
      remove?.classList.add('hidden');
      box.classList.remove('has-image');
      if (title) title.textContent = 'زيد صورة المنتج';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = preview?.querySelector('img');
      if (img) img.src = String(reader.result || '');
      preview?.classList.remove('hidden');
      remove?.classList.remove('hidden');
      box.classList.add('has-image');
      if (title) title.textContent = 'بدّل الصورة';
    };
    reader.readAsDataURL(file);
  };

  input.addEventListener('change', (e) => showFile(e.target.files && e.target.files[0]));

  ['dragenter', 'dragover'].forEach((ev) => box.addEventListener(ev, (e) => {
    e.preventDefault();
    box.classList.add('drag');
  }));
  ['dragleave', 'drop'].forEach((ev) => box.addEventListener(ev, (e) => {
    e.preventDefault();
    box.classList.remove('drag');
  }));
  box.addEventListener('drop', (e) => {
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!file) return;
    try { input.files = e.dataTransfer.files; } catch { /* ignore */ }
    showFile(file);
  });

  $('#offer-photo-remove')?.addEventListener('click', () => {
    input.value = '';
    showFile(null);
  });
}

// عرض منتج للبيع من الحرفي (كيتشاف فلوحة التحكم قبل النشر)
function openOfferModal() {
  const form = $('#offer-form');
  if (form) form.reset();
  $('#offer-photo-preview')?.classList.add('hidden');
  $('#offer-photo-remove')?.classList.add('hidden');
  $('#offer-upload-box')?.classList.remove('has-image');
  const uploadTitle = $('#offer-upload-title');
  if (uploadTitle) uploadTitle.textContent = 'زيد صورة المنتج';
  const artisan = findMyArtisan(myApplication() || {});
  const phone = $('#offer-phone');
  if (phone && artisan && artisan.phone) phone.value = artisan.phone;
  openModal('offer-modal');
}

// تصغير الصورة قبل الرفع (باش ما تكونش ثقيلة فالتليفون)
function resizeImage(file, maxSize = 1000, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        const scale = Math.min(1, maxSize / Math.max(width, height));
        width = Math.round(width * scale);
        height = Math.round(height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function uploadOfferImage(file) {
  if (!CLOUD || !CLOUD.url || !CLOUD.key) throw new Error('ما كاين حتى اتصال بالسحابة');
  const dataUrl = await resizeImage(file);
  const base64 = dataUrl.replace(/^data:[^,]+,/, '');
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const objectPath = 'offers/' + Date.now() + '-' + Math.random().toString(16).slice(2, 8) + '.jpg';
  const base = CLOUD.url.replace(/\/+$/, '');
  const res = await fetch(base + '/storage/v1/object/works/' + objectPath, {
    method: 'POST',
    headers: {
      apikey: CLOUD.key,
      Authorization: 'Bearer ' + CLOUD.key,
      'Content-Type': 'image/jpeg',
      'x-upsert': 'true',
    },
    body: bytes,
  });
  if (!res.ok) throw new Error('ما قدرناش نرفعو الصورة');
  return base + '/storage/v1/object/public/works/' + objectPath;
}

async function submitOffer(e) {
  e.preventDefault();
  const form = e.currentTarget;
  const fd = new FormData(form);
  const app = myApplication() || {};
  const artisan = findMyArtisan(app);
  const payload = {
    artisan_id: (artisan && artisan.id) || app.artisan_id || '',
    artisan_name: (artisan && artisan.name) || userName() || '',
    phone: String(fd.get('phone') || '').trim() || ((artisan && artisan.phone) || ''),
    name: String(fd.get('name') || '').trim(),
    price: String(fd.get('price') || '').trim(),
    description: String(fd.get('description') || '').trim(),
    image_url: '',
    status: 'new',
  };
  if (payload.name.length < 2) return toast('كتب اسم المنتج', 'error');
  // حماية: إلا تلغات صلاحية البيع ما نخليوهش يبعث
  if (!artisan || !artisan.can_sell) return toast('صلاحية البيع ما مفعّلةش عندك دابا', 'error', 4000);
  if (!CLOUD || !CLOUD.url || !CLOUD.key) return toast('ما كاين حتى اتصال بالسحابة', 'error');
  const btn = form.querySelector('button[type="submit"]');
  if (btn) { btn.disabled = true; }
  try {
    const photo = $('#offer-photo')?.files && $('#offer-photo').files[0];
    if (photo) {
      if (btn) btn.textContent = 'راه يرفع الصورة...';
      // إلا فشلت الصورة، نبعثو العرض بلا صورة بدل ما يضيع كامل
      try {
        payload.image_url = await uploadOfferImage(photo);
      } catch (e) {
        toast('ما قدرناش نرفعو الصورة — غادي نبعثو العرض بلا صورة', 'error', 4000);
      }
    }
    await cloudPost('product_offers', payload);
    closeModal($('#offer-modal'));
    toast('تبعث العرض — راح نراجعوه وننشروه فالمتجر', 'success', 4500);
  } catch (err) {
    toast('ما قدرناش نبعثو العرض. تحقق من الإنترنت.', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'أرسل العرض'; }
  }
}

function openWorks(artisanId, name) {
  const works = (state.works || []).filter((w) => w.artisan_id === artisanId);
  $('#works-modal-title').textContent = 'أعمال ' + name;
  $('#works-modal-sub').textContent = works.length + ' صورة';
  $('#works-gallery').innerHTML = works.map((w) => `<img src="${esc(w.url)}" alt="" loading="lazy">`).join('')
    || '<p>ما كاين حتى صورة.</p>';
  openModal('works-modal');
}

// ---------------------------------------------------------------------------
// نافذة الطلب
// ---------------------------------------------------------------------------
function openRequest(specialty = '') {
  const select = $('#request-specialty');
  select.innerHTML = `<option value="">اختار الخدمة (اختياري)</option>` +
    state.specialties.map((s) => `<option value="${esc(s.label)}" ${s.label === specialty ? 'selected' : ''}>${s.emoji} ${esc(s.label)}</option>`).join('');
  const cityBox = $('#request-city');
  if (cityBox) cityBox.innerHTML = cityCascadeHtml();
  openModal('request-modal');
}

let pendingRequest = null;

async function submitRequest(e) {
  e.preventDefault();
  const form = e.currentTarget;
  const fd = new FormData(form);
  const data = {
    client_name: String(fd.get('client_name') || '').trim(),
    client_phone: String(fd.get('client_phone') || '').trim(),
    specialty: String(fd.get('specialty') || ''),
    city: String(fd.get('city') || '').trim(),
    message: String(fd.get('message') || '').trim(),
    device_id: deviceId(),
  };

  const errors = [];
  const nameEl = form.elements.client_name;
  const phoneEl = form.elements.client_phone;
  const msgEl = form.elements.message;
  [nameEl, phoneEl, msgEl].forEach((el) => el.classList.remove('invalid'));
  if (data.client_name.length < 2) { errors.push('كتب سميتك'); nameEl.classList.add('invalid'); }
  if (!PHONE_RE.test(data.client_phone)) { errors.push('رقم التيليفون ماشي صحيح'); phoneEl.classList.add('invalid'); }
  if (data.message.length < 5) { errors.push('وصف الخدمة اللي تحتاجها'); msgEl.classList.add('invalid'); }
  if (errors.length) {
    toast(errors[0], 'error');
    return;
  }

  pendingRequest = data;
  showArtisanPicker(data);
}

// نافذة اختيار الحرفي (نفس البلدية، ونفس الحرفة قبل، الأعلى تقييماً)
function showArtisanPicker(data) {
  const city = data.city || '';
  const spec = data.specialty || '';
  const here = city ? dairaOfCommune(city) : null;
  const all = (state.artisans || []).filter((a) => a.status !== 'hidden');
  const matchSpec = (a) => !spec || a.specialty === spec;
  const wilayaCommunes = here ? here.wilaya.dairas.reduce((acc, da) => acc.concat(da.communes), []) : [];

  let rows = [];
  let sub = 'ما لقيناش حرفيين فهاد المنطقة — الطلب غادي يوصل للإدارة.';
  if (city) {
    const sameCommune = all.filter((a) => a.city === city);
    const dairaRows = here ? all.filter((a) => here.daira.communes.includes(a.city)) : [];
    const wilayaRows = here ? all.filter((a) => wilayaCommunes.includes(a.city)) : [];
    const tries = [
      { rows: sameCommune.filter(matchSpec), scope: 'نفس البلدية' },
      { rows: dairaRows.filter(matchSpec), scope: 'نفس الدائرة' },
      { rows: wilayaRows.filter(matchSpec), scope: 'نفس الولاية' },
      { rows: sameCommune, scope: 'نفس البلدية' },
    ];
    const fi = tries.findIndex((t) => t.rows.length);
    if (fi > -1) {
      rows = tries[fi].rows;
      const scope = tries[fi].scope;
      sub = fi === 3 && spec
        ? `ما لقيناش ${spec} فديك المنطقة — هادو حرفيين من ${scope}، الأعلى تقييماً.`
        : `حرفيين${spec ? ' ' + spec : ''} من ${scope}، الأعلى تقييماً.`;
    }
  }
  rows = rows.sort((a, b) => b.reputation - a.reputation || b.reviews - a.reviews).slice(0, 4);

  const subEl = $('#pick-artisan-sub');
  if (subEl) subEl.textContent = sub;
  const list = $('#pick-artisan-list');
  if (list) {
    list.innerHTML = rows.length
      ? rows.map((a) => `
        <button class="pick-row" type="button" data-pick="${esc(a.id)}" data-phone="${esc(a.phone || '')}">
          <span class="avatar-wrap">${artisanAvatar(a)}</span>
          <span class="pick-body">
            <strong>${esc(a.name)} ${a.verified ? verifiedSvg : ''}</strong>
            <small>${esc(a.specialty || '')}${a.city ? ' · ' + esc(a.city) : ''}</small>
            <span class="stars-row">${starsHtml(a.reputation)}<b class="rating-num">${Number(a.reputation).toFixed(1)}</b><span class="reviews-count">(${a.reviews})</span></span>
          </span>
          <span class="pick-cta">اختار</span>
        </button>`).join('')
      : '<p class="friends-note">ما كاين حتى حرفي فهاد المنطقة.</p>';
  }
  openModal('pick-artisan-modal');
}

// إرسال الطلب (محلي ولا سحابي)
async function sendRequestData(data) {
  try {
    await api('/api/requests', { method: 'POST', body: JSON.stringify(data) });
    saveMyRequest({ at: Date.now(), specialty: data.specialty, city: data.city, status: 'sent' });
    toast('وصلنا الطلب تاعك! راح نتواصلو معاك قريب.', 'success', 4200);
  } catch (err) {
    if (err.offline) {
      let sent = false;
      try {
        await cloudPost('requests', data);
        sent = true;
      } catch { /* نسجلوه محلياً */ }
      if (!sent) queueOffline('request', data);
      saveMyRequest({ at: Date.now(), specialty: data.specialty, city: data.city, status: sent ? 'sent' : 'pending' });
      renderPending();
      toast(
        sent ? 'تبعثت طلبك للسحابة' : 'تسجل الطلب في التيليفون — راح يتبعث ملي يرجع الإنترنت',
        sent ? 'success' : 'error',
        5200
      );
    } else {
      toast(err.message, 'error');
    }
  }
}

async function pickArtisan(btn) {
  const data = pendingRequest;
  if (!data) return;
  pendingRequest = null;
  const artisanId = btn.dataset.pick || '';
  const phone = btn.dataset.phone || '';
  const artisan = (state.artisans || []).find((a) => a.id === artisanId);
  closeModal($('#pick-artisan-modal'));
  closeModal($('#request-modal'));
  $('#request-form')?.reset();

  // واتساب دغيا (بضغطة المستخدم)
  if (phone) {
    const text = [
      `السلام عليكم ${artisan ? artisan.name : ''}، عندي طلب خدمة من تطبيق حرفي:`,
      `الاسم: ${data.client_name}`,
      `التيليفون: ${data.client_phone}`,
      data.specialty ? `الخدمة: ${data.specialty}` : '',
      data.city ? `المدينة: ${data.city}` : '',
      `الوصف: ${data.message}`,
    ].filter(Boolean).join('\n');
    window.open(waHref(phone) + '?text=' + encodeURIComponent(text), '_blank');
  }

  await sendRequestData({ ...data, artisan_id: artisanId });
  // إشعار الحرفي فحسابو
  if (artisanId) {
    cloudRpc('notify_request', { p_device: deviceId(), p_artisan: artisanId, p_body: data.message.slice(0, 80) }).catch(() => {});
  }
}

async function sendRequestWithoutArtisan() {
  const data = pendingRequest;
  if (!data) return;
  pendingRequest = null;
  closeModal($('#pick-artisan-modal'));
  closeModal($('#request-modal'));
  $('#request-form')?.reset();
  await sendRequestData(data);
}

// ---------------------------------------------------------------------------
// الأحداث
// ---------------------------------------------------------------------------
let searchTimer = null;
function bindEvents() {
  const searchInput = $('#search');
  const searchClear = $('#search-clear');
  const updateSearchClear = () => searchClear && searchClear.classList.toggle('hidden', !searchInput.value);

  searchInput.addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    const value = e.target.value;
    updateSearchClear();
    searchTimer = setTimeout(() => {
      state.q = value;
      renderArtisans();
      if (isMobile() && value.trim().length >= 2) setScreen('artisans');
    }, 140);
  });

  searchInput.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    state.q = e.target.value;
    renderArtisans();
    if (isMobile()) setScreen('artisans');
    else document.getElementById('artisans').scrollIntoView({ behavior: 'smooth', block: 'start' });
    e.target.blur();
  });

  searchClear?.addEventListener('click', () => {
    searchInput.value = '';
    state.q = '';
    renderArtisans();
    updateSearchClear();
    searchInput.focus();
  });

  // البحث داخل واجهة الخدمات
  $('#service-search')?.addEventListener('input', renderSpecialties);

  $('#city-filter').addEventListener('change', (e) => {
    state.city = e.target.value;
    renderArtisans();
  });

  $('#sort-filter').addEventListener('change', (e) => {
    state.sort = e.target.value;
    renderArtisans();
  });

  // النقر على تخصص (شبكة أو شيبس)
  document.addEventListener('click', (e) => {
    const favFilter = e.target.closest('[data-fav-filter]');
    if (favFilter) {
      state.favOnly = !state.favOnly;
      renderSpecialties();
      renderArtisans();
      return;
    }
    const target = e.target.closest('[data-specialty]');
    if (!target || target.closest('#request-modal')) return;
    if (!target.classList.contains('specialty-card') && !target.classList.contains('chip') && !target.classList.contains('quick-item')) return;
    state.specialty = target.dataset.specialty;
    if (!state.specialty) state.favOnly = false;
    renderSpecialties();
    renderArtisans();
    if (target.classList.contains('specialty-card')) {
      if (isMobile()) setScreen('artisans');
      else document.getElementById('artisans').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  // المفضلة: القلب فالكروت وفالنافذة
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-fav]');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    const id = btn.dataset.fav;
    const on = toggleFav(id);
    $$('[data-fav]').forEach((b) => {
      if (b.dataset.fav !== id) return;
      b.classList.toggle('on', on);
      const svg = b.querySelector('svg');
      if (svg) svg.setAttribute('fill', on ? 'currentColor' : 'none');
    });
    toast(on ? 'تزاد فالمفضلة ❤️' : 'تحيد من المفضلة', 'success', 1800);
    if (state.favOnly) renderArtisans();
  });

  // مفضلة المنتجات
  document.addEventListener('click', (e) => {
    const fav = e.target.closest('[data-fav-product]');
    if (!fav) return;
    e.preventDefault();
    e.stopPropagation();
    const on = toggleProductFav(fav.dataset.favProduct);
    $$('[data-fav-product]').forEach((b) => {
      if (b.dataset.favProduct !== fav.dataset.favProduct) return;
      b.classList.toggle('on', on);
      b.textContent = on ? '❤️' : '♡';
    });
  });

  // فتح بطاقة حرفي
  const list = $('#artisan-list');
  list.addEventListener('click', (e) => {
    if (e.target.closest('a')) return;
    if (e.target.closest('[data-fav]')) return;
    const card = e.target.closest('.artisan-card');
    if (card) openArtisan(card.dataset.id);
  });
  list.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const card = e.target.closest('.artisan-card');
    if (card && !e.target.closest('a')) {
      e.preventDefault();
      openArtisan(card.dataset.id);
    }
  });

  ['#header-request-btn', '#cta-request-btn', '#empty-request-btn', '#services-request-btn', '#home-request-btn'].forEach((sel) => {
    const el = $(sel);
    if (el) el.addEventListener('click', () => openRequest(''));
  });

  // الإشعارات
  $('#notif-btn')?.addEventListener('click', openNotifications);  $('#notif-list')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-notif]');
    if (!btn) return;
    const action = btn.dataset.notif;
    if (action === 'friend-accept' || action === 'friend-decline') {
      await respondFriend(btn.dataset.id, action === 'friend-accept');
      openNotifications();
      return;
    }
    closeModal($('#notif-modal'));
    if (action === 'update') {
      const url = btn.dataset.apk;
      const bridge = window.AndroidBridge;
      if (bridge && bridge.installUpdate && url) bridge.installUpdate(url);
      else if (url) window.open(url, '_blank');
    } else if (action === 'news') {
      setScreen('news');
      if (btn.dataset.post) openPost(btn.dataset.post);
      else window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (action === 'store' || action === 'friends') {
      setScreen(action);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      setScreen('request');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });

  $('#onboard-next')?.addEventListener('click', () => {
    if (onboardStep < ONBOARD.length - 1) {
      onboardStep++;
      renderOnboarding();
    } else {
      finishOnboarding();
    }
  });
  $('#onboard-skip')?.addEventListener('click', finishOnboarding);
  document.addEventListener('click', (e) => {
    const item = e.target.closest('#product-view-body [data-view-product]');
    if (item) openProductView(item.dataset.viewProduct);
  });

  // الرسائل من الهيدر
  $('#header-chat-btn')?.addEventListener('click', () => {
    // إلا كان راسل الحرفي مثبّت: نفتحوه مباشرة
    const bridge = window.AndroidBridge;
    if (bridge && bridge.openUrl) {
      let opened = false;
      try { opened = bridge.openUrl('rassil://'); } catch { opened = false; }
      if (opened) return;
    }
    openModal('messenger-modal');
  });
  $('#ms-promo-open')?.addEventListener('click', () => {
    closeModal($('#messenger-modal'));
    openMessages();
  });
  $('#ms-promo-download')?.addEventListener('click', () => {
    const url = 'https://raw.githubusercontent.com/hmachikh16-boop/brikol-takhmarat/main/public/downloads/messenger.apk';
    const bridge = window.AndroidBridge;
    if (bridge && bridge.installUpdate) bridge.installUpdate(url);
    else window.open(url, '_blank');
  });
  $('#header-friends-btn')?.addEventListener('click', () => {
    setScreen('friends');
    const el = $('#friends-count');
    if (el) {
      el.textContent = '0';
      el.classList.add('hidden');
    }
    cloudRpc('mark_friend_requests_seen', { p_device: deviceId() }).catch(() => {});
  });
  $('#confirm-ok')?.addEventListener('click', () => {
    closeModal($('#confirm-modal'));
    if (confirmResolve) confirmResolve(true);
    confirmResolve = null;
  });
  $('#confirm-modal')?.addEventListener('click', (e) => {
    if (!e.target.closest('[data-close]')) return;
    if (confirmResolve) confirmResolve(false);
    confirmResolve = null;
  });
  // الخصوصية
  $('#privacy-open')?.addEventListener('click', () => showPrivacy(false));
  $('#erase-data-btn')?.addEventListener('click', eraseMyData);
  $('#privacy-accept')?.addEventListener('click', () => {
    try { localStorage.setItem(PRIVACY_KEY, '1'); } catch { /* ignore */ }
    closeModal($('#privacy-modal'));
    if (!userName()) openNamePrompt();
  });
  $('#privacy-decline')?.addEventListener('click', () => {
    try { localStorage.setItem(PRIVACY_KEY, '0'); } catch { /* ignore */ }
    closeModal($('#privacy-modal'));
  });
  $('#schema-banner-x')?.addEventListener('click', () => {
    $('#schema-banner')?.classList.add('hidden');
    try { sessionStorage.setItem('bricol_schema_warned', 'off'); } catch { /* ignore */ }
  });
  $('#update-banner-btn')?.addEventListener('click', () => {
    if (!appUpdateInfo) return;
    const bridge = window.AndroidBridge;
    if (bridge && bridge.installUpdate && appUpdateInfo.apkUrl) bridge.installUpdate(appUpdateInfo.apkUrl);
    else if (appUpdateInfo.apkUrl) window.open(appUpdateInfo.apkUrl, '_blank');
  });
  $('#update-banner-x')?.addEventListener('click', () => {
    $('#update-banner')?.classList.add('hidden');
    try { if (appUpdateInfo) sessionStorage.setItem('bricol_update_off', String(appUpdateInfo.version)); } catch { /* ignore */ }
  });
  window.addEventListener('online', updateOnlineState);
  window.addEventListener('offline', updateOnlineState);
  window.addEventListener('resize', scheduleFit);
  window.addEventListener('orientationchange', scheduleFit);
  // هزة خفيفة عند الأزرار
  document.addEventListener('click', (e) => {
    if (e.target.closest('.btn, .bottom-nav button, .pcta, .head-circle, .post-act, .hrc-btn, .product-fav')) haptic(6);
  }, { passive: true });  $('#messages-list')?.addEventListener('click', (e) => {
    const row = e.target.closest('[data-chat]');
    if (!row) return;
    // إلا كان راسل الحرفي مثبّت: نفتحوه مباشرة على المحادثة
    const bridge = window.AndroidBridge;
    if (bridge && bridge.openUrl) {
      let opened = false;
      try {
        opened = bridge.openUrl('rassil://chat?ref=' + encodeURIComponent(row.dataset.chat || '') + '&name=' + encodeURIComponent(row.dataset.name || ''));
      } catch { opened = false; }
      if (opened) {
        closeModal($('#messages-modal'));
        return;
      }
    }
    closeModal($('#messages-modal'));
    openChat(row);
  });
  $('#messages-search')?.addEventListener('input', (e) => {
    const q = normalizeText(e.target.value);
    $$('#messages-list .friend-row').forEach((row) => {
      const name = normalizeText(row.querySelector('.friend-row-body strong')?.textContent || '');
      row.classList.toggle('hidden', !!q && !name.includes(q));
    });
  });

  // الأصدقاء والدردشة
  $('#friends-refresh')?.addEventListener('click', loadFriends);
  $('#friend-add-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    addFriend($('#friend-code-input')?.value);
  });
  $('[data-copy-code]')?.addEventListener('click', copyFriendCode);
  $('[data-share-code]')?.addEventListener('click', shareFriendCode);
  $('#friends-list')?.addEventListener('click', async (e) => {
    const rm = e.target.closest('[data-remove-ref]');
    const bl = e.target.closest('[data-block-ref]');
    if (rm || bl) {
      const ref = (rm || bl).dataset.removeRef || (rm || bl).dataset.blockRef;
      try {
        await cloudRpc(rm ? 'remove_friend' : 'block_friend', { p_device: deviceId(), p_ref: ref });
        toast(rm ? 'تحيد الصديق' : 'تحظر الصديق', 'success', 2200);
        loadFriends();
      } catch { toast('وقع مشكل', 'error'); }
      return;
    }
    const row = e.target.closest('[data-chat]');
    if (row) openChat(row);
  });
  $('#friend-requests')?.addEventListener('click', (e) => {
    const ok = e.target.closest('[data-fr-accept]');
    const no = e.target.closest('[data-fr-decline]');
    const cancel = e.target.closest('[data-fr-cancel]');
    if (ok) respondFriend(ok.dataset.frAccept, true);
    else if (no) respondFriend(no.dataset.frDecline, false);
    else if (cancel) cancelFriendRequest(cancel.dataset.frCancel);
  });
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-fa]');
    if (btn) runFriendAction(btn);
  });
  $('#friend-place-btn')?.addEventListener('click', () => {
    const picker = $('#friend-place-picker');
    if (!picker) return;
    if (picker.classList.contains('hidden')) {
      const slot = $('#friend-place-city');
      if (slot && !slot.querySelector('.city-cascade')) slot.innerHTML = cityCascadeHtml(myPlaceCity());
      picker.classList.remove('hidden');
    } else {
      picker.classList.add('hidden');
    }
  });
  $('#friend-place-save')?.addEventListener('click', savePlace);
  $('#friend-suggestions')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-add-ref]');
    if (btn) addSuggestedFriend(btn.dataset.addRef);
  });
  $('#chat-form')?.addEventListener('submit', sendChat);
  $('#chat-photo')?.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file || !friendsChat) return;
    try {
      toast('راه يرفع الصورة...', 'info', 1500);
      const url = await uploadPostImage(file, 'chat');
      await cloudRpc('send_message', { p_device: deviceId(), p_to: friendsChat.ref, p_body: '', p_type: 'image', p_image: url });
      loadChat(true);
    } catch {
      toast('ما قدرناش نرسلو الصورة', 'error');
    }
  });
  // ضغطة طويلة على الرسالة = تفاعلات
  let pressTimer = null;
  let pressStart = null;
  let suppressClick = false;
  const cancelPress = () => { clearTimeout(pressTimer); pressTimer = null; pressStart = null; };
  $('#chat-body')?.addEventListener('pointerdown', (e) => {
    const bubble = e.target.closest('.chat-bubble');
    if (!bubble || e.target.closest('button')) return;
    cancelPress();
    pressStart = { x: e.clientX, y: e.clientY };
    pressTimer = setTimeout(() => {
      pressTimer = null;
      suppressClick = true;
      showMsgReactions(bubble);
    }, 450);
  });
  $('#chat-body')?.addEventListener('pointermove', (e) => {
    if (!pressStart) return;
    if (Math.abs(e.clientX - pressStart.x) > 10 || Math.abs(e.clientY - pressStart.y) > 10) cancelPress();
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) =>
    $('#chat-body')?.addEventListener(ev, cancelPress));
  // باش ما يتحددش النص وقت الضغطة الطويلة
  $('#chat-body')?.addEventListener('contextmenu', (e) => {
    if (e.target.closest('.chat-bubble')) e.preventDefault();
  });

  $('#chat-body')?.addEventListener('error', (e) => {
    const img = e.target;
    if (!img || img.tagName !== 'IMG' || !img.closest('.chat-img, .chat-post')) return;
    const span = document.createElement('span');
    span.className = 'chat-img-broken';
    span.textContent = 'ما قدرناش نبانو الصورة';
    img.replaceWith(span);
  }, true);

  $('#chat-body')?.addEventListener('click', async (e) => {
    // الكليك اللي كيجي من بعد الضغطة الطويلة ما يخدمش (غير على الفقاعة، ماشي على شريط التفاعلات)
    if (suppressClick && !e.target.closest('.msg-react-bar')) {
      suppressClick = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const zoom = e.target.closest('.chat-img img');
    if (zoom) {
      openImageLightbox(zoom.src);
      return;
    }
    const rx = e.target.closest('[data-msg-react]');
    if (rx) {
      e.stopPropagation();
      document.querySelectorAll('.msg-react-bar').forEach((b) => b.remove());
      // كتبان دغيا حتى قبل ما نعاودو نجيبو
      const emoji = MSG_REACTIONS[rx.dataset.msgReact] || '❤️';
      const bubble = rx.closest('.chat-bubble');
      if (bubble) {
        let chips = bubble.querySelector('.msg-reactions');
        if (!chips) {
          chips = document.createElement('span');
          chips.className = 'msg-reactions';
          bubble.appendChild(chips);
        }
        chips.innerHTML = `<i>${emoji}</i>`;
      }
      try {
        await cloudRpc('react_message', { p_device: deviceId(), p_id: rx.dataset.msgId, p_reaction: rx.dataset.msgReact });
      } catch {
        toast('التفاعلات ما مفعّلاش فالسحابة مازال', 'error', 4000);
      }
      loadChat(true);
      return;
    }
    const del = e.target.closest('[data-del-msg]');
    if (del) {
      e.stopPropagation();
      try {
        const ok = await cloudRpc('delete_message', { p_device: deviceId(), p_id: del.dataset.delMsg });
        if (ok) del.closest('.chat-bubble')?.remove();
        else toast('ما قدرناش نحذفو', 'error');
      } catch { toast('وقع مشكل', 'error'); }
      return;
    }
    const card = e.target.closest('[data-open-post]');
    if (!card) return;
    const id = card.dataset.openPost;
    closeModal($('#chat-modal'));
    setScreen('news');
    openPost(id);
  });
  $('#share-friends-list')?.addEventListener('click', (e) => {
    const row = e.target.closest('[data-share-to]');
    if (row) sharePostTo(row.dataset.shareTo, row.dataset.name);
  });
  $('#share-external')?.addEventListener('click', () => {
    sharePostText();
    closeModal($('#share-post-modal'));
  });

  // الأخبار
  bindAdSwipe();
  startAdRotation();
  $('#nc-open')?.addEventListener('click', () => {
    $('#nc-editor')?.classList.remove('hidden');
    $('#post-body')?.focus();
  });
  $('#news-refresh')?.addEventListener('click', () => loadNews(true));
  $('#post-submit')?.addEventListener('click', submitPost);
  $('#post-photo')?.addEventListener('change', (e) => {
    [...(e.target.files || [])].forEach((file) => {
      if (composeFiles.length >= 3 || !file.type.startsWith('image/')) return;
      file._url = URL.createObjectURL(file);
      composeFiles.push(file);
    });
    e.target.value = '';
    renderComposePreviews();
  });
  $('#compose-previews')?.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-nc-remove]');
    if (!rm) return;
    const [removed] = composeFiles.splice(Number(rm.dataset.ncRemove), 1);
    if (removed && removed._url) URL.revokeObjectURL(removed._url);
    renderComposePreviews();
  });
  $('#news-feed')?.addEventListener('click', async (e) => {
    const ad = e.target.closest('[data-ad-product]');
    if (ad) {
      setScreen('store');
      return;
    }
    const img = e.target.closest('.post-image img, .post-gallery img');
    if (img) return openImageLightbox(img.src);
    const menuBtn = e.target.closest('[data-post-menu]');
    if (menuBtn) {
      const box = document.querySelector(`[data-post-menu-box="${menuBtn.dataset.postMenu}"]`);
      const wasHidden = box && box.classList.contains('hidden');
      document.querySelectorAll('.post-menu').forEach((b) => b.classList.add('hidden'));
      if (box && wasHidden) box.classList.remove('hidden');
      return;
    }
    const copyBtn = e.target.closest('[data-post-copy]');
    if (copyBtn) {
      document.querySelectorAll('.post-menu').forEach((b) => b.classList.add('hidden'));
      const text = copyBtn.closest('.post-card')?.querySelector('.post-body')?.textContent || '';
      try {
        await navigator.clipboard.writeText(text);
        toast('تنسخ النص', 'success', 1600);
      } catch { /* ignore */ }
      return;
    }
    const hideBtn = e.target.closest('[data-hide-post]');
    if (hideBtn) {
      hidePost(hideBtn.dataset.hidePost);
      hideBtn.closest('.post-card')?.remove();
      toast('تخفى المنشور', 'success', 1600);
      return;
    }
    const saveBtn = e.target.closest('[data-save-post]');
    if (saveBtn) {
      const on = toggleSavePost(saveBtn.dataset.savePost);
      saveBtn.textContent = on ? 'حيد من المحفوظات' : 'حفظ المنشور';
      toast(on ? 'تحفظ المنشور' : 'تحيد من المحفوظات', 'success', 1600);
      document.querySelectorAll('.post-menu').forEach((b) => b.classList.add('hidden'));
      return;
    }
    const unsaveBtn = e.target.closest('[data-unsave]');
    if (unsaveBtn) {
      toggleSavePost(unsaveBtn.dataset.unsave);
      unsaveBtn.closest('.post-card')?.remove();
      if (!savedPosts().length) renderSavedPosts();
      return;
    }
    const del = e.target.closest('[data-del-post]');
    if (del) {      const pid = del.dataset.delPost;
      const sure = await askConfirm('حذف المنشور؟', 'غادي يتحيد نهائياً من الأخبار.', 'حذف');
      if (!sure) return;
      try {
        const ok = await cloudRpc('post_delete', { p_device: deviceId(), p_post: pid });
        if (ok) {
          del.closest('.post-card')?.remove();
          toast('تحذف المنشور', 'success');
        } else {
          toast('ما قدرناش نحذفو', 'error');
        }
      } catch { toast('وقع مشكل', 'error'); }
      return;
    }
    const react = e.target.closest('[data-react]');
    if (react) {
      if (react.dataset.mine) { setReaction(react.dataset.react, react.dataset.mine); return; }
      const bar = document.querySelector(`[data-react-bar="${react.dataset.react}"]`);
      if (bar) {
        bar.classList.toggle('hidden');
        if (!bar.classList.contains('hidden')) setTimeout(() => bar.classList.add('hidden'), 3500);
      }
      return;
    }
    const pick = e.target.closest('[data-pick]');
    if (pick) {
      document.querySelector(`[data-react-bar="${pick.dataset.post}"]`)?.classList.add('hidden');
      setReaction(pick.dataset.post, pick.dataset.pick);
      return;
    }
    const follow = e.target.closest('[data-follow]');
    if (follow) return toggleFollow(follow);
    const comment = e.target.closest('[data-comment]');
    if (comment) return openComments(comment.dataset.comment, comment.dataset.name);
    const more = e.target.closest('[data-more]');
    if (more) {
      const body = more.previousElementSibling;
      if (body) {
        const clamped = body.classList.toggle('clamped');
        more.textContent = clamped ? 'شوف المزيد' : 'شوف أقل';
      }
      return;
    }
    const share = e.target.closest('[data-share-post]');
    if (share) return openSharePost(share);
    const report = e.target.closest('[data-report]');
    if (report) return reportPost(report);
  });
  $('#comment-form')?.addEventListener('submit', submitComment);
  let newsSearchTimer = null;
  const updateNewsSearchClear = () => $('#news-search-clear')?.classList.toggle('hidden', !$('#news-search')?.value);
  $('#news-search')?.addEventListener('input', (e) => {
    updateNewsSearchClear();
    clearTimeout(newsSearchTimer);
    newsSearchTimer = setTimeout(() => {
      newsState.q = e.target.value.trim();
      loadNews(true);
    }, 350);
  });
  $('#news-search-clear')?.addEventListener('click', () => {
    const input = $('#news-search');
    if (input) {
      input.value = '';
      input.focus();
    }
    updateNewsSearchClear();
    newsState.q = '';
    loadNews(true);
  });
  $('#news-sort')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sort]');
    if (!b) return;
    $$('#news-sort button').forEach((x) => x.classList.toggle('active', x === b));
    newsState.sort = b.dataset.sort;
    if (newsState.sort === 'saved') renderSavedPosts();
    else loadNews(true);
  });
  $('#news-new-pill')?.addEventListener('click', () => loadNews(true));
  $('#news-fab')?.addEventListener('click', () => {
    $('#news-compose')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('#post-body')?.focus();
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest('.post-menu') || e.target.closest('[data-post-menu]')) return;
    document.querySelectorAll('.post-menu').forEach((b) => b.classList.add('hidden'));
  });
  window.addEventListener('scroll', () => {
    if (isMobile() && state.screen !== 'news') return;
    if (newsState.loading || newsState.done) return;
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 500) loadNews(false);
  }, { passive: true });
  bindNewsPull();

  $('#request-form').addEventListener('submit', submitRequest);
  $('#pick-artisan-list')?.addEventListener('click', (e) => {
    const row = e.target.closest('[data-pick]');
    if (row) pickArtisan(row);
  });
  $('#pick-none')?.addEventListener('click', sendRequestWithoutArtisan);
  $('#offer-form')?.addEventListener('submit', submitOffer);
  $('#store-offer')?.addEventListener('click', openOfferModal);
  initOfferUpload();

  $('#name-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = e.currentTarget.elements.user_name;
    const value = input.value.trim();
    if (value.length < 2) {
      input.classList.add('invalid');
      return;
    }
    input.classList.remove('invalid');
    setUserName(value);
    closeModal($('#name-modal'));
    toast('مرحبا ' + value + ' 👋', 'success');
  });

  $('#complaint-form').addEventListener('submit', submitComplaint);

  $('#join-area')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-join-open]')) openJoinForm();
  });
  $('#join-modal')?.addEventListener('submit', submitJoin);
  // اختيار المدينة المتدرج: ولاية -> دائرة -> بلدية
  document.addEventListener('change', (e) => {
    const sel = e.target;
    const box = sel.closest('.city-cascade');
    if (!box) return;
    if (sel.matches('[data-wilaya]')) fillDairas(box, sel.value);
    else if (sel.matches('[data-daira]')) fillCommunes(box, sel.value);
    else if (sel.matches('[data-commune]')) {
      const value = box.querySelector('.cascade-value');
      if (value) value.value = sel.value;
    }
  });
  // اختيار صورة البروفيل (فالتسجيل ولا فتبديل الصورة)
  document.addEventListener('click', (e) => {
    const choice = e.target.closest('.avatar-choice');
    if (!choice || choice.classList.contains('avatar-upload')) return;
    const picker = choice.closest('.avatar-picker');
    if (!picker) return;
    $$('.avatar-choice', picker).forEach((b) => {
      const on = b === choice;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    const holder = picker.parentElement;
    const input = holder.querySelector('.avatar-value') || picker.closest('.modal')?.querySelector('.avatar-value');
    if (input) input.value = choice.dataset.avatar;
  });

  // رفع صورة البروفيل من الهاتف
  let pendingAvatarPicker = null;
  document.addEventListener('click', (e) => {
    const up = e.target.closest('[data-avatar-upload]');
    if (!up) return;
    pendingAvatarPicker = up.closest('.avatar-picker');
    $('#avatar-phone-input')?.click();
  });
  $('#avatar-phone-input')?.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file || !pendingAvatarPicker) return;
    const picker = pendingAvatarPicker;
    pendingAvatarPicker = null;
    try {
      toast('راه يرفع الصورة...', 'info', 1600);
      const url = await uploadPostImage(file, 'avatars');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'avatar-choice selected';
      btn.dataset.avatar = url;
      btn.setAttribute('aria-label', 'صورتي');
      btn.innerHTML = `<img src="${url}" alt="">`;
      picker.querySelectorAll('.avatar-choice').forEach((b) => b.classList.remove('selected'));
      picker.insertBefore(btn, picker.firstChild);
      const input = picker.parentElement.querySelector('.avatar-value') || picker.closest('.modal')?.querySelector('.avatar-value');
      if (input) input.value = url;
      toast('تزادت الصورة ✅', 'success', 1600);
    } catch {
      toast('ما قدرناش نرفعو الصورة', 'error');
    }
  });
  $('#avatar-save-btn')?.addEventListener('click', saveAvatarChoice);
  $('#cert-download')?.addEventListener('click', downloadCert);
  $('#cert-share')?.addEventListener('click', shareCert);
  // صورة المستخدم العادي: رجل / امرأة
  $('#me-card')?.addEventListener('click', (e) => {
    if (e.target.closest('#user-avatar-btn')) openUserAvatarPicker();
  });
  document.addEventListener('click', (e) => {
    const genderBtn = e.target.closest('[data-pick-gender]');
    if (genderBtn) showGenderPicker(genderBtn.dataset.pickGender);
  });
  $('#gender-back')?.addEventListener('click', openUserAvatarPicker);
  $('#user-avatar-save')?.addEventListener('click', saveUserAvatar);
  $('#dark-toggle')?.addEventListener('change', (e) => {
    const on = e.target.checked;
    document.body.classList.toggle('dark', on);
    try { localStorage.setItem('bricol_dark', on ? '1' : '0'); } catch { /* ignore */ }
  });

  $('#complaint-wa').addEventListener('click', () => {
    const form = $('#complaint-form');
    const name = form.elements.client_name.value.trim();
    const phone = form.elements.client_phone.value.trim();
    const message = form.elements.message.value.trim();
    const artisan = form.elements.artisan_name.value || '';
    if (message.length < 10) {
      form.elements.message.classList.add('invalid');
      toast('وصف الشكوى تاعك', 'error');
      return;
    }
    const text = [
      '⚠️ شكوى جديدة من حرفي',
      artisan ? 'الحرفي: ' + artisan : '',
      'الاسم: ' + (name || 'مستخدم'),
      phone ? 'التيليفون: ' + phone : '',
      'الشكوى: ' + message,
    ].filter(Boolean).join('\n');
    window.open('https://wa.me/213665003037?text=' + encodeURIComponent(text), '_blank');
  });

  // ملي يرجع المستخدم للتطبيق: جيب آخر الداتا والتعليقات
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refreshHeaderCounts();
    if (document.visibilityState !== 'visible' || state.live) return;
    syncFromCloud(offlineData());
    syncPublishedData(offlineData());
  });

  // تحديث أوتوماتيكي: الحرفيين والتعليقات من السحابة كل 5 ثواني
  setInterval(() => {
    if (document.visibilityState === 'visible' && !state.live) syncFromCloud(offlineData());
  }, AUTO_SYNC_MS);

  // الداتا المنشورة (data.json) كل 30 ثانية
  setInterval(() => {
    if (document.visibilityState === 'visible' && !state.live) syncPublishedData(offlineData());
  }, 30000);

  // محاولة إرسال الطلبات/الشكاوي/التقييمات المعلقة كل دقيقة
  setInterval(() => {
    if (document.visibilityState === 'visible' && readOutbox().length) flushOutbox();
  }, 60000);

  const refreshBtns = ['#refresh-btn', '#offline-refresh-btn'];
  refreshBtns.forEach((sel) => {
    const el = $(sel);
    if (el) el.addEventListener('click', () => refreshArtisans(el));
  });

  // تحديث الشيبس النشطة عند التمرير لأسفل الصفحة
  $$('.bottom-nav [data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setScreen(btn.dataset.tab));
  });

  $('#featured-artisans')?.addEventListener('click', (e) => {
    const item = e.target.closest('.spot-card');
    if (item) openArtisan(item.dataset.id);
  });

  $('#see-all-artisans')?.addEventListener('click', () => setScreen('artisans'));
  $('#see-all-services')?.addEventListener('click', () => setScreen('services'));
  document.querySelector('.promo-code')?.addEventListener('click', async (e) => {
    const code = e.currentTarget.dataset.copy || '';
    try {
      await navigator.clipboard.writeText(code);
      toast('تنسخ الكود: ' + code, 'success');
    } catch {
      toast('الكود: ' + code, 'info');
    }
  });
}

// ---------------------------------------------------------------------------
// الإقلاع
// ---------------------------------------------------------------------------
function applyData(meta, artisans, cities, source, products) {
  // دمج ماشي استبدال: النسخة المضمّنة هي الأساس (باش ما نضيعوش الامتيازات)
  const embeddedMeta = (EMBEDDED && EMBEDDED.meta) || {};
  state.meta = Object.assign({}, embeddedMeta, state.meta || {}, meta || {});
  // المنتجات: غير إلا وصلت لائحة (حتى الفارغة كتمسح)، وما كاينش الحقل كيخلي القديم
  if (Array.isArray(products)) {
    state.products = products.filter((p) => p && p.id && Number(p.active) !== 0);
  }
  // إلا كان كاش قديم فيه لائحة فارغة، نرجعو للنسخة المضمّنة
  if (!Array.isArray(state.meta.badges) || !state.meta.badges.length) {
    state.meta.badges = Array.isArray(embeddedMeta.badges) ? embeddedMeta.badges : [];
  }
  if (!Array.isArray(state.meta.specialties) || !state.meta.specialties.length) {
    state.meta.specialties = Array.isArray(embeddedMeta.specialties) ? embeddedMeta.specialties : [];
  }
  state.specialties = state.meta.specialties || [];
  state.wilayas = Array.isArray(state.meta.wilayas) ? state.meta.wilayas : (state.wilayas || []);
  communeWilayaMap = null;
  state.artisans = artisans || [];
  state.cities = cities || [];
  if (meta && meta.about) $('#about-text').textContent = meta.about;
  renderAll();
  const notice = $('#offline-notice');
  if (notice) notice.classList.toggle('hidden', source === 'live' || source === 'synced');
}

function renderSkeletons() {
  const list = $('#artisan-list');
  if (!list) return;
  list.innerHTML = Array.from({ length: 3 }, () => `
    <div class="skeleton-card" aria-hidden="true">
      <div class="sk-top">
        <span class="sk-avatar"></span>
        <span class="sk-lines"><i></i><i></i></span>
      </div>
      <div class="sk-row"></div>
      <div class="sk-row short"></div>
    </div>`).join('');
}

// ميلاد التطبيق: نخفيو شاشة البداية ملي يوجّد
function hideSplash() {
  const splash = $('#splash');
  if (!splash || splash.classList.contains('hide')) return;
  splash.classList.add('hide');
  setTimeout(() => splash.remove(), 650);
}

// التأقلم مع مقاس الشاشة: نصغرو الرئيسية باش تدخل كاملة بلا سحب وبلا إخفاء
let fitTimer = null;

function resetHomeFit() {
  const main = document.querySelector('main');
  if (!main) return;
  main.style.zoom = '';
  main.style.transform = '';
  main.style.transformOrigin = '';
  main.style.width = '';
  main.style.height = '';
}

function fitHomeZoom() {
  const main = document.querySelector('main');
  if (!main) return;
  resetHomeFit();
  if (!isMobile() || state.screen !== 'home') return;
  const content = main.scrollHeight;
  if (!content) return;
  let z = Math.min(1, 1 - (document.documentElement.scrollHeight - window.innerHeight) / content);
  if (z >= 0.999) return;
  // نصغرو غير شوية (حتى 10%) باش العرض يبقى شبه كامل
  if (z < 0.9) return;
  const apply = (zz) => {
    main.style.transformOrigin = 'top center';
    main.style.transform = 'scale(' + Math.round(zz * 1000) / 1000 + ')';
    main.style.height = Math.ceil(content * zz) + 'px';
  };
  apply(z);
  for (let i = 0; i < 3; i++) {
    const overflow = document.documentElement.scrollHeight - window.innerHeight;
    if (overflow <= 0) break;
    z = Math.max(0.9, z - overflow / content);
    apply(z);
  }
  // إلا ما قدرناش ندخلو بلا ما نشوهو، نرجعو للعرض الكامل
  if (document.documentElement.scrollHeight > window.innerHeight + 1) resetHomeFit();
}

function scheduleFit() {
  clearTimeout(fitTimer);
  fitTimer = setTimeout(fitHomeZoom, 120);
}

async function init() {
  $('#year').textContent = new Date().getFullYear();
  renderSkeletons();
  bindEvents();
  const hashScreen = location.hash.slice(1);
  setScreen(['home', 'services', 'store', 'artisans', 'request', 'friends', 'news'].includes(hashScreen) ? hashScreen : 'home');
  renderPending();
  // كنسناو الاسترجاع من السحابة قبل ما نطلبو الاسم
  restoreApplication().finally(() => {
    let seen = false;
    try { seen = localStorage.getItem(ONBOARD_KEY) === '1'; } catch { seen = true; }
    if (!seen) showOnboarding();
    else if (!privacyOk()) showPrivacy(true);
    else if (!userName()) openNamePrompt();
    refreshHeaderCounts();
  });

  // تتبع حالة الطلب كل دقيقة (تنبيه ملي تقبل ولا ترفض)
  setInterval(() => { checkApplicationUpdate(); }, 60000);

  // أرقام الهيدر (إشعارات / رسائل / طلبات صداقة)
  setInterval(() => { if (!document.hidden) refreshHeaderCounts(); }, 20000);

  // الحضور: نعلمو السحابة بلي حنا متصلين (باش يبانو الأصدقاء المتصلين)
  if (CLOUD && CLOUD.url && CLOUD.key) {
    const beat = () => {
      if (!document.hidden) cloudRpc('friend_heartbeat', { p_device: deviceId() }).catch(() => {});
    };
    beat();
    setInterval(beat, 60000);
  }

  // تحديث الأخبار شبه اللحظي
  startNewsLive();
  // تبديل الصور بسلاسة فالمتجر والإعلانات
  startStoreImageLoop();

  // واش السحابة فيها آخر نسخة من SQL؟
  checkCloudSchema();
  // واش كاين تحديث جديد ديال التطبيق؟
  checkAppUpdate();
  updateOnlineState();

  updateSyncLabel();

  try {
    const [meta, data] = await Promise.all([api('/api/meta'), api('/api/artisans')]);
    state.live = true;
    state.reviews = data.reviews || [];
    applyData(meta, data.artisans, data.cities, 'live', data.products);
    writeCache(meta, data.artisans, data.cities);
    flushOutbox();
  } catch (err) {
    state.live = false;
    const fallback = offlineData();
    if (fallback) {
      state.reviews = fallback.reviews || state.reviews;
      applyData(fallback.meta, fallback.artisans, fallback.cities, 'offline', fallback.products);
    } else {
      toast('ما قدرناش نجيبو الداتا. واش الإنترنت شغال؟', 'error', 5000);
    }
    syncPublishedData(fallback).then(() => syncFromCloud(offlineData()));
    console.error(err);
  }

  // فالحاسوب كلشي كيبان فصفحة وحدة: نعمر الأصدقاء والأخبار
  if (!isMobile()) {
    loadFriends();
    loadNews();
  }

  // سالا التحميل: نخفيو شاشة البداية
  hideSplash();

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => { /* ignore */ });
    });
  }
}

// الوضع الليلي
function applyDark() {
  let on = false;
  try { on = localStorage.getItem('bricol_dark') === '1'; } catch { /* ignore */ }
  document.body.classList.toggle('dark', on);
  const t = $('#dark-toggle');
  if (t) t.checked = on;
}

document.addEventListener('DOMContentLoaded', init);

// أمان: شاشة البداية ما كتبقاش أكثر من 2.6 ثانية
setTimeout(hideSplash, 2600);
applyDark();

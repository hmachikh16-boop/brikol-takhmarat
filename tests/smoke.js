'use strict';

/*
 * اختبار دخاني لسيرفر بريكول تخمارت.
 * كيشعل السيرفر على قاعدة بيانات مؤقتة وكيجرّب كل المسارات الأساسية.
 * التشغيل: node tests/smoke.js
 */

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bricol-test-'));
const PASSWORD = 'test-pass-123';

let passed = 0;
const failures = [];

function check(name, condition, extra = '') {
  if (condition) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failures.push(name);
    console.log(`  ✗ ${name} ${extra}`);
  }
}

let cookie = '';

async function call(pathname, { method = 'GET', body, auth = false } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth && cookie) headers.Cookie = cookie;
  const res = await fetch(BASE + pathname, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  let data = null;
  try { data = await res.json(); } catch { /* maybe not json */ }
  return { status: res.status, data };
}

async function waitForServer(timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(BASE + '/api/meta');
      if (res.ok) return true;
    } catch { /* not ready yet */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

async function main() {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: {
      ...process.env,
      PORT: String(PORT),
      HOST: '127.0.0.1',
      BRICOL_DATA_DIR: DATA_DIR,
      ADMIN_PASSWORD: PASSWORD,
      BRICOL_AUTO_SYNC: '0',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let serverLog = '';
  child.stdout.on('data', (d) => { serverLog += d; });
  child.stderr.on('data', (d) => { serverLog += d; });

  try {
    if (!(await waitForServer())) throw new Error('السيرفر ما شعلش: ' + serverLog);

    console.log('\n[عام]');
    let r = await call('/api/meta');
    check('meta كيرجع التخصصات', r.status === 200 && r.data.specialties.length >= 10);
    check('meta فيه روابط التطبيق', Array.isArray(r.data.urls) && r.data.urls.length >= 1);

    r = await call('/api/artisans');
    check('لائحة الحرفيين عامة', r.status === 200 && r.data.artisans.length > 0);
    check('الحرفيين المخفيين ما كاينينش فاللائحة', r.data.artisans.every((a) => a.status !== 'hidden'));

    r = await call('/');
    check('الصفحة الرئيسية كتخدم', r.status === 200);

    console.log('\n[الدخول]');
    r = await call('/api/admin/stats');
    check('لوحة التحكم محمية بلا دخول', r.status === 401);

    r = await call('/api/login', { method: 'POST', body: { password: 'غلط' } });
    check('كلمة سر غالطة كترفض', r.status === 401);

    r = await call('/api/login', { method: 'POST', body: { password: PASSWORD } });
    check('الدخول بكلمة السر الصحيحة', r.status === 200);

    r = await call('/api/me', { auth: true });
    check('الجلسة شغالة', r.data && r.data.authenticated === true);

    console.log('\n[الحرفيون]');
    r = await call('/api/admin/stats', { auth: true });
    check('الإحصائيات كتخدم', r.status === 200 && r.data.artisans.total > 0);

    r = await call('/api/admin/artisans', { auth: true });
    check('لائحة الحرفيين للمسؤول', r.status === 200 && r.data.artisans.length > 0);

    const payload = {
      name: 'اختبار الحرفي',
      phone: '07 00 11 22 33',
      specialty: 'الكهرباء',
      city: 'تيزنيت',
      neighborhood: 'حي الاختبار',
      experience: 5,
      competence: 4,
      reputation: 4.5,
      reviews: 3,
      status: 'available',
      verified: 1,
      bio: 'حرفي تجريبي',
    };

    r = await call('/api/admin/artisans', { method: 'POST', body: payload, auth: true });
    check('إضافة حرفي', r.status === 201 && r.data.artisan.name === payload.name);
    const id = r.data.artisan.id;

    r = await call('/api/admin/artisans', { method: 'POST', body: { ...payload, name: '' }, auth: true });
    check('الاسم الخاوي كيرفض', r.status === 422);

    r = await call(`/api/admin/artisans/${id}`, { method: 'PUT', body: { ...payload, city: 'أكادير' }, auth: true });
    check('تعديل حرفي', r.status === 200 && r.data.artisan.city === 'أكادير');

    r = await call(`/api/admin/artisans/${id}`, { method: 'PATCH', body: { status: 'hidden' }, auth: true });
    check('تغيير الحالة', r.status === 200 && r.data.artisan.status === 'hidden');

    r = await call('/api/artisans');
    check('المخفي كيتخفى من التطبيق', !r.data.artisans.some((a) => a.id === id));

    r = await call(`/api/admin/artisans/${id}`, { method: 'PATCH', body: { status: 'available' }, auth: true });
    check('إرجاع الحالة', r.status === 200 && r.data.artisan.status === 'available');

    console.log('\n[الطلبات]');
    r = await call('/api/requests', {
      method: 'POST',
      body: { client_name: 'اختبار', client_phone: '06 99 88 77 66', specialty: 'السباكة', city: 'تيزنيت', message: 'عندي تسرب فالحمام.' },
    });
    check('إرسال طلب خدمة', r.status === 201);

    r = await call('/api/requests', { method: 'POST', body: { client_name: 'x' } });
    check('الطلب الناقص كيرفض', r.status === 422);

    r = await call('/api/admin/requests', { auth: true });
    check('المسؤول كيشوف الطلبات', r.status === 200 && r.data.requests.length > 0);
    const reqId = r.data.requests[0].id;

    r = await call(`/api/admin/requests/${reqId}`, { method: 'PATCH', body: { status: 'done' }, auth: true });
    check('تحديث حالة الطلب', r.status === 200 && r.data.request.status === 'done');

    console.log('\n[النسخ الاحتياطي]');
    r = await fetch(BASE + '/api/admin/export', { headers: { Cookie: cookie } });
    const exportText = await r.text();
    check('تصدير JSON', r.status === 200 && exportText.includes('artisans'));

    console.log('\n[الحذف]');
    r = await call(`/api/admin/artisans/${id}`, { method: 'DELETE', auth: true });
    check('حذف حرفي', r.status === 200);

    r = await call(`/api/admin/requests/${reqId}`, { method: 'DELETE', auth: true });
    check('حذف طلب', r.status === 200);

    r = await call('/api/admin/stats');
    check('بلا جلسة كيرجع 401', r.status === 401);
  } finally {
    child.kill();
    await new Promise((r) => setTimeout(r, 300));
    try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch { /* ignore */ }
  }

  console.log(`\nالنتيجة: ${passed} نجح، ${failures.length} فشل`);
  if (failures.length) {
    console.log('الاختبارات الفاشلة:', failures.join(' | '));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('خطأ فالتشغيل:', err);
  process.exitCode = 1;
});

'use strict';

/* حرفي — لوحة التحكم */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

const state = {
  view: 'overview',
  meta: null,
  specialties: [],
  artisans: [],
  requests: [],
  complaints: [],
  complaintFilter: 'all',
  applications: [],
  reports: [],
  posts: [],
  editingApplicationId: null,
  products: [],
  productOffers: [],
  editingProductId: null,
  productImage: null,
  productQuery: '',
  stats: null,
  filters: { q: '', specialty: '', status: '' },
  requestFilter: 'all',
  editingId: null,
};

const STATUS_LABELS = { available: 'متاح', busy: 'مشغول', hidden: 'مخفي' };
const REQ_STATUS = { new: 'جديدة', in_progress: 'قيد المعالجة', done: 'منجزة', cancelled: 'ملغاة' };
const COMPLAINT_STATUS = { new: 'جديدة', reviewing: 'قيد المراجعة', resolved: 'محلولة' };

// صور البروفيل (نفس اللائحة ديال التطبيق)
const AVATARS = Array.from({ length: 20 }, (_, i) => `assets/avatars/av-${String(i + 1).padStart(2, '0')}.jpg`);

// ---------------------------------------------------------------------------
// أدوات
// ---------------------------------------------------------------------------
async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  let data = null;
  try { data = await res.json(); } catch { /* ignore */ }
  if (!res.ok) throw new ApiError((data && data.error) || 'وقع مشكل، عاود المحاولة', res.status);
  return data;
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

function handleApiError(err) {
  if (err instanceof ApiError && err.status === 401) {
    showLogin();
    toast('الجلسة انتهت، عاود دخل', 'error');
    return;
  }
  toast(err.message || 'وقع مشكل', 'error');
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

function emojiFor(label) {
  return state.specialties.find((s) => s.label === label)?.emoji || '🛠️';
}

function catIcon(label) {
  const s = state.specialties.find((x) => x.label === label);
  if (s && s.icon) return `<img class="cat-img" src="${esc(s.icon)}" alt="">`;
  return s ? s.emoji : '🛠️';
}

function defaultArtisanAvatar(a) {
  const key = String((a && (a.id || a.name)) || '');
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return AVATARS.length ? AVATARS[h % AVATARS.length] : '';
}

function artisanAvatar(a, extra = 'sm') {
  const photo = (a && a.avatar) || defaultArtisanAvatar(a);
  if (photo) {
    return `<span class="avatar ${extra}" aria-hidden="true" style="overflow:hidden;padding:0"><img src="${esc(photo)}" alt="" style="width:100%;height:100%;object-fit:cover;display:block"></span>`;
  }
  const s = state.specialties.find((x) => x.label === a.specialty);
  if (s && s.icon) {
    return `<span class="avatar avatar-cat ${extra}" aria-hidden="true"><img src="${esc(s.icon)}" alt=""></span>`;
  }
  return `<span class="avatar ${extra} ${palette(a.name)}" aria-hidden="true">${esc(initials(a.name))}</span>`;
}

const dateFmt = new Intl.DateTimeFormat('ar-DZ', { day: 'numeric', month: 'short' });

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
  return dateFmt.format(d);
}

function dotsHtml(n) {
  return `<span class="dots" role="img" aria-label="${n} من 5">${Array.from({ length: 5 }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
}

// ---------------------------------------------------------------------------
// النوافذ
// ---------------------------------------------------------------------------
function openModal(id) {
  const modal = document.getElementById(id);
  if (!modal) return;
  modal.classList.add('open');
  document.body.style.overflow = 'hidden';
  const focusable = modal.querySelector('input:not([type="hidden"]), select, textarea, button, a[href]');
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

let confirmActive = false;
function confirmDialog({ title, message, confirmLabel = 'حذف', icon = '🗑️', danger = true }) {
  return new Promise((resolve) => {
    const modal = $('#confirm-modal');
    $('#confirm-icon').textContent = icon;
    $('#confirm-title').textContent = title;
    $('#confirm-message').textContent = message;
    const ok = $('#confirm-ok');
    const cancel = $('#confirm-cancel');
    ok.textContent = confirmLabel;
    ok.className = danger ? 'btn-danger-solid' : 'btn-glow';

    let finished = false;
    const finish = (value) => {
      if (finished) return;
      finished = true;
      confirmActive = false;
      document.removeEventListener('keydown', onKey, true);
      modal.removeEventListener('click', onClick);
      ok.onclick = null;
      cancel.onclick = null;
      closeModal(modal);
      resolve(value);
    };
    const onKey = (e) => { if (e.key === 'Escape') finish(false); };
    const onClick = (e) => { if (e.target.closest('[data-close]')) finish(false); };

    ok.onclick = () => finish(true);
    cancel.onclick = () => finish(false);
    document.addEventListener('keydown', onKey, true);
    modal.addEventListener('click', onClick);
    confirmActive = true;
    openModal('confirm-modal');
  });
}

// ---------------------------------------------------------------------------
// الدخول
// ---------------------------------------------------------------------------
function showLogin() {
  $('#login-screen').classList.remove('hidden');
  $('#shell').classList.add('hidden');
  setTimeout(() => $('#login-password')?.focus(), 80);
}

function showShell() {
  $('#login-screen').classList.add('hidden');
  $('#shell').classList.remove('hidden');
}

async function onLogin(e) {
  e.preventDefault();
  const errEl = $('#login-error');
  errEl.textContent = '';
  const password = $('#login-password').value;
  if (!password) {
    errEl.textContent = 'دخل كلمة السر';
    return;
  }
  const btn = $('#login-btn');
  const old = btn.textContent;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> راه يدخل...';
  try {
    await api('/api/login', { method: 'POST', body: JSON.stringify({ password }) });
    $('#login-password').value = '';
    showShell();
    await loadData();
    setView(state.view);
    toast('مرحبا بيك في لوحة التحكم');
  } catch (err) {
    errEl.textContent = err.message;
    const card = $('.login-card');
    card.classList.remove('shake');
    void card.offsetWidth;
    card.classList.add('shake');
  } finally {
    btn.disabled = false;
    btn.textContent = old;
  }
}

async function onLogout() {
  try { await api('/api/logout', { method: 'POST' }); } catch { /* ignore */ }
  showLogin();
  toast('سجلت الخروج');
}

// ---------------------------------------------------------------------------
// تحميل البيانات
// ---------------------------------------------------------------------------
async function loadData() {
  try {
    const [stats, artisans, requests, complaints, applications, products, offers] = await Promise.all([
      api('/api/admin/stats'),
      api('/api/admin/artisans'),
      api('/api/admin/requests'),
      api('/api/admin/complaints'),
      api('/api/admin/applications'),
      api('/api/admin/products'),
      api('/api/admin/product-offers'),
    ]);
    state.stats = stats;
    state.artisans = artisans.artisans || [];
    state.specialties = artisans.specialties || state.specialties;
    state.requests = requests.requests || [];
    state.complaints = complaints.complaints || [];
    state.applications = applications.applications || [];
    state.products = products.products || [];
    state.productOffers = offers.offers || [];
    renderAll();
  } catch (err) {
    handleApiError(err);
  }
}

async function refreshStats() {
  try {
    state.stats = await api('/api/admin/stats');
    renderOverview();
    updateSidebarCounts();
  } catch (err) {
    handleApiError(err);
  }
}

function renderAll() {
  renderOverview();
  renderArtisanFilters();
  renderArtisans();
  renderRequests();
  renderComplaints();
  renderApplications();
  renderProducts();
  renderProductOffers();
  updateSidebarCounts();
  renderAppLinks();
}

function updateSidebarCounts() {
  const pc = $('#nav-count-products');
  if (pc) pc.textContent = state.products.length;
  $('#nav-count-artisans').textContent = state.artisans.length;
  const newCount = state.requests.filter((r) => r.status === 'new').length;
  const badge = $('#nav-badge-requests');
  badge.textContent = newCount;
  badge.classList.toggle('hidden', newCount === 0);

  const newComplaints = state.complaints.filter((c) => c.status === 'new').length;
  const cBadge = $('#nav-badge-complaints');
  if (cBadge) {
    cBadge.textContent = newComplaints;
    cBadge.classList.toggle('hidden', newComplaints === 0);
  }

  const newApplications = (state.applications || []).filter((a) => a.status === 'new').length;
  const aBadge = $('#nav-badge-applications');
  if (aBadge) {
    aBadge.textContent = newApplications;
    aBadge.classList.toggle('hidden', newApplications === 0);
  }
}

// ---------------------------------------------------------------------------
// نظرة عامة
// ---------------------------------------------------------------------------
const ICONS = {
  users: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m7.5 12.5 3 3 6-6.5"/></svg>',
  msg: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  star: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/></svg>',
  shield: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
};

function renderOverview() {
  const s = state.stats;
  if (!s) return;

  const cards = [
    {
      icon: ICONS.users, value: s.artisans.total, label: 'حرفي مسجل',
      hint: `${s.artisans.available} متاح دروك · ${s.artisans.busy} مشغول`,
      tint: 'rgba(52,211,153,.32)', solid: '#34d399',
    },
    {
      icon: ICONS.check, value: s.artisans.verified, label: 'حرفي موثق',
      hint: `من أصل ${s.artisans.total} في المنصة`,
      tint: 'rgba(34,211,238,.3)', solid: '#22d3ee',
    },
    {
      icon: ICONS.msg, value: s.requests.new, label: 'طلب جديد',
      hint: `${s.requests.total} طلب في المجموع`,
      tint: 'rgba(251,191,36,.3)', solid: '#fbbf24',
    },
    {
      icon: ICONS.star, value: Number(s.artisans.avgReputation).toFixed(1), label: 'متوسط السمعة',
      hint: `متوسط الكفاءة ${s.artisans.avgCompetence}/5`,
      tint: 'rgba(168,85,247,.3)', solid: '#c084fc',
    },
    {
      icon: ICONS.shield, value: s.complaints.new, label: 'شكوى جديدة',
      hint: `${s.complaints.total} شكوى في المجموع`,
      tint: 'rgba(251,113,133,.28)', solid: '#fb7185',
    },
  ];

  $('#stats-grid').innerHTML = cards.map((c) => `
    <article class="stat-card glass" style="--tint:${c.tint}; --tint-solid:${c.solid}">
      <span class="stat-icon">${c.icon}</span>
      <strong class="stat-value">${esc(c.value)}</strong>
      <span class="stat-label">${c.label}</span>
      <span class="stat-hint">${c.hint}</span>
    </article>`).join('');

  const max = Math.max(...s.bySpecialty.map((x) => x.count), 1);
  $('#specialty-bars').innerHTML = s.bySpecialty.length
    ? s.bySpecialty.slice(0, 8).map((x) => `
      <div class="bar-row">
        <span class="bar-label">${catIcon(x.specialty)} ${esc(x.specialty)}</span>
        <span class="bar-track"><span class="bar-fill" style="--w:${Math.round((x.count / max) * 100)}%"></span></span>
        <span class="bar-count">${x.count}</span>
      </div>`).join('')
    : '<p class="mini-empty">ما كاين حتى حرفي بعد.</p>';

  const recent = [...state.artisans]
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, 5);

  $('#recent-artisans').innerHTML = recent.length ? recent.map((a) => `
    <div class="mini-item">
      ${artisanAvatar(a)}
      <div>
        <div class="mini-title">${esc(a.name)} ${a.verified ? '<span style="color:var(--brand)">✓</span>' : ''}</div>
        <div class="mini-sub">${catIcon(a.specialty)} ${esc(a.specialty)}${a.city ? ' · ' + esc(a.city) : ''}</div>
      </div>
      <div class="mini-end">
        <span class="rep">★ ${Number(a.reputation).toFixed(1)}</span>
        <div class="mini-sub">${STATUS_LABELS[a.status] || a.status}</div>
      </div>
    </div>`).join('') : '<p class="mini-empty">ما كاين حتى حرفي.</p>';

  const latest = [...state.requests]
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, 4);

  $('#latest-requests').innerHTML = latest.length ? latest.map((r) => `
    <div class="mini-item">
      <span class="pill">${catIcon(r.specialty)}</span>
      <div>
        <div class="mini-title">${esc(r.client_name)}</div>
        <div class="mini-sub">${esc(r.message).slice(0, 60)}${r.message.length > 60 ? '…' : ''}</div>
      </div>
      <div class="mini-end">
        <div class="mini-sub">${relTime(r.created_at)}</div>
        <div class="mini-sub">${REQ_STATUS[r.status] || r.status}</div>
      </div>
    </div>`).join('') : '<p class="mini-empty">ما كاين حتى طلب.</p>';

  renderSyncStatus();
}

function renderSyncStatus() {
  const el = $('#publish-data-status');
  if (!el) return;
  const sync = state.stats && state.stats.sync;
  const cloud = state.stats && state.stats.cloud;
  const parts = [];
  if (sync && sync.at) parts.push('آخر مزامنة: ' + relTime(sync.at) + (sync.ok === '1' ? ' ✅' : ' ⚠️ فشلت'));
  if (cloud && cloud.configured) {
    parts.push('السحابة مربوطة' + (cloud.lastPull ? ' · آخر جلب ' + relTime(cloud.lastPull) : ''));
    if (cloud.lastError) parts.push('⚠️ ' + String(cloud.lastError).slice(0, 90));
  }
  el.textContent = parts.join(' · ') || 'مازال ما تنشرات حتى مرة من هاد الجهاز.';
}

// ---------------------------------------------------------------------------
// الحرفيون
// ---------------------------------------------------------------------------
function renderArtisanFilters() {
  const sel = $('#artisan-specialty-filter');
  sel.innerHTML = '<option value="">كل التخصصات</option>' +
    state.specialties.map((s) => `<option value="${esc(s.label)}">${esc(s.label)}</option>`).join('');
  sel.value = state.filters.specialty;
}

function filteredArtisans() {
  const q = state.filters.q.trim().toLowerCase();
  return state.artisans.filter((a) => {
    if (q && ![a.name, a.phone, a.city, a.neighborhood, a.specialty].join(' ').toLowerCase().includes(q)) return false;
    if (state.filters.specialty && a.specialty !== state.filters.specialty) return false;
    if (state.filters.status && a.status !== state.filters.status) return false;
    return true;
  });
}

function statusSelect(a, extraClass = '') {
  return `<select class="status-select st-${a.status} ${extraClass}" data-action="status" aria-label="حالة ${esc(a.name)}">
    ${Object.entries(STATUS_LABELS).map(([v, l]) => `<option value="${v}" ${a.status === v ? 'selected' : ''}>${l}</option>`).join('')}
  </select>`;
}

const pencilSvg = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';
const trashSvg = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M10 11v6M14 11v6"/></svg>';
const checkSvg = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg>';
const editSvg = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
const xSvg = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
const bagSvg = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>';
const starSvg = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/></svg>';

function renderArtisans() {
  const rows = filteredArtisans();
  $('#artisans-empty').classList.toggle('hidden', rows.length > 0);

  $('#artisan-rows').innerHTML = rows.map((a) => `
    <tr data-id="${esc(a.id)}">
      <td>
        <div class="cell-person">
          ${artisanAvatar(a)}
          <div>
            <strong>${esc(a.name)} ${a.verified ? '<span style="color:var(--brand)" title="موثق">✓</span>' : ''} ${a.featured ? '<span title="مميز" style="color:var(--amber)">★</span>' : ''}${a.can_sell ? '<span title="يبيع فالمتجر" style="color:var(--brand)">🛍</span>' : ''}</strong>
            <small>${esc(a.phone)}</small>
          </div>
        </div>
      </td>
      <td class="cell-muted">${catIcon(a.specialty)} ${esc(a.specialty)}</td>
      <td class="cell-muted">${esc(a.city || '—')}</td>
      <td>${dotsHtml(a.competence)}</td>
      <td><span class="rep">★ ${Number(a.reputation).toFixed(1)} <small>(${a.reviews})</small></span></td>
      <td>${statusSelect(a)}</td>
      <td>
        <div class="row-actions">
          <button class="icon-btn star ${a.verified ? 'on' : ''}" type="button" data-action="verified" title="${a.verified ? 'إلغاء التوثيق' : 'توثيق الحرفي'}">${starSvg}</button>
          <button class="icon-btn" type="button" data-action="edit" title="تعديل">${pencilSvg}</button>
          <button class="icon-btn danger" type="button" data-action="delete" title="حذف">${trashSvg}</button>
        </div>
      </td>
    </tr>`).join('');

  $('#artisan-cards').innerHTML = rows.map((a) => `
    <article class="mobile-artisan glass" data-id="${esc(a.id)}">
      <div class="mobile-artisan-top">
        ${artisanAvatar(a)}
        <div class="meta">
          <strong>${esc(a.name)} ${a.verified ? '<span style="color:var(--brand)">✓</span>' : ''} ${a.featured ? '<span style="color:var(--amber)">★</span>' : ''}${a.can_sell ? '<span title="يبيع فالمتجر" style="color:var(--brand)">🛍</span>' : ''}</strong>
          <small>${esc(a.phone)}</small>
        </div>
        ${statusSelect(a)}
      </div>
      <div class="mobile-artisan-row">
        <span>${catIcon(a.specialty)} ${esc(a.specialty)}</span>
        <span>${dotsHtml(a.competence)}</span>
        <span class="rep">★ ${Number(a.reputation).toFixed(1)}</span>
      </div>
      <div class="row-actions">
        <button class="icon-btn star ${a.verified ? 'on' : ''}" type="button" data-action="verified" title="توثيق">${starSvg}</button>
        <button class="icon-btn" type="button" data-action="edit" title="تعديل">${pencilSvg}</button>
        <button class="icon-btn danger" type="button" data-action="delete" title="حذف">${trashSvg}</button>
        ${a.city ? `<span class="cell-muted" style="margin-inline-start:auto">📍 ${esc(a.city)}</span>` : ''}
      </div>
    </article>`).join('');
}

async function patchArtisan(id, payload) {
  try {
    const { artisan } = await api(`/api/admin/artisans/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    const i = state.artisans.findIndex((x) => x.id === id);
    if (i > -1) state.artisans[i] = artisan;
    renderArtisans();
    updateSidebarCounts();
    refreshStats();
    toast('تسجل التبديل');
  } catch (err) {
    handleApiError(err);
    renderArtisans();
  }
}

async function deleteArtisan(a) {
  const ok = await confirmDialog({
    title: 'حذف الحرفي',
    message: `واش متأكد تحب تحذف «${a.name}»؟ هاد العملية ما ترجعش.`,
    confirmLabel: 'حذف',
  });
  if (!ok) return;
  try {
    await api(`/api/admin/artisans/${a.id}`, { method: 'DELETE' });
    state.artisans = state.artisans.filter((x) => x.id !== a.id);
    renderArtisans();
    refreshStats();
    toast('تحذف الحرفي');
  } catch (err) {
    handleApiError(err);
  }
}

// ---------------------------------------------------------------------------
// الشكاوي
// ---------------------------------------------------------------------------
function renderComplaints() {
  const counts = { all: state.complaints.length, new: 0, reviewing: 0, resolved: 0 };
  state.complaints.forEach((c) => { counts[c.status] = (counts[c.status] || 0) + 1; });

  const chips = [['all', 'الكل'], ['new', 'جديدة'], ['reviewing', 'قيد المراجعة'], ['resolved', 'محلولة']];
  $('#complaint-chips').innerHTML = chips.map(([key, label]) => `
    <button type="button" class="chip-btn ${state.complaintFilter === key ? 'active' : ''}" data-filter="${key}">
      ${label} <span class="n">${counts[key] || 0}</span>
    </button>`).join('');

  const rows = state.complaintFilter === 'all'
    ? state.complaints
    : state.complaints.filter((c) => c.status === state.complaintFilter);

  $('#complaints-empty').classList.toggle('hidden', rows.length > 0);
  $('#complaints-list').innerHTML = rows.map((c) => `
    <article class="request-card glass" data-id="${esc(c.id)}">
      <div class="request-head">
        <div>
          <div class="request-client">${esc(c.client_name)}</div>
          <a class="request-phone" href="tel:${esc(String(c.client_phone).replace(/[^\d+]/g, ''))}">${esc(c.client_phone)}</a>
        </div>
        <span class="request-date">${relTime(c.created_at)}</span>
      </div>
      ${c.artisan_name ? `<div class="request-meta"><span class="pill">🧰 بخصوص: ${esc(c.artisan_name)}</span></div>` : ''}
      <p class="request-msg">${esc(c.message)}</p>
      <div class="request-actions">
        <select class="status-select rq-${c.status}" data-action="complaint-status" aria-label="حالة الشكوى">
          ${Object.entries(COMPLAINT_STATUS).map(([v, l]) => `<option value="${v}" ${c.status === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
        <a class="btn-glass" href="tel:${esc(String(c.client_phone).replace(/[^\d+]/g, ''))}" style="padding:6px 12px;font-size:.78rem">📞 عيّط</a>
        <button class="icon-btn danger" type="button" data-action="complaint-delete" title="حذف الشكوى" style="margin-inline-start:auto">${trashSvg}</button>
      </div>
    </article>`).join('');
}

async function patchComplaint(id, status) {
  try {
    const { complaint } = await api(`/api/admin/complaints/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
    const i = state.complaints.findIndex((x) => x.id === id);
    if (i > -1) state.complaints[i] = complaint;
    renderComplaints();
    updateSidebarCounts();
    refreshStats();
    toast('تبدلت حالة الشكوى');
  } catch (err) {
    handleApiError(err);
    renderComplaints();
  }
}

async function deleteComplaint(c) {
  const ok = await confirmDialog({
    title: 'حذف الشكوى',
    message: `واش متأكد تحب تحذف شكوى «${c.client_name}»؟`,
    confirmLabel: 'حذف',
  });
  if (!ok) return;
  try {
    await api(`/api/admin/complaints/${c.id}`, { method: 'DELETE' });
    state.complaints = state.complaints.filter((x) => x.id !== c.id);
    renderComplaints();
    updateSidebarCounts();
    refreshStats();
    toast('تحذف الشكوى');
  } catch (err) {
    handleApiError(err);
  }
}

// ---------------------------------------------------------------------------
// طلبات تسجيل الحرفيين
// ---------------------------------------------------------------------------
const APP_STATUS = { new: 'جديدة', approved: 'مقبولة', rejected: 'مرفوضة' };

function renderApplications() {
  const list = $('#applications-list');
  if (!list) return;
  const rows = state.applications || [];
  $('#applications-empty').classList.toggle('hidden', rows.length > 0);
  list.innerHTML = rows.map((a) => {
    const st = a.status === 'approved' ? 'ok' : a.status === 'rejected' ? 'no' : 'new';
    return `
    <article class="application-card glass" data-id="${esc(a.id)}">
      <span class="ac-avatar" aria-hidden="true">${a.avatar ? `<img src="${esc(a.avatar)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:inherit">` : esc(initials(a.name))}</span>
      <div class="ac-body">
        <div class="ac-line">
          <strong class="ac-name">${esc(a.name)}</strong>
          <span class="ac-status ${st}">${APP_STATUS[a.status] || a.status}</span>
          ${a.status === 'approved' && a.artisan_id ? '<span class="ac-linked">✓ حرفي مسجل</span>' : ''}
          <span class="ac-date">${relTime(a.created_at)}</span>
        </div>
        <div class="ac-line ac-info">
          <a class="ac-phone" href="tel:${esc(String(a.phone).replace(/[^\d+]/g, ''))}">${esc(a.phone)}</a>
          <span class="ac-sep">•</span>
          <span class="ac-spec">${catIcon(a.specialty)} ${esc(a.specialty || 'بلا حرفة')}</span>
          ${a.city ? `<span class="ac-sep">•</span><span>${esc(a.city)}</span>` : ''}
          ${a.experience ? `<span class="ac-sep">•</span><span>${a.experience} عام خبرة</span>` : ''}
        </div>
        ${a.bio ? `<p class="ac-bio" title="${esc(a.bio)}">${esc(a.bio)}</p>` : ''}
      </div>
      <div class="ac-actions">
        ${a.status !== 'approved' ? `<button class="ac-btn ok" type="button" data-action="approve" title="قبول الطلب" aria-label="قبول الطلب">${checkSvg}</button>` : ''}
        <button class="ac-btn" type="button" data-action="edit" title="تعديل الطلب" aria-label="تعديل الطلب">${editSvg}</button>
        ${a.status !== 'rejected' ? `<button class="ac-btn no" type="button" data-action="reject" title="رفض الطلب" aria-label="رفض الطلب">${xSvg}</button>` : ''}
        <button class="ac-btn danger" type="button" data-action="delete" title="حذف الطلب" aria-label="حذف الطلب">${trashSvg}</button>
      </div>
    </article>`;
  }).join('');
}

// التبليغات على المنشورات (من السحابة)
async function loadReports() {
  try {
    const { reports } = await api('/api/admin/post-reports');
    state.reports = reports || [];
  } catch {
    state.reports = [];
  }
  renderReports();
  const badge = $('#nav-badge-reports');
  if (badge) {
    badge.textContent = state.reports.length;
    badge.classList.toggle('hidden', !state.reports.length);
  }
}

function renderReports() {
  const list = $('#reports-list');
  if (!list) return;
  const rows = state.reports || [];
  $('#reports-empty')?.classList.toggle('hidden', rows.length > 0);
  list.innerHTML = rows.map((r) => {
    const post = r.post;
    return `
    <article class="application-card glass">
      <span class="ac-avatar" aria-hidden="true">🚩</span>
      <div class="ac-body">
        <div class="ac-line">
          <strong class="ac-name">${esc(r.artisan_name || 'حرفي')}</strong>
          ${post ? '<span class="ac-status new">منشور</span>' : '<span class="ac-status no">تحذف</span>'}
          <span class="ac-date">${relTime(r.created_at)}</span>
        </div>
        <div class="ac-line ac-info">
          <span>السبب: ${esc(r.reason || 'محتوى غير مناسب')}</span>
        </div>
        ${post ? `<p class="ac-bio">${esc(post.body || 'صورة بلا نص')}</p>` : ''}
      </div>
      <div class="ac-actions">
        ${post ? `<button class="ac-btn no" type="button" data-report-del-post="${esc(post.id)}" title="حذف المنشور" aria-label="حذف المنشور">${trashSvg}</button>` : ''}
        <button class="ac-btn" type="button" data-report-dismiss="${esc(r.id)}" title="تجاهل التبليغ" aria-label="تجاهل التبليغ">${checkSvg}</button>
      </div>
    </article>`;
  }).join('');
}

// مراقبة الأخبار: كل المنشورات
async function loadPosts() {
  try {
    const { posts } = await api('/api/admin/posts');
    state.posts = posts || [];
  } catch {
    state.posts = [];
  }
  renderPosts();
}

function renderPosts() {
  const list = $('#admin-posts-list');
  if (!list) return;
  const rows = state.posts || [];
  $('#posts-empty')?.classList.toggle('hidden', rows.length > 0);
  list.innerHTML = rows.map((p) => {
    let imgs = [];
    try { imgs = JSON.parse(p.images || '[]'); } catch { imgs = []; }
    if (!Array.isArray(imgs)) imgs = [];
    const all = [...new Set([p.image_url, ...imgs].filter(Boolean))].slice(0, 4);
    return `
    <article class="admin-post glass" data-post-id="${esc(p.id)}">
      <header class="ap-head">
        <span class="ap-avatar" aria-hidden="true">${esc(initials(p.artisan_name || '؟'))}</span>
        <span class="ap-who">
          <strong>${esc(p.artisan_name || 'حرفي')}</strong>
          <small>${relTime(p.created_at)}</small>
        </span>
        <button class="ac-btn danger ap-del" type="button" data-post-del="${esc(p.id)}" title="حذف المنشور" aria-label="حذف المنشور">${trashSvg}</button>
      </header>
      ${p.body ? `<p class="ap-body">${esc(p.body)}</p>` : ''}
      ${all.length ? `<div class="ap-gallery count-${all.length}">${all.map((u) => `<img src="${esc(u)}" alt="" loading="lazy">`).join('')}</div>` : ''}
      ${(p.price || p.service_link) ? `<div class="ap-extra">${p.price ? `<span>${esc(p.price)}</span>` : ''}${p.service_link ? `<a href="${esc(p.service_link)}" target="_blank" rel="noopener">رابط الخدمة ↗</a>` : ''}</div>` : ''}
      <div class="ap-stats">
        <span title="مشاهدات">👁 ${Number(p.views) || 0}</span>
        <span title="تفاعلات">❤️ ${Number(p.likes) || 0}</span>
        <span title="تعليقات">💬 ${Number(p.comments) || 0}</span>
      </div>
      <div class="ap-actions">
        <button class="ap-btn" type="button" data-post-comments="${esc(p.id)}">💬 شوف التعليقات (${Number(p.comments) || 0})</button>
      </div>
      <div class="ap-comments hidden" data-comments-box="${esc(p.id)}"></div>
    </article>`;
  }).join('');
}

async function loadPostComments(id, box) {
  if (!box) return;
  box.innerHTML = '<p class="ac-bio">راه يجيب...</p>';
  try {
    const { comments } = await api('/api/admin/posts/' + id + '/comments');
    const rows = comments || [];
    box.innerHTML = rows.length
      ? rows.map((c) => `
        <div class="ap-comment">
          <strong>${esc(c.user_name || 'مستخدم')} <small>${relTime(c.created_at)}</small></strong>
          <p>${esc(c.body)}</p>
        </div>`).join('')
      : '<p class="ac-bio">ما كاين حتى تعليق.</p>';
  } catch {
    box.innerHTML = '<p class="ac-bio">ما قدرناش نحمّلو التعليقات.</p>';
  }
}

function openApplicationForm(a) {
  state.editingApplicationId = a.id;
  $('#application-form-body').innerHTML = `
    <label class="glass-field"><span>الاسم <em>*</em></span><input name="name" value="${esc(a.name)}" maxlength="80"></label>
    <label class="glass-field"><span>التيليفون <em>*</em></span><input name="phone" value="${esc(a.phone)}" maxlength="24" inputmode="tel"></label>
    <label class="glass-field"><span>الحرفة</span><select name="specialty">${specialtyOptions(a.specialty)}</select></label>
    <label class="glass-field"><span>المدينة</span><input name="city" value="${esc(a.city)}" maxlength="60"></label>
    <label class="glass-field"><span>الحي</span><input name="neighborhood" value="${esc(a.neighborhood)}" maxlength="60"></label>
    <label class="glass-field"><span>سنوات الخبرة</span><input name="experience" type="number" min="0" max="70" value="${Number(a.experience) || 0}"></label>
    <label class="glass-field field-full"><span>وصف</span><textarea name="bio" rows="3" maxlength="500">${esc(a.bio)}</textarea></label>`;
  openModal('application-modal');
}

async function onSubmitApplication(e) {
  e.preventDefault();
  const fd = new FormData(e.currentTarget);
  const payload = {
    name: String(fd.get('name') || '').trim(),
    phone: String(fd.get('phone') || '').trim(),
    specialty: String(fd.get('specialty') || ''),
    city: String(fd.get('city') || '').trim(),
    neighborhood: String(fd.get('neighborhood') || '').trim(),
    experience: Number(fd.get('experience') || 0),
    bio: String(fd.get('bio') || '').trim(),
  };
  if (payload.name.length < 2) return toast('كتب الاسم', 'error');
  const btn = $('#application-form-submit');
  btn.disabled = true;
  try {
    const { application } = await api('/api/admin/applications/' + state.editingApplicationId, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    const i = state.applications.findIndex((x) => x.id === application.id);
    if (i > -1) state.applications[i] = application;
    closeModal($('#application-modal'));
    renderApplications();
    toast('تحفظ التعديل');
  } catch (err) {
    handleApiError(err);
  } finally {
    btn.disabled = false;
  }
}

async function approveApplication(a) {
  const ok = await confirmDialog({
    title: 'قبول الطلب',
    message: `راح يتزاد «${a.name}» فقائمة الحرفيين ويبان فالتطبيق. واش متأكد؟`,
    confirmLabel: 'قبول',
    icon: '✅',
    danger: false,
  });
  if (!ok) return;
  try {
    await api('/api/admin/applications/' + a.id + '/approve', { method: 'POST', body: '{}' });
    toast('تقبل الطلب — تزاد الحرفي');
    loadData();
  } catch (err) {
    handleApiError(err);
  }
}

async function deleteApplication(a) {
  const ok = await confirmDialog({
    title: 'حذف الطلب',
    message: `واش متأكد تحب تحذف طلب «${a.name}»؟ راح يتحيد حتى من التطليفون.`,
    confirmLabel: 'حذف',
  });
  if (!ok) return;
  try {
    await api('/api/admin/applications/' + a.id, { method: 'DELETE' });
    state.applications = state.applications.filter((x) => x.id !== a.id);
    renderApplications();
    updateSidebarCounts();
    refreshStats();
    toast('تحذف الطلب');
  } catch (err) {
    handleApiError(err);
  }
}

async function rejectApplication(a) {
  const ok = await confirmDialog({
    title: 'رفض الطلب',
    message: `واش متأكد تحب ترفض طلب «${a.name}»؟`,
    confirmLabel: 'رفض',
    icon: '❌',
  });
  if (!ok) return;
  try {
    const { application } = await api('/api/admin/applications/' + a.id, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'rejected' }),
    });
    const i = state.applications.findIndex((x) => x.id === application.id);
    if (i > -1) state.applications[i] = application;
    renderApplications();
    updateSidebarCounts();
    toast('ترفض الطلب');
  } catch (err) {
    handleApiError(err);
  }
}

// ---------------------------------------------------------------------------
// المتجر (عتاد ومستلزمات الحرفيين)
// ---------------------------------------------------------------------------
function renderProducts() {
  const list = $('#products-list');
  if (!list) return;
  const q = state.productQuery;
  const rows = state.products.filter((p) =>
    !q || String(p.name).includes(q) || String(p.category || '').includes(q));
  $('#products-empty').classList.toggle('hidden', rows.length > 0);
  list.innerHTML = rows.map((p) => `
    <article class="product-admin-card glass" data-id="${esc(p.id)}">
      <div class="pac-img">${p.url ? `<img src="${esc(p.url)}" alt="${esc(p.name)}" loading="lazy">` : '<span aria-hidden="true">🛍️</span>'}</div>
      <div class="pac-body">
        <div class="pac-top">
          <strong>${esc(p.name)}</strong>
          ${p.price ? `<span class="pill">${esc(p.price)}</span>` : ''}
        </div>
        <div class="pac-line">
          ${p.category ? `<span class="cell-muted">${esc(p.category)}</span>` : ''}
          ${p.phone ? `<span class="cell-muted" dir="ltr">${esc(p.phone)}</span>` : ''}${p.seller_id ? `<span class="cell-muted">🛍️ ${esc((state.artisans.find((a) => a.id === p.seller_id) || {}).name || '')}</span>` : ''}
          <span class="status-select ${p.active ? 'st-available' : 'st-hidden'}">${p.active ? 'ظاهر' : 'مخفي'}</span>
          <span class="status-select ${p.sold ? 'st-hidden' : 'st-available'}">${p.sold ? 'مباع' : 'متوفر'}</span>
          ${p.created_at ? `<span class="cell-muted">${esc(relTime(p.created_at))}</span>` : ''}
        </div>
        ${p.description ? `<p class="pac-desc">${esc(p.description)}</p>` : ''}
      </div>
      <div class="pac-actions">
        <button class="ac-btn" type="button" data-action="edit" title="تعديل المنتج" aria-label="تعديل المنتج">${editSvg}</button>
        <button class="ac-btn ${p.sold ? 'ok' : ''}" type="button" data-action="sold" title="${p.sold ? 'رجّعه متوفر' : 'علّمه كمباع'}" aria-label="${p.sold ? 'رجّعه متوفر' : 'علّمه كمباع'}">${p.sold ? checkSvg : bagSvg}</button>
        <button class="ac-btn ${p.active ? 'no' : 'ok'}" type="button" data-action="toggle" title="${p.active ? 'خبي من التطبيق' : 'ظهر فالتطبيق'}" aria-label="${p.active ? 'خبي من التطبيق' : 'ظهر فالتطبيق'}">${p.active ? xSvg : checkSvg}</button>
        <button class="ac-btn danger" type="button" data-action="delete" title="حذف المنتج" aria-label="حذف المنتج">${trashSvg}</button>
      </div>
    </article>`).join('');
}

// الصور الإضافية ديال المنتج (حتى 3): كل خانة إما رابط قديم ولا ملف جديد
function parseExtraImages(p) {
  const out = [null, null, null];
  try {
    const arr = JSON.parse((p && p.images) || '[]');
    if (Array.isArray(arr)) {
      arr.slice(0, 3).forEach((x, i) => {
        const url = typeof x === 'string' ? x : (x && x.url);
        if (url) out[i] = { url };
      });
    }
  } catch { /* ignore */ }
  return out;
}

function extraSlotHtml(i) {
  const item = state.productImages[i];
  if (!item) {
    return `<button class="pe-slot" type="button" data-pe-add="${i}" aria-label="زيد صورة ${i + 1}">+</button>`;
  }
  return `<span class="pe-slot filled"><img src="${esc(item.url || item.preview)}" alt=""><button class="pe-del" type="button" data-pe-remove="${i}" aria-label="حيد الصورة">×</button></span>`;
}

function renderExtraSlots() {
  const grid = $('#product-extra-slots');
  if (grid) grid.innerHTML = [0, 1, 2].map(extraSlotHtml).join('');
}

function openProductForm(p) {
  state.editingProductId = p ? p.id : null;
  state.productImage = null;
  state.productImages = p ? parseExtraImages(p) : [null, null, null];
  state.extraSlot = null;
  $('#product-modal-title').textContent = p ? 'تعديل المنتج' : 'منتج جديد';
  const cats = state.specialties.map((s) => `<option value="${esc(s.label)}"></option>`).join('');
  $('#product-form-body').innerHTML = `
    <label class="glass-field"><span>اسم المنتج <em>*</em></span><input name="name" value="${p ? esc(p.name) : ''}" maxlength="80" placeholder="مثال: ماكينة قص البلاط"></label>
    <label class="glass-field"><span>السعر</span><input name="price" value="${p ? esc(p.price) : ''}" maxlength="40" placeholder="مثال: 12000 دج"></label>
    <label class="glass-field"><span>التيليفون</span><input name="phone" value="${p ? esc(p.phone) : ''}" maxlength="24" inputmode="tel" placeholder="0665003037"></label>
    <label class="glass-field"><span>التصنيف</span><input name="category" list="product-categories" value="${p ? esc(p.category) : ''}" maxlength="60" placeholder="مثال: الكهرباء"><datalist id="product-categories">${cats}</datalist></label>
    <label class="glass-field"><span>البائع (حرفي)</span>
      <select name="seller_id">
        <option value="">بلا بائع محدد</option>
        ${state.artisans.filter((a) => a.can_sell).map((a) => `<option value="${esc(a.id)}" ${p && p.seller_id === a.id ? 'selected' : ''}>${esc(a.name)}${a.specialty ? ' — ' + esc(a.specialty) : ''}</option>`).join('')}
      </select>
    </label>
    <label class="glass-field field-full"><span>الوصف</span><textarea name="description" rows="3" maxlength="600" placeholder="واش هاد المنتج، حالة، موديل...">${p ? esc(p.description) : ''}</textarea></label>
    <div class="glass-field field-full">
      <span>الصورة الرئيسية</span>
      <div class="product-img-field">
        <span class="product-img-preview" id="product-img-preview">${p && p.url ? `<img src="${esc(p.url)}" alt="">` : '<small>ما كاين حتى صورة</small>'}</span>
        <label class="btn-glass product-img-btn">
          <input type="file" id="product-image-file" accept="image/jpeg,image/png,image/webp" hidden>
          ${p && p.url ? 'بدّل الصورة' : 'زيد صورة'}
        </label>
      </div>
    </div>
    <div class="glass-field field-full">
      <span>صور إضافية (حتى 3)</span>
      <div class="product-extra-grid" id="product-extra-slots">${[0, 1, 2].map(extraSlotHtml).join('')}</div>
      <input type="file" id="product-extra-file" accept="image/jpeg,image/png,image/webp" hidden>
      <small class="settings-hint">كيبانو مصغّرين تحت الصورة فالمتجر، والضغط عليهم كيبدل الصورة الكبيرة.</small>
    </div>
    <label class="switch field-full">
      <input type="checkbox" name="active" ${!p || p.active ? 'checked' : ''}>
      <span class="track"></span>
      ظاهر فالمتجر
    </label>
    <label class="switch field-full">
      <input type="checkbox" name="sold" ${p && p.sold ? 'checked' : ''}>
      <span class="track"></span>
      مباع (ما كيبقاش معروض كمتوفر)
    </label>`;
  $('#product-image-file').addEventListener('change', onProductImageChange);
  $('#product-extra-slots').addEventListener('click', (e) => {
    const add = e.target.closest('[data-pe-add]');
    const rm = e.target.closest('[data-pe-remove]');
    if (add) {
      state.extraSlot = Number(add.dataset.peAdd);
      $('#product-extra-file').click();
    } else if (rm) {
      state.productImages[Number(rm.dataset.peRemove)] = null;
      renderExtraSlots();
    }
  });
  $('#product-extra-file').addEventListener('change', onExtraImageChange);
  openModal('product-modal');
}

function onExtraImageChange(e) {
  const file = e.target.files && e.target.files[0];
  const slot = state.extraSlot;
  if (!file || slot === null || slot === undefined) return;
  const reader = new FileReader();
  reader.onload = () => {
    const dataUrl = String(reader.result || '');
    state.productImages[slot] = {
      data: dataUrl.replace(/^data:[^,]+,/, ''),
      mime: file.type || 'image/jpeg',
      filename: file.name,
      preview: dataUrl,
    };
    renderExtraSlots();
  };
  reader.readAsDataURL(file);
  e.target.value = '';
}

function onProductImageChange(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const dataUrl = String(reader.result || '');
    const data = dataUrl.replace(/^data:[^,]+,/, '');
    state.productImage = { data, mime: file.type || 'image/jpeg', filename: file.name };
    const prev = $('#product-img-preview');
    if (prev) prev.innerHTML = `<img src="${dataUrl}" alt="">`;
  };
  reader.readAsDataURL(file);
}

async function onSubmitProduct(e) {
  e.preventDefault();
  const fd = new FormData(e.currentTarget);
  const payload = {
    name: String(fd.get('name') || '').trim(),
    price: String(fd.get('price') || '').trim(),
    phone: String(fd.get('phone') || '').trim(),
    category: String(fd.get('category') || '').trim(),
    seller_id: String(fd.get('seller_id') || ''),
    description: String(fd.get('description') || '').trim(),
    active: !!fd.get('active'),
    sold: !!fd.get('sold'),
  };
  if (payload.name.length < 2) return toast('كتب اسم المنتج', 'error');
  if (state.productImage) Object.assign(payload, state.productImage);
  // الصور الإضافية: القديمة كتبقى كرابط، والجديدة كتترفع
  payload.images = (state.productImages || []).filter(Boolean).map((s) =>
    s.url ? s.url : { data: s.data, mime: s.mime, filename: s.filename });

  const btn = $('#product-form-submit');
  btn.disabled = true;
  try {
    const editing = state.editingProductId;
    const { product } = await api(editing ? '/api/admin/products/' + editing : '/api/admin/products', {
      method: editing ? 'PATCH' : 'POST',
      body: JSON.stringify(payload),
    });
    const i = state.products.findIndex((x) => x.id === product.id);
    if (i > -1) state.products[i] = product;
    else state.products.unshift(product);
    renderProducts();
    updateSidebarCounts();
    refreshStats();
    closeModal($('#product-modal'));
    toast(editing ? 'تحفظ المنتج' : 'تزاد المنتج فالمتجر');
  } catch (err) {
    handleApiError(err);
  } finally {
    btn.disabled = false;
  }
}

async function toggleProduct(p) {
  try {
    const { product } = await api('/api/admin/products/' + p.id, {
      method: 'PATCH',
      body: JSON.stringify({ active: !p.active }),
    });
    const i = state.products.findIndex((x) => x.id === product.id);
    if (i > -1) state.products[i] = product;
    renderProducts();
    toast(product.active ? 'المنتج ولا ظاهر فالمتجر' : 'المنتج تخبى من المتجر');
  } catch (err) {
    handleApiError(err);
  }
}

async function toggleProductSold(p) {
  try {
    const { product } = await api('/api/admin/products/' + p.id, {
      method: 'PATCH',
      body: JSON.stringify({ sold: !p.sold }),
    });
    const i = state.products.findIndex((x) => x.id === product.id);
    if (i > -1) state.products[i] = product;
    renderProducts();
    toast(product.sold ? 'المنتج تعيّن كمباع' : 'المنتج رجع متوفر');
  } catch (err) {
    handleApiError(err);
  }
}

async function deleteProduct(p) {
  const ok = await confirmDialog({
    title: 'حذف المنتج',
    message: `واش متأكد تحب تحذف «${p.name}» من المتجر؟`,
    confirmLabel: 'حذف',
  });
  if (!ok) return;
  try {
    await api('/api/admin/products/' + p.id, { method: 'DELETE' });
    state.products = state.products.filter((x) => x.id !== p.id);
    renderProducts();
    updateSidebarCounts();
    refreshStats();
    toast('تحذف المنتج');
  } catch (err) {
    handleApiError(err);
  }
}

// عروض المنتجات اللي كيبعثوها الحرفيين من التطبيق
function renderProductOffers() {
  const panel = $('#product-offers-panel');
  const list = $('#product-offers-list');
  if (!panel || !list) return;
  const rows = state.productOffers || [];
  panel.classList.toggle('hidden', rows.length === 0);
  list.innerHTML = rows.map((o) => `
    <article class="product-admin-card glass" data-offer-id="${esc(o.id)}">
      <div class="pac-img">${o.image_url ? `<img src="${esc(o.image_url)}" alt="${esc(o.name)}" loading="lazy">` : '<span aria-hidden="true">🛍️</span>'}</div>
      <div class="pac-body">
        <div class="pac-top">
          <strong>${esc(o.name)}</strong>
          ${o.price ? `<span class="pill">${esc(o.price)}</span>` : ''}
        </div>
        <div class="pac-line">
          ${o.artisan_name ? `<span class="cell-muted">${esc(o.artisan_name)}</span>` : ''}
          ${o.phone ? `<span class="cell-muted" dir="ltr">${esc(o.phone)}</span>` : ''}
          <span class="cell-muted">${esc(relTime(o.created_at))}</span>
        </div>
        ${o.description ? `<p class="pac-desc">${esc(o.description)}</p>` : ''}
        <div class="offer-actions">
          <button class="btn-glow btn-sm" type="button" data-offer-action="accept">قبول ونشر</button>
          <button class="btn-glass btn-sm" type="button" data-offer-action="reject">رفض</button>
        </div>
      </div>
    </article>`).join('');
}

async function acceptOffer(o) {
  try {
    const { product } = await api('/api/admin/product-offers/' + o.id + '/accept', { method: 'POST', body: '{}' });
    state.productOffers = state.productOffers.filter((x) => x.id !== o.id);
    state.products.unshift(product);
    renderProductOffers();
    renderProducts();
    updateSidebarCounts();
    refreshStats();
    toast('تنشر المنتج — زيد ليه صورة من التعديل');
  } catch (err) {
    handleApiError(err);
  }
}

async function rejectOffer(o) {
  const ok = await confirmDialog({
    title: 'رفض العرض',
    message: `واش متأكد تحب ترفض عرض «${o.name}»؟`,
    confirmLabel: 'رفض',
    icon: '❌',
  });
  if (!ok) return;
  try {
    await api('/api/admin/product-offers/' + o.id, { method: 'DELETE' });
    state.productOffers = state.productOffers.filter((x) => x.id !== o.id);
    renderProductOffers();
    toast('ترفض العرض');
  } catch (err) {
    handleApiError(err);
  }
}

// ---------------------------------------------------------------------------
// فورم الحرفي
// ---------------------------------------------------------------------------
function specialtyOptions(selected) {
  return `<option value="">اختار التخصص</option>` +
    state.specialties.map((s) => `<option value="${esc(s.label)}" ${s.label === selected ? 'selected' : ''}>${s.emoji} ${esc(s.label)}</option>`).join('');
}

function cityOptions(selected) {
  const cities = (state.meta && state.meta.cities) || [];
  const list = selected && !cities.includes(selected) ? [selected, ...cities] : cities;
  return list
    .map((c) => `<option value="${esc(c)}" ${c === selected ? 'selected' : ''}>${esc(c)}</option>`)
    .join('');
}

function openArtisanForm(a = null) {
  state.editingId = a ? a.id : null;
  $('#artisan-form-title').textContent = a ? 'تعديل الحرفي' : 'حرفي جديد';
  $('#artisan-form-sub').textContent = a ? `راه نبدلو معلومات ${a.name}` : 'عمر المعلومات وخليها واضحة للناس.';
  const v = a || {
    name: '', phone: '', specialty: '', city: '', neighborhood: '', experience: 0,
    competence: 3, reputation: 0, reviews: 0, status: 'available', verified: 0, bio: '',
  };

  $('#artisan-form-body').innerHTML = `
    <label class="glass-field">
      <span>الاسم الكامل <em>*</em></span>
      <input name="name" value="${esc(v.name)}" maxlength="80" placeholder="مثال: أحمد بوزيد">
    </label>
    <label class="glass-field">
      <span>رقم الهاتف <em>*</em></span>
      <input name="phone" value="${esc(v.phone)}" maxlength="24" inputmode="tel" placeholder="06 00 00 00 00">
    </label>
    <label class="glass-field">
      <span>التخصص الحرفي <em>*</em></span>
      <select name="specialty">${specialtyOptions(v.specialty)}</select>
    </label>
    <label class="glass-field">
      <span>المدينة</span>
      <select name="city">
        <option value="">اختار المدينة</option>
        ${cityOptions(v.city)}
      </select>
    </label>
    <label class="glass-field">
      <span>الحي / المنطقة</span>
      <input name="neighborhood" value="${esc(v.neighborhood)}" maxlength="60" placeholder="مثال: وسط المدينة">
    </label>
    <label class="glass-field">
      <span>سنوات الخبرة</span>
      <input name="experience" type="number" min="0" max="70" value="${Number(v.experience) || 0}">
    </label>
    <label class="glass-field range-field">
      <span>الكفاءة (1 حتى 5)</span>
      <input name="competence" type="range" min="1" max="5" step="1" value="${v.competence}" data-range="competence">
      <span class="range-value"><span class="dots" id="competence-dots"></span> <b id="competence-value">${v.competence}/5</b></span>
    </label>
    <label class="glass-field range-field">
      <span>السمعة (0 حتى 5)</span>
      <input name="reputation" type="range" min="0" max="5" step="0.1" value="${Number(v.reputation)}" data-range="reputation">
      <span class="range-value"><span class="rep">★ <b id="reputation-value">${Number(v.reputation).toFixed(1)}</b></span></span>
    </label>
    <label class="glass-field">
      <span>عدد التقييمات</span>
      <input name="reviews" type="number" min="0" max="1000000" value="${Number(v.reviews) || 0}">
    </label>
    <label class="glass-field">
      <span>الحالة</span>
      <select name="status">
        <option value="available" ${v.status === 'available' ? 'selected' : ''}>متاح</option>
        <option value="busy" ${v.status === 'busy' ? 'selected' : ''}>مشغول</option>
        <option value="hidden" ${v.status === 'hidden' ? 'selected' : ''}>مخفي من التطبيق</option>
      </select>
    </label>
    <label class="switch field-full">
      <input type="checkbox" name="verified" ${v.verified ? 'checked' : ''}>
      <span class="track"></span>
      حرفي موثق (تظهر علامة التوثيق)
    </label>
    <label class="switch field-full">
      <input type="checkbox" name="featured" ${v.featured ? 'checked' : ''}>
      <span class="track"></span>
      ⭐ حرفي مميز (كيبان فالواجهة الرئيسية)
    </label>
    <label class="switch field-full">
      <input type="checkbox" name="can_sell" ${v.can_sell ? 'checked' : ''}>
      <span class="track"></span>
      🛍️ يبيع فالمتجر (يقدر يكون بائع ديال المنتجات)
    </label>
    <div class="glass-field field-full">
      <span>الامتيازات</span>
      <div class="badge-picker">
        ${((state.meta && state.meta.badges) || []).map((b) => `
          <label class="badge-opt">
            <input type="checkbox" name="badges" value="${esc(b.key)}" ${String(v.badges || '').split(',').includes(b.key) ? 'checked' : ''}>
            <span>${b.emoji} ${esc(b.label)}</span>
          </label>`).join('')}
      </div>
    </div>
    <label class="glass-field field-full">
      <span>وصف قصير</span>
      <textarea name="bio" rows="3" maxlength="500" placeholder="واش يقدم هاد الحرفي، واش يعرف يدير...">${esc(v.bio)}</textarea>
    </label>`;

  bindRange('competence');
  bindRange('reputation');
  if (a) {
    loadArtisanRatings(a.id);
    loadArtisanWorks(a.id);
  }
  openModal('artisan-form-modal');
}

async function loadArtisanRatings(artisanId) {
  const body = $('#artisan-form-body');
  if (!body) return;
  const old = body.querySelector('.ratings-box');
  if (old) old.remove();
  try {
    const { ratings } = await api(`/api/admin/artisans/${artisanId}/ratings`);
    const box = document.createElement('div');
    box.className = 'ratings-box';
    const avg = ratings.length
      ? (ratings.reduce((sum, r) => sum + Number(r.rating), 0) / ratings.length).toFixed(1)
      : '0.0';
    box.innerHTML = `<h4>تقييمات المستخدمين (${ratings.length}) · متوسط ${avg} ★</h4>` + (ratings.length ? ratings.map((r) => `
      <div class="rating-row" data-rating-id="${esc(r.id)}">
        <span class="rating-stars" dir="ltr">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</span>
        <div class="rating-body">
          <strong>${esc(r.user_name)}</strong>
          ${r.comment ? `<span>${esc(r.comment)}</span>` : ''}
          <small>${relTime(r.created_at)}</small>
        </div>
        <button class="icon-btn danger" type="button" data-action="rating-delete" title="حذف التقييم">${trashSvg}</button>
      </div>`).join('') : '<p class="mini-empty">ما كاين حتى تقييم من المستخدمين.</p>');
    body.appendChild(box);
  } catch { /* ignore */ }
}

// صور الأعمال
async function loadArtisanWorks(artisanId) {
  const body = $('#artisan-form-body');
  if (!body) return;
  const old = body.querySelector('.works-box');
  if (old) old.remove();
  try {
    const { works } = await api(`/api/admin/artisans/${artisanId}/works`);
    const box = document.createElement('div');
    box.className = 'works-box';
    box.dataset.artisanId = artisanId;
    box.innerHTML = `
      <h4>صور الأعمال (${works.length})</h4>
      <div class="works-grid">
        ${works.map((w) => `
          <div class="work-thumb" data-work-id="${esc(w.id)}">
            <img src="${esc(w.url)}" alt="" loading="lazy">
            <button class="work-del" type="button" data-action="work-delete" title="حذف الصورة">${trashSvg}</button>
          </div>`).join('') || '<p class="mini-empty">ما كاين حتى صورة.</p>'}
      </div>
      <label class="btn-glass works-upload">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>
        زيد صورة
        <input type="file" id="works-file" accept="image/jpeg,image/png,image/webp" multiple hidden>
      </label>`;
    body.appendChild(box);
    $('#works-file').addEventListener('change', uploadWorks);
  } catch { /* ignore */ }
}

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function uploadWorks(e) {
  const input = e.currentTarget;
  const box = input.closest('.works-box');
  if (!box) return;
  const artisanId = box.dataset.artisanId;
  const files = [...input.files];
  for (const file of files) {
    if (file.size > 5 * 1024 * 1024) {
      toast('الصورة كبيرة بزاف (حد أقصى 5MB)', 'error');
      continue;
    }
    try {
      const data = await readFileAsDataURL(file);
      await api('/api/admin/works', {
        method: 'POST',
        body: JSON.stringify({ artisan_id: artisanId, filename: file.name, mime: file.type, data }),
      });
      toast('تزادت الصورة');
    } catch (err) {
      handleApiError(err);
    }
  }
  loadArtisanWorks(artisanId);
}

function bindRange(name) {
  const input = $(`#artisan-form-body [data-range="${name}"]`);
  if (!input) return;
  input.addEventListener('input', () => {
    if (name === 'competence') {
      const n = Number(input.value);
      $('#competence-value').textContent = `${n}/5`;
      $('#competence-dots').innerHTML = dotsHtml(n);
    } else {
      $('#reputation-value').textContent = Number(input.value).toFixed(1);
    }
  });
  input.dispatchEvent(new Event('input'));
}

async function onSubmitArtisan(e) {
  e.preventDefault();
  const form = e.currentTarget;
  const fd = new FormData(form);
  const payload = {
    name: String(fd.get('name') || '').trim(),
    phone: String(fd.get('phone') || '').trim(),
    specialty: String(fd.get('specialty') || ''),
    city: String(fd.get('city') || '').trim(),
    neighborhood: String(fd.get('neighborhood') || '').trim(),
    experience: Number(fd.get('experience') || 0),
    competence: Number(fd.get('competence') || 3),
    reputation: Number(fd.get('reputation') || 0),
    reviews: Number(fd.get('reviews') || 0),
    status: String(fd.get('status') || 'available'),
    verified: fd.get('verified') ? 1 : 0,
    featured: fd.get('featured') ? 1 : 0,
    can_sell: fd.get('can_sell') ? 1 : 0,
    badges: fd.getAll('badges').join(','),
    bio: String(fd.get('bio') || '').trim(),
  };

  if (payload.name.length < 2) return toast('كتب الاسم الكامل', 'error');
  if (!/^\+?[0-9][0-9\s\-()]{5,19}$/.test(payload.phone)) return toast('رقم الهاتف ماشي صحيح', 'error');
  if (!payload.specialty) return toast('اختار التخصص الحرفي', 'error');

  const btn = $('#artisan-form-submit');
  const old = btn.textContent;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> راه يسجل...';
  try {
    let result;
    if (state.editingId) {
      result = await api(`/api/admin/artisans/${state.editingId}`, { method: 'PUT', body: JSON.stringify(payload) });
    } else {
      result = await api('/api/admin/artisans', { method: 'POST', body: JSON.stringify(payload) });
    }
    const artisan = result.artisan;
    const i = state.artisans.findIndex((x) => x.id === artisan.id);
    if (i > -1) state.artisans[i] = artisan;
    else state.artisans.unshift(artisan);
    closeModal($('#artisan-form-modal'));
    renderArtisans();
    refreshStats();
    toast(state.editingId ? 'تبدل الحرفي بنجاح' : 'تزاد الحرفي بنجاح');
    state.editingId = null;
  } catch (err) {
    if (err instanceof ApiError && err.status === 422) toast(err.message, 'error');
    else handleApiError(err);
  } finally {
    btn.disabled = false;
    btn.textContent = old;
  }
}

// ---------------------------------------------------------------------------
// الطلبات
// ---------------------------------------------------------------------------
function renderRequests() {
  const counts = { all: state.requests.length, new: 0, in_progress: 0, done: 0, cancelled: 0 };
  state.requests.forEach((r) => { counts[r.status] = (counts[r.status] || 0) + 1; });

  const chips = [
    ['all', 'الكل'], ['new', 'جديدة'], ['in_progress', 'قيد المعالجة'], ['done', 'منجزة'], ['cancelled', 'ملغاة'],
  ];
  $('#request-chips').innerHTML = chips.map(([key, label]) => `
    <button type="button" class="chip-btn ${state.requestFilter === key ? 'active' : ''}" data-filter="${key}">
      ${label} <span class="n">${counts[key] || 0}</span>
    </button>`).join('');

  const rows = state.requestFilter === 'all'
    ? state.requests
    : state.requests.filter((r) => r.status === state.requestFilter);

  $('#requests-empty').classList.toggle('hidden', rows.length > 0);
  $('#requests-list').innerHTML = rows.map((r) => `
    <article class="request-card glass" data-id="${esc(r.id)}">
      <div class="request-head">
        <div>
          <div class="request-client">${esc(r.client_name)}</div>
          <a class="request-phone" href="tel:${esc(String(r.client_phone).replace(/[^\d+]/g, ''))}">${esc(r.client_phone)}</a>
        </div>
        <span class="request-date">${relTime(r.created_at)}</span>
      </div>
      <p class="request-msg">${esc(r.message)}</p>
      <div class="request-meta">
        ${r.specialty ? `<span class="pill">${emojiFor(r.specialty)} ${esc(r.specialty)}</span>` : ''}
        ${r.city ? `<span class="pill">📍 ${esc(r.city)}</span>` : ''}
      </div>
      <div class="request-actions">
        <select class="status-select rq-${r.status}" data-action="req-status" aria-label="حالة الطلب">
          ${Object.entries(REQ_STATUS).map(([v, l]) => `<option value="${v}" ${r.status === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
        <a class="btn-glass" href="tel:${esc(String(r.client_phone).replace(/[^\d+]/g, ''))}" style="padding:6px 12px;font-size:.78rem">📞 عيّط</a>
        <button class="icon-btn danger" type="button" data-action="req-delete" title="حذف الطلب" style="margin-inline-start:auto">${trashSvg}</button>
      </div>
    </article>`).join('');
}

async function patchRequest(id, status) {
  try {
    const { request } = await api(`/api/admin/requests/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
    const i = state.requests.findIndex((x) => x.id === id);
    if (i > -1) state.requests[i] = request;
    renderRequests();
    updateSidebarCounts();
    refreshStats();
    toast('تبدلت حالة الطلب');
  } catch (err) {
    handleApiError(err);
    renderRequests();
  }
}

async function deleteRequest(r) {
  const ok = await confirmDialog({
    title: 'حذف الطلب',
    message: `واش متأكد تحب تحذف طلب «${r.client_name}»؟`,
    confirmLabel: 'حذف',
  });
  if (!ok) return;
  try {
    await api(`/api/admin/requests/${r.id}`, { method: 'DELETE' });
    state.requests = state.requests.filter((x) => x.id !== r.id);
    renderRequests();
    updateSidebarCounts();
    refreshStats();
    toast('تحذف الطلب');
  } catch (err) {
    handleApiError(err);
  }
}

// ---------------------------------------------------------------------------
// الإعدادات
// ---------------------------------------------------------------------------
function renderAppLinks() {
  const urls = (state.meta && state.meta.urls && state.meta.urls.length)
    ? state.meta.urls
    : [location.origin + '/'];
  $('#app-links').innerHTML = urls.map((u, i) => `
    <div class="link-row">
      <span class="pill">${i === 0 ? 'هذا الجهاز' : 'الشبكة'}</span>
      <code>${esc(u)}</code>
      <button class="icon-btn" type="button" data-copy="${esc(u)}" aria-label="نسخ الرابط" title="نسخ">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
      </button>
    </div>`).join('');
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  toast('تنسخ الرابط');
}

async function onChangePassword(e) {
  e.preventDefault();
  const form = e.currentTarget;
  const fd = new FormData(form);
  const current = String(fd.get('current') || '');
  const next = String(fd.get('next') || '');
  const confirm = String(fd.get('confirm') || '');
  if (next !== confirm) return toast('كلمة السر الجديدة ما تتطابقش', 'error');
  if (next.length < 6) return toast('لازم كلمة السر الجديدة تكون 6 حروف على الأقل', 'error');
  const btn = form.querySelector('button[type="submit"]');
  btn.disabled = true;
  try {
    await api('/api/admin/password', { method: 'POST', body: JSON.stringify({ current, next }) });
    form.reset();
    $('#login-hint').classList.add('hidden');
    toast('تبدلت كلمة السر بنجاح');
  } catch (err) {
    handleApiError(err);
  } finally {
    btn.disabled = false;
  }
}

async function onPublishData() {
  const btn = $('#publish-data-btn');
  const status = $('#publish-data-status');
  if (!btn || !status) return;
  btn.disabled = true;
  status.textContent = 'راه ينشر...';
  try {
    const result = await api('/api/admin/publish-data', { method: 'POST', body: '{}' });
    status.textContent = result.message || 'تنشرت';
    toast(result.message || 'تنشرت الداتا', result.ok === false ? 'error' : 'success');
    refreshStats();
  } catch (err) {
    status.textContent = err.message;
    handleApiError(err);
  } finally {
    btn.disabled = false;
  }
}

// تحديث خفيف: كيجيب غير الطلبات والشكاوي والإحصائيات كل ثانيتين
async function pollInbox() {
  if (document.hidden || document.querySelector('.modal.open')) return;
  try {
    const [stats, complaints, requests, applications] = await Promise.all([
      api('/api/admin/stats'),
      api('/api/admin/complaints'),
      api('/api/admin/requests'),
      api('/api/admin/applications'),
    ]);
    const prevNewComplaints = state.complaints.filter((c) => c.status === 'new').length;
    const prevNewRequests = state.requests.filter((r) => r.status === 'new').length;
    const prevNewApplications = state.applications.filter((a) => a.status === 'new').length;

    const complaintsChanged = JSON.stringify(complaints.complaints) !== JSON.stringify(state.complaints);
    const requestsChanged = JSON.stringify(requests.requests) !== JSON.stringify(state.requests);
    const applicationsChanged = JSON.stringify(applications.applications) !== JSON.stringify(state.applications);

    state.stats = stats;
    state.complaints = complaints.complaints || [];
    state.requests = requests.requests || [];
    state.applications = applications.applications || [];

    const newComplaints = state.complaints.filter((c) => c.status === 'new').length;
    const newRequests = state.requests.filter((r) => r.status === 'new').length;
    const newApplications = state.applications.filter((a) => a.status === 'new').length;
    if (newComplaints > prevNewComplaints) toast('وصلات شكوى جديدة', 'success');
    else if (newRequests > prevNewRequests) toast('وصل طلب جديد', 'success');
    else if (newApplications > prevNewApplications) toast('وصل طلب تسجيل حرفي جديد', 'success');

    updateSidebarCounts();
    if (complaintsChanged) renderComplaints();
    if (requestsChanged) renderRequests();
    if (applicationsChanged) renderApplications();
    if (complaintsChanged || requestsChanged || applicationsChanged) renderOverview();
  } catch { /* السيرفر ماشي متاح */ }
}

// ---------------------------------------------------------------------------
// التنقل
// ---------------------------------------------------------------------------
const VIEW_META = {
  overview: ['نظرة عامة', 'كلشي على حرفي في صفحة وحدة'],
  artisans: ['الحرفيون', 'زيد، بدل، وتحكم في الحرفيين'],
  requests: ['الطلبات', 'طلبات الناس اللي يبغاو خدمة'],
  complaints: ['الشكاوي', 'شكاوي الناس على الحرفيين'],
  applications: ['طلبات الحرفيين', 'طلبات التسجيل اللي جاو من التطبيق'],
  reports: ['التبليغات', 'المنشورات اللي بلّغو عليها الناس'],
  store: ['المتجر', 'عتاد ومستلزمات الحرفيين اللي كتباع فالتطبيق'],
  settings: ['الإعدادات', 'كلمة السر، الروابط، والنسخ الاحتياطي'],
};

function setView(view, updateHash = true) {
  if (!VIEW_META[view]) view = 'overview';
  state.view = view;
  $$('.view').forEach((el) => el.classList.add('hidden'));
  const target = document.getElementById('view-' + view);
  if (target) target.classList.remove('hidden');
  $$('.side-nav button').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  $('#view-title').textContent = VIEW_META[view][0];
  $('#view-sub').textContent = VIEW_META[view][1];
  if (view === 'reports') {
    loadReports();
    loadPosts();
  }
  if (updateHash) history.replaceState(null, '', '#' + view);
  closeSidebar();
}

function openSidebar() {
  $('#sidebar').classList.add('open');
  $('#side-backdrop').classList.add('show');
}

function closeSidebar() {
  $('#sidebar').classList.remove('open');
  $('#side-backdrop').classList.remove('show');
}

// ---------------------------------------------------------------------------
// الأحداث
// ---------------------------------------------------------------------------
function bindEvents() {
  $('#login-form').addEventListener('submit', onLogin);

  $('#toggle-password').addEventListener('click', () => {
    const input = $('#login-password');
    input.type = input.type === 'password' ? 'text' : 'password';
    input.focus();
  });

  $('#logout-btn').addEventListener('click', onLogout);
  $('#menu-btn').addEventListener('click', openSidebar);
  $('#side-close').addEventListener('click', closeSidebar);
  $('#side-backdrop').addEventListener('click', closeSidebar);

  $$('.side-nav button').forEach((btn) => btn.addEventListener('click', () => setView(btn.dataset.view)));

  document.addEventListener('click', (e) => {
    const goto = e.target.closest('[data-goto]');
    if (goto) setView(goto.dataset.goto);
    const copy = e.target.closest('[data-copy]');
    if (copy) copyText(copy.dataset.copy);
  });

  // فلاتر الحرفيين
  let timer = null;
  $('#artisan-search').addEventListener('input', (e) => {
    clearTimeout(timer);
    const value = e.target.value;
    timer = setTimeout(() => { state.filters.q = value; renderArtisans(); }, 120);
  });
  $('#artisan-specialty-filter').addEventListener('change', (e) => {
    state.filters.specialty = e.target.value;
    renderArtisans();
  });
  $('#artisan-status-filter').addEventListener('change', (e) => {
    state.filters.status = e.target.value;
    renderArtisans();
  });
  $('#add-artisan-btn')?.addEventListener('click', () => openArtisanForm(null));

  // أحداث جدول الحرفيين (سطح المكتب والموبايل)
  ['#artisan-rows', '#artisan-cards'].forEach((sel) => {
    const root = $(sel);
    root.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      const holder = e.target.closest('[data-id]');
      if (!btn || !holder) return;
      const a = state.artisans.find((x) => x.id === holder.dataset.id);
      if (!a) return;
      if (btn.dataset.action === 'edit') openArtisanForm(a);
      else if (btn.dataset.action === 'delete') deleteArtisan(a);
      else if (btn.dataset.action === 'verified') patchArtisan(a.id, { verified: a.verified ? 0 : 1 });
    });
    root.addEventListener('change', (e) => {
      const sel = e.target.closest('[data-action="status"]');
      const holder = e.target.closest('[data-id]');
      if (!sel || !holder) return;
      patchArtisan(holder.dataset.id, { status: sel.value });
    });
  });

  $('#artisan-form').addEventListener('submit', onSubmitArtisan);

  // الطلبات
  $('#request-chips').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-filter]');
    if (!chip) return;
    state.requestFilter = chip.dataset.filter;
    renderRequests();
  });

  $('#requests-list').addEventListener('change', (e) => {
    const sel = e.target.closest('[data-action="req-status"]');
    const holder = e.target.closest('[data-id]');
    if (!sel || !holder) return;
    patchRequest(holder.dataset.id, sel.value);
  });

  $('#requests-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action="req-delete"]');
    const holder = e.target.closest('[data-id]');
    if (!btn || !holder) return;
    const r = state.requests.find((x) => x.id === holder.dataset.id);
    if (r) deleteRequest(r);
  });

  // الشكاوي
  $('#complaint-chips').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-filter]');
    if (!chip) return;
    state.complaintFilter = chip.dataset.filter;
    renderComplaints();
  });

  $('#complaints-list').addEventListener('change', (e) => {
    const sel = e.target.closest('[data-action="complaint-status"]');
    const holder = e.target.closest('[data-id]');
    if (!sel || !holder) return;
    patchComplaint(holder.dataset.id, sel.value);
  });

  $('#complaints-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action="complaint-delete"]');
    const holder = e.target.closest('[data-id]');
    if (!btn || !holder) return;
    const c = state.complaints.find((x) => x.id === holder.dataset.id);
    if (c) deleteComplaint(c);
  });

  // طلبات الحرفيين
  $('#applications-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    const holder = e.target.closest('[data-id]');
    if (!btn || !holder) return;
    const a = state.applications.find((x) => x.id === holder.dataset.id);
    if (!a) return;
    if (btn.dataset.action === 'edit') openApplicationForm(a);
    else if (btn.dataset.action === 'approve') approveApplication(a);
    else if (btn.dataset.action === 'reject') rejectApplication(a);
    else if (btn.dataset.action === 'delete') deleteApplication(a);
  });

  $('#application-form').addEventListener('submit', onSubmitApplication);

  $('#reports-list')?.addEventListener('click', async (e) => {
    const delPost = e.target.closest('[data-report-del-post]');
    const dismiss = e.target.closest('[data-report-dismiss]');
    if (!delPost && !dismiss) return;
    try {
      if (delPost) await api('/api/admin/posts/' + delPost.dataset.reportDelPost, { method: 'DELETE' });
      else await api('/api/admin/post-reports/' + dismiss.dataset.reportDismiss, { method: 'DELETE' });
      toast(delPost ? 'تحذف المنشور' : 'تجاهلنا التبليغ', 'success');
      loadReports();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  $('#posts-refresh')?.addEventListener('click', loadPosts);
  $('#admin-posts-list')?.addEventListener('click', async (e) => {
    const cbtn = e.target.closest('[data-post-comments]');
    if (cbtn) {
      const id = cbtn.dataset.postComments;
      const box = document.querySelector(`[data-comments-box="${id}"]`);
      if (!box) return;
      const hidden = box.classList.toggle('hidden');
      if (!hidden) loadPostComments(id, box);
      return;
    }
    const btn = e.target.closest('[data-post-del]');
    if (!btn) return;
    const ok = await confirmDialog({ title: 'حذف المنشور؟', message: 'غادي يتحيد نهائياً من الأخبار.', confirmLabel: 'حذف' });
    if (!ok) return;
    try {
      await api('/api/admin/posts/' + btn.dataset.postDel, { method: 'DELETE' });
      toast('تحذف المنشور', 'success');
      loadPosts();
      loadReports();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // المتجر
  $('#add-product-btn')?.addEventListener('click', () => openProductForm(null));
  $('#product-form')?.addEventListener('submit', onSubmitProduct);

  let productTimer = null;
  $('#product-search')?.addEventListener('input', (e) => {
    clearTimeout(productTimer);
    const value = e.target.value.trim();
    productTimer = setTimeout(() => { state.productQuery = value; renderProducts(); }, 120);
  });

  $('#product-offers-list')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-offer-action]');
    const holder = e.target.closest('[data-offer-id]');
    if (!btn || !holder) return;
    const o = state.productOffers.find((x) => x.id === holder.dataset.offerId);
    if (!o) return;
    if (btn.dataset.offerAction === 'accept') acceptOffer(o);
    else if (btn.dataset.offerAction === 'reject') rejectOffer(o);
  });

  $('#products-list')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    const holder = e.target.closest('[data-id]');
    if (!btn || !holder) return;
    const p = state.products.find((x) => x.id === holder.dataset.id);
    if (!p) return;
    if (btn.dataset.action === 'edit') openProductForm(p);
    else if (btn.dataset.action === 'toggle') toggleProduct(p);
    else if (btn.dataset.action === 'sold') toggleProductSold(p);
    else if (btn.dataset.action === 'delete') deleteProduct(p);
  });

  $('#password-form').addEventListener('submit', onChangePassword);

  $('#artisan-form-body').addEventListener('click', async (e) => {
    const workBtn = e.target.closest('[data-action="work-delete"]');
    if (workBtn) {
      const thumb = workBtn.closest('[data-work-id]');
      const box = workBtn.closest('.works-box');
      const ok = await confirmDialog({
        title: 'حذف الصورة',
        message: 'واش متأكد تحب تحذف هاد الصورة؟',
        confirmLabel: 'حذف',
        icon: '🖼️',
      });
      if (!ok) return;
      try {
        await api('/api/admin/works/' + thumb.dataset.workId, { method: 'DELETE' });
        toast('تحذفت الصورة');
        loadArtisanWorks(box.dataset.artisanId);
      } catch (err) {
        handleApiError(err);
      }
      return;
    }

    const btn = e.target.closest('[data-action="rating-delete"]');
    if (!btn) return;
    const row = btn.closest('[data-rating-id]');
    if (!row) return;
    const ok = await confirmDialog({
      title: 'حذف التقييم',
      message: 'واش متأكد تحب تحذف هاد التقييم؟ راح تتحسب السمعة من جديد.',
      confirmLabel: 'حذف',
    });
    if (!ok) return;
    try {
      await api('/api/admin/ratings/' + row.dataset.ratingId, { method: 'DELETE' });
      row.remove();
      toast('تحذف التقييم');
      refreshStats();
    } catch (err) {
      handleApiError(err);
    }
  });

  $('#publish-data-btn')?.addEventListener('click', onPublishData);

  window.addEventListener('hashchange', () => {
    const view = location.hash.slice(1);
    if (VIEW_META[view] && view !== state.view) setView(view, false);
  });

  // تحديث أوتوماتيكي كل ثانية لاستقبال الشكاوي والتقييمات والطلبات
  setInterval(pollInbox, 1000);
}

// ---------------------------------------------------------------------------
// الإقلاع
// ---------------------------------------------------------------------------
async function init() {
  $('#topbar-date').textContent = new Intl.DateTimeFormat('ar-DZ', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(new Date());
  bindEvents();

  try {
    state.meta = await api('/api/meta');
    state.specialties = state.meta.specialties || [];
    if (state.meta.defaultPassword) $('#login-hint').classList.remove('hidden');
  } catch { /* السيرفر ماشي شغال */ }

  try {
    const me = await api('/api/me');
    if (me.authenticated) {
      showShell();
      await loadData();
      const hashView = location.hash.slice(1);
      setView(VIEW_META[hashView] ? hashView : 'overview', false);
    } else {
      showLogin();
    }
  } catch {
    showLogin();
  }
}

document.addEventListener('DOMContentLoaded', init);

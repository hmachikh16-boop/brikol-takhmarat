'use strict';

/* بريكول تخمارت — واجهة الناس */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

const PHONE_RE = /^\+?[0-9][0-9\s\-()]{5,19}$/;

const state = {
  artisans: [],
  cities: [],
  specialties: [],
  q: '',
  specialty: '',
  city: '',
  sort: 'reputation',
  meta: null,
};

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
  if (!res.ok) throw new Error((data && data.error) || 'وقع مشكل، عاود المحاولة');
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

function telHref(phone) {
  return 'tel:' + String(phone).replace(/[^\d+]/g, '');
}

function waHref(phone) {
  let digits = String(phone).replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 10) digits = '212' + digits.slice(1);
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

function starsHtml(rating) {
  const pct = Math.max(0, Math.min(100, (Number(rating) || 0) / 5 * 100));
  return `<span class="stars" style="--pct:${pct}%" role="img" aria-label="${esc(rating)} من 5"><i></i></span>`;
}

function emojiFor(label) {
  return state.specialties.find((s) => s.label === label)?.emoji || '🛠️';
}

function statusHtml(status) {
  if (status === 'busy') return '<span class="status busy"><span class="dot"></span> مشغول دابا</span>';
  return '<span class="status available"><span class="dot"></span> متاح دابا</span>';
}

const verifiedSvg = `<svg class="verified-badge" viewBox="0 0 24 24" width="16" height="16" fill="currentColor" role="img" aria-label="موثق"><circle cx="12" cy="12" r="10"/><path d="m7.5 12.5 3 3 6-6.5" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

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
// العرض
// ---------------------------------------------------------------------------
function renderSpecialties() {
  const counts = {};
  state.artisans.forEach((a) => { counts[a.specialty] = (counts[a.specialty] || 0) + 1; });

  $('#specialty-grid').innerHTML = state.specialties.map((s) => {
    const count = counts[s.label] || 0;
    return `
      <button type="button" class="specialty-card ${state.specialty === s.label ? 'active' : ''}" data-specialty="${esc(s.label)}">
        <span class="specialty-emoji" aria-hidden="true">${s.emoji}</span>
        <strong>${esc(s.label)}</strong>
        <small>${count ? count + ' حرفي' : 'قريباً'}</small>
      </button>`;
  }).join('');

  const chips = [`<button type="button" class="chip ${state.specialty ? '' : 'active'}" data-specialty="">الكل</button>`];
  state.specialties.forEach((s) => {
    if (!counts[s.label]) return;
    chips.push(`<button type="button" class="chip ${state.specialty === s.label ? 'active' : ''}" data-specialty="${esc(s.label)}">${s.emoji} ${esc(s.label)}</button>`);
  });
  $('#filter-chips').innerHTML = chips.join('');

  const citySelect = $('#city-filter');
  const current = state.city;
  citySelect.innerHTML = `<option value="">كل المدن</option>` +
    state.cities.map((c) => `<option value="${esc(c)}" ${c === current ? 'selected' : ''}>${esc(c)}</option>`).join('');
}

function renderStats() {
  $('#stat-artisans').textContent = state.artisans.length;
  $('#stat-specialties').textContent = new Set(state.artisans.map((a) => a.specialty)).size;
  $('#stat-cities').textContent = state.cities.length;
}

function visibleArtisans() {
  let rows = state.artisans.slice();
  const q = state.q.trim().toLowerCase();
  if (q) {
    rows = rows.filter((a) =>
      [a.name, a.specialty, a.city, a.neighborhood].join(' ').toLowerCase().includes(q)
    );
  }
  if (state.specialty) rows = rows.filter((a) => a.specialty === state.specialty);
  if (state.city) rows = rows.filter((a) => a.city === state.city);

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
        <div class="avatar ${palette(a.name)}" aria-hidden="true">${esc(initials(a.name))}</div>
        <div class="artisan-headline">
          <div class="artisan-name">${esc(a.name)} ${a.verified ? verifiedSvg : ''}</div>
          <div class="artisan-meta">
            <span>${emojiFor(a.specialty)} ${esc(a.specialty)}</span>
            ${a.city ? `<span>📍 ${esc(a.city)}${a.neighborhood ? ' — ' + esc(a.neighborhood) : ''}</span>` : ''}
          </div>
        </div>
        ${statusHtml(a.status)}
      </div>
      <div class="stars-row">
        ${starsHtml(a.reputation)}
        <span class="rating-num">${Number(a.reputation).toFixed(1)}</span>
        <span class="reviews-count">(${a.reviews} تقييم)</span>
      </div>
      <div class="artisan-tags">
        <span class="tag">💪 كفاءة ${a.competence}/5</span>
        <span class="tag grey">🕒 ${a.experience} عام خبرة</span>
      </div>
      <div class="artisan-actions">
        <a class="btn-call" href="${esc(telHref(a.phone))}" aria-label="اتصل ب ${esc(a.name)}">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.4 2.1L8.1 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.6 2Z"/></svg>
          اتصل دابا
        </a>
        <a class="btn-wa" href="${esc(waHref(a.phone))}" target="_blank" rel="noopener" aria-label="واتساب ${esc(a.name)}">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M17.5 14.4c-.3-.2-1.7-.9-2-1-.3-.1-.5-.1-.7.2s-.7 1-.9 1.2c-.2.2-.3.2-.6.1-.3-.2-1.3-.5-2.4-1.5-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.5-.5.3-.5c.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.2.2 2.1 3.2 5.1 4.5.7.3 1.3.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.7-.7 2-1.4.2-.7.2-1.3.2-1.4-.1-.2-.3-.2-.6-.4ZM12 2a10 10 0 0 0-8.6 15L2 22l5.2-1.4A10 10 0 1 0 12 2Z"/></svg>
          واتساب
        </a>
      </div>
    </article>`).join('');
}

function renderAll() {
  renderSpecialties();
  renderStats();
  renderArtisans();
}

// ---------------------------------------------------------------------------
// نافذة الحرفي
// ---------------------------------------------------------------------------
function openArtisan(id) {
  const a = state.artisans.find((x) => x.id === id);
  if (!a) return;
  $('#artisan-modal-body').innerHTML = `
    <button class="modal-close" type="button" data-close aria-label="سد">✕</button>
    <div class="profile">
      <div class="avatar ${palette(a.name)}" aria-hidden="true">${esc(initials(a.name))}</div>
      <div>
        <h3 id="artisan-modal-title">${esc(a.name)} ${a.verified ? verifiedSvg : ''}</h3>
        <div class="artisan-meta">
          <span>${emojiFor(a.specialty)} ${esc(a.specialty)}</span>
          ${a.city ? `<span>📍 ${esc(a.city)}${a.neighborhood ? ' — ' + esc(a.neighborhood) : ''}</span>` : ''}
        </div>
        <div class="stars-row" style="margin-top:6px">
          ${starsHtml(a.reputation)}
          <span class="rating-num">${Number(a.reputation).toFixed(1)}</span>
          <span class="reviews-count">(${a.reviews} تقييم)</span>
        </div>
      </div>
    </div>
    <div class="profile-stats">
      <div class="profile-stat"><strong>${a.experience}</strong><span>عام خبرة</span></div>
      <div class="profile-stat"><strong>${a.competence}/5</strong><span>الكفاءة</span></div>
      <div class="profile-stat"><strong>${Number(a.reputation).toFixed(1)}</strong><span>السمعة</span></div>
    </div>
    <p class="profile-bio">${esc(a.bio || 'هاد الحرفي مسجل فبريكول تخمارت. اتصل بيه باش تعرف أكثر على الخدمات اللي كيقدم.')}</p>
    <div class="profile-actions">
      <a class="btn-call" href="${esc(telHref(a.phone))}">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.4 2.1L8.1 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.6 2Z"/></svg>
        اتصل دابا
      </a>
      <a class="btn-wa" href="${esc(waHref(a.phone))}" target="_blank" rel="noopener">
        <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><path d="M17.5 14.4c-.3-.2-1.7-.9-2-1-.3-.1-.5-.1-.7.2s-.7 1-.9 1.2c-.2.2-.3.2-.6.1-.3-.2-1.3-.5-2.4-1.5-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.5-.5.3-.5c.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.2.2 2.1 3.2 5.1 4.5.7.3 1.3.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.7-.7 2-1.4.2-.7.2-1.3.2-1.4-.1-.2-.3-.2-.6-.4ZM12 2a10 10 0 0 0-8.6 15L2 22l5.2-1.4A10 10 0 1 0 12 2Z"/></svg>
        واتساب
      </a>
    </div>
    <button class="btn btn-primary btn-block" type="button" id="profile-request-btn" data-id="${esc(a.id)}" data-specialty="${esc(a.specialty)}" style="margin-top:10px">
      📩 صيفط طلب خدمة
    </button>
    <p class="profile-note">بريكول تخمارت ما كتاخذ حتى فلوس منك — الاتصال مباشر مع الحرفي.</p>`;
  openModal('artisan-modal');

  $('#profile-request-btn')?.addEventListener('click', (e) => {
    closeModal($('#artisan-modal'));
    openRequest(e.currentTarget.dataset.specialty || '');
  });
}

// ---------------------------------------------------------------------------
// نافذة الطلب
// ---------------------------------------------------------------------------
function openRequest(specialty = '') {
  const select = $('#request-specialty');
  select.innerHTML = `<option value="">اختار الخدمة (اختياري)</option>` +
    state.specialties.map((s) => `<option value="${esc(s.label)}" ${s.label === specialty ? 'selected' : ''}>${s.emoji} ${esc(s.label)}</option>`).join('');
  openModal('request-modal');
}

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
  };

  const errors = [];
  const nameEl = form.elements.client_name;
  const phoneEl = form.elements.client_phone;
  const msgEl = form.elements.message;
  [nameEl, phoneEl, msgEl].forEach((el) => el.classList.remove('invalid'));
  if (data.client_name.length < 2) { errors.push('كتب سميتك'); nameEl.classList.add('invalid'); }
  if (!PHONE_RE.test(data.client_phone)) { errors.push('رقم التيليفون ماشي صحيح'); phoneEl.classList.add('invalid'); }
  if (data.message.length < 5) { errors.push('وصف الخدمة اللي بغيتي'); msgEl.classList.add('invalid'); }
  if (errors.length) {
    toast(errors[0], 'error');
    return;
  }

  const btn = $('#request-submit');
  btn.disabled = true;
  const old = btn.textContent;
  btn.innerHTML = '<span class="spinner"></span> كنصيفطو...';
  try {
    await api('/api/requests', { method: 'POST', body: JSON.stringify(data) });
    form.reset();
    closeModal($('#request-modal'));
    toast('توصلنا بالطلب ديالك! غادي نتواصلوا معاك قريب.', 'success', 4200);
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = old;
  }
}

// ---------------------------------------------------------------------------
// الأحداث
// ---------------------------------------------------------------------------
let searchTimer = null;
function bindEvents() {
  $('#search').addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    const value = e.target.value;
    searchTimer = setTimeout(() => {
      state.q = value;
      renderArtisans();
    }, 140);
  });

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
    const target = e.target.closest('[data-specialty]');
    if (!target || target.closest('#request-modal')) return;
    if (!target.classList.contains('specialty-card') && !target.classList.contains('chip')) return;
    state.specialty = target.dataset.specialty;
    renderSpecialties();
    renderArtisans();
    if (target.classList.contains('specialty-card')) {
      document.getElementById('artisans').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  // فتح بطاقة حرفي
  const list = $('#artisan-list');
  list.addEventListener('click', (e) => {
    if (e.target.closest('a')) return;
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

  ['#header-request-btn', '#cta-request-btn', '#empty-request-btn', '#bottom-request-btn'].forEach((sel) => {
    const el = $(sel);
    if (el) el.addEventListener('click', () => openRequest(''));
  });

  $('#request-form').addEventListener('submit', submitRequest);

  // تحديث الشيبس النشطة عند التمرير لأسفل الصفحة
  $$('.bottom-nav a').forEach((link) => {
    link.addEventListener('click', () => {
      $$('.bottom-nav a').forEach((l) => l.classList.remove('active'));
      link.classList.add('active');
    });
  });
}

// ---------------------------------------------------------------------------
// الإقلاع
// ---------------------------------------------------------------------------
async function init() {
  $('#year').textContent = new Date().getFullYear();
  bindEvents();

  try {
    const [meta, data] = await Promise.all([api('/api/meta'), api('/api/artisans')]);
    state.meta = meta;
    state.specialties = meta.specialties || [];
    state.artisans = data.artisans || [];
    state.cities = data.cities || [];
    if (meta.about) $('#about-text').textContent = meta.about;
    renderAll();
  } catch (err) {
    toast('ما قدرناش نجيبو البيانات. واش السيرفر شغال؟', 'error', 5000);
    console.error(err);
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => { /* غير متاح على HTTP عبر الشبكة */ });
    });
  }
}

document.addEventListener('DOMContentLoaded', init);

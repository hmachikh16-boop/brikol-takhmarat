'use strict';

/* راسل الحرفي — منطق التطبيق المستقل للرسائل */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CLOUD = window.BRICOL_CLOUD || null;
const cloudUrl = (path) => CLOUD.url.replace(/\/+$/, '') + '/rest/v1/' + path;
const cloudHeaders = () => ({ apikey: CLOUD.key, Authorization: 'Bearer ' + CLOUD.key, 'Content-Type': 'application/json' });

function deviceId() {
  try {
    if (window.AndroidBridge && window.AndroidBridge.getDeviceId) {
      const native = window.AndroidBridge.getDeviceId();
      if (native) return 'android-' + native;
    }
  } catch { /* ignore */ }
  try {
    let id = localStorage.getItem('bricol_device_id');
    if (!id) {
      id = 'web-' + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(16).slice(2));
      localStorage.setItem('bricol_device_id', id);
    }
    return id;
  } catch {
    return 'web-unknown';
  }
}

function userName() {
  try { return localStorage.getItem('bricol_user_name') || ''; } catch { return ''; }
}

function userAvatar() {
  try {
    const v = JSON.parse(localStorage.getItem('bricol_user_avatar') || 'null');
    return v && v.src ? v.src : '';
  } catch { return ''; }
}

async function cloudRpc(fn, body) {
  if (!CLOUD || !CLOUD.url || !CLOUD.key) throw new Error('السحابة ما مضبوطاش');
  const res = await fetch(cloudUrl('rpc/' + fn), {
    method: 'POST',
    headers: cloudHeaders(),
    body: JSON.stringify(body || {}),
  });
  if (!res.ok) throw new Error('rpc ' + fn + ' ' + res.status);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

function toast(message, type = 'success', ms = 3000) {
  const wrap = $('#toast-wrap');
  if (!wrap) return;
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.innerHTML = `<span aria-hidden="true">${type === 'success' ? '✅' : '⚠️'}</span><span>${esc(message)}</span>`;
  wrap.appendChild(el);
  setTimeout(() => { el.classList.add('leaving'); setTimeout(() => el.remove(), 220); }, ms);
}

const palette = (name) => {
  let h = 0;
  for (let i = 0; i < String(name).length; i++) h = (h * 31 + String(name).charCodeAt(i)) >>> 0;
  return 'pal-' + (h % 8);
};
const initials = (name) => {
  const parts = String(name || '').trim().split(/\s+/);
  return (parts[0]?.[0] || '؟') + (parts[1]?.[0] || '');
};

function friendPhoto(row) {
  const avatar = row && row.avatar ? row.avatar : '';
  if (avatar) return `<span class="avatar avatar-photo friend-avatar" aria-hidden="true"><img src="${esc(avatar)}" alt="" loading="lazy"></span>`;
  return `<span class="avatar friend-avatar ${palette((row && row.name) || '؟')}" aria-hidden="true">${esc(initials((row && row.name) || '؟'))}</span>`;
}

function chatTime(iso) {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return String(dt.getHours()).padStart(2, '0') + ':' + String(dt.getMinutes()).padStart(2, '0');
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

let friends = [];
let chat = null;
let timer = null;

async function loadList() {
  const list = $('#ms-list');
  const me = $('#ms-me');
  if (me) me.innerHTML = userAvatar() ? `<img src="${esc(userAvatar())}" alt="">` : esc(initials(userName() || '؟'));
  if (!list) return;
  try {
    await cloudRpc('friend_register', { p_device: deviceId(), p_name: userName() || 'مستخدم', p_avatar: userAvatar() });
    friends = (await cloudRpc('my_friends', { p_device: deviceId() })) || [];
    renderList();
  } catch {
    list.innerHTML = '<p class="friends-note">ما قدرناش نحمّلو الرسائل. تحقق من الإنترنت.</p>';
  }
}

function renderList() {
  const list = $('#ms-list');
  if (!list) return;
  const q = ($('#ms-search')?.value || '').trim();
  const rows = q ? friends.filter((fr) => String(fr.name || '').includes(q)) : friends;
  list.innerHTML = rows.length
    ? rows.map((fr) => `
      <div class="friend-row">
        <button class="friend-main" type="button" data-chat="${esc(fr.friend_ref)}" data-name="${esc(fr.name || '')}" data-avatar="${esc(fr.avatar || '')}" data-specialty="${esc(fr.specialty || '')}" data-online="${fr.online ? '1' : ''}">
          <span class="avatar-wrap">${friendPhoto(fr)}${fr.online ? '<span class="online-dot"></span>' : ''}</span>
          <span class="friend-row-body">
            <strong>${esc(fr.name || 'صديق')}${fr.unread ? ` <span class="friend-unread">${fr.unread}</span>` : ''}</strong>
            <small>${esc(fr.last_message || fr.specialty || 'بدا الدردشة')}</small>
          </span>
          <span class="friend-row-time">${fr.last_at ? chatTime(fr.last_at) : ''}</span>
        </button>
      </div>`).join('')
    : '<p class="friends-note">ما كاين حتى محادثة بعد. زيد صديق من تطبيق حرفي.</p>';
}

const MSG_REACTIONS = { love: '❤️', like: '👍', haha: '😂', wow: '😮', sad: '😢' };

function reactionChips(text) {
  return String(text || '').split(',').filter(Boolean).map((part) => {
    const [r, c] = part.split(':');
    return `<i>${MSG_REACTIONS[r] || '❤️'}${Number(c) > 1 ? ' ' + c : ''}</i>`;
  }).join('');
}

// شريط التفاعلات على رسالة
function showReactions(bubble) {
  document.querySelectorAll('.msg-react-bar').forEach((b) => b.remove());
  const id = bubble.dataset.msg;
  if (!id) return;
  const bar = document.createElement('span');
  bar.className = 'msg-react-bar';
  bar.innerHTML = Object.entries(MSG_REACTIONS).map(([k, emoji]) => `<button type="button" data-react="${k}" data-react-id="${id}">${emoji}</button>`).join('');
  bubble.appendChild(bar);
  setTimeout(() => bar.remove(), 6000);
}

function bubble(m) {
  const meta = `<span class="chat-meta">${chatTime(m.created_at)}${m.mine ? `<span class="chat-ticks ${m.read_at ? 'read' : ''}" title="${m.read_at ? 'تمت المشاهدة' : 'تم الإرسال'}">${m.read_at ? '✓✓' : '✓'}</span>` : ''}</span>`;
  const rx = m.reactions ? `<span class="msg-reactions">${reactionChips(m.reactions)}</span>` : '';
  const mid = esc(m.id || '');
  if (m.type === 'image' || (m.image_url && !m.body)) {
    return `<div class="chat-bubble ${m.mine ? 'mine' : 'theirs'} chat-img" data-msg="${mid}">${m.image_url ? `<img src="${esc(m.image_url)}" alt="" loading="lazy">` : '<span class="chat-img-broken">ما وصلاتش الصورة</span>'}${meta}${rx}</div>`;
  }
  if (m.type === 'post' && m.post_id) {
    return `<div class="chat-bubble ${m.mine ? 'mine' : 'theirs'} chat-post" data-msg="${mid}">
      <span class="cp-head">📰 ${esc(m.post_author || 'حرفي')}</span>
      ${m.post_image ? `<img src="${esc(m.post_image)}" alt="" loading="lazy">` : ''}
      ${m.post_body ? `<p>${esc(String(m.post_body).slice(0, 120))}</p>` : ''}
      ${meta}${rx}</div>`;
  }
  return `<div class="chat-bubble ${m.mine ? 'mine' : 'theirs'}" data-msg="${mid}">${m.body ? `<p>${esc(m.body)}</p>` : '<p class="chat-empty-msg">📎 مرفق قديم ما بانش</p>'}${meta}${rx}</div>`;
}

async function loadChat(scroll) {
  if (!chat) return;
  // ما نعاودوش نرسم والحوار ديال التفاعلات مفتوح
  if (document.querySelector('.msg-react-bar')) return;
  const body = $('#ms-chat-body');
  const atBottom = body ? body.scrollHeight - body.scrollTop - body.clientHeight < 40 : true;
  try {
    const rows = await cloudRpc('friend_messages', { p_device: deviceId(), p_with: chat.ref, p_limit: 100 });
    const list = (Array.isArray(rows) ? rows : []).slice().reverse();
    if (!body) return;
    let lastDay = '';
    const html = list.length
      ? list.map((m) => {
          const day = dayLabel(m.created_at);
          let sep = '';
          if (day && day !== lastDay) {
            sep = `<div class="chat-day"><span>${esc(day)}</span></div>`;
            lastDay = day;
          }
          return sep + bubble(m);
        }).join('')
      : '<div class="chat-empty"><span>💬</span><p>ما كاين حتى رسالة. بدا الدردشة</p></div>';
    if (body.innerHTML === html) return;
    body.innerHTML = html;
    if (scroll || atBottom) body.scrollTop = body.scrollHeight;
  } catch { /* ignore */ }
}

async function openChat(btn) {
  chat = { ref: btn.dataset.chat, name: btn.dataset.name, avatar: btn.dataset.avatar, specialty: btn.dataset.specialty };
  if (!chat.ref) return;
  $('#ms-list-view')?.classList.add('hidden');
  $('#ms-chat-view')?.classList.remove('hidden');
  $('#ms-chat-name').textContent = chat.name || 'صديق';
  $('#ms-chat-sub').textContent = chat.specialty || (btn.dataset.online ? 'متصل دابا' : 'صديق');
  $('#ms-chat-avatar').innerHTML = friendPhoto(chat);
  $('#ms-chat-body').innerHTML = '<div class="chat-empty"><span>💬</span><p>راه يجيب...</p></div>';
  await loadChat(true);
  clearInterval(timer);
  timer = setInterval(() => { if (!document.hidden) loadChat(false); }, 1500);
}

function closeChat() {
  chat = null;
  clearInterval(timer);
  timer = null;
  $('#ms-chat-view')?.classList.add('hidden');
  $('#ms-list-view')?.classList.remove('hidden');
  loadList();
}

async function sendText(e) {
  e.preventDefault();
  const input = $('#ms-input');
  const body = ((input && input.value) || '').trim();
  if (!body || !chat) return;
  input.value = '';
  try {
    await cloudRpc('send_message', { p_device: deviceId(), p_to: chat.ref, p_body: body });
    loadChat(true);
  } catch { toast('ما تبعثتش الرسالة', 'error'); }
}

async function uploadChatImage(file) {
  if (!CLOUD) throw new Error('no cloud');
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 1000;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = reject;
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const base64 = dataUrl.replace(/^data:[^,]+,/, '');
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const objectPath = 'chat/' + Date.now() + '-' + Math.random().toString(16).slice(2, 8) + '.jpg';
  const base = CLOUD.url.replace(/\/+$/, '');
  const res = await fetch(base + '/storage/v1/object/works/' + objectPath, {
    method: 'POST',
    headers: { apikey: CLOUD.key, Authorization: 'Bearer ' + CLOUD.key, 'Content-Type': 'image/jpeg', 'x-upsert': 'true' },
    body: bytes,
  });
  if (!res.ok) throw new Error('upload failed');
  return base + '/storage/v1/object/public/works/' + objectPath;
}

// عرض الصورة كاملة
function openLightbox(url) {
  let lb = document.getElementById('ms-lightbox');
  if (!lb) {
    lb = document.createElement('div');
    lb.id = 'ms-lightbox';
    lb.className = 'ms-lightbox';
    lb.innerHTML = '<button class="ms-lb-close" type="button" aria-label="سد">✕</button><img alt="">';
    document.body.appendChild(lb);
    lb.addEventListener('click', (e) => {
      if (e.target === lb || e.target.classList.contains('ms-lb-close')) lb.classList.remove('open');
    });
  }
  lb.querySelector('img').src = url;
  lb.classList.add('open');
}

function bind() {
  // صورة مكسورة؟ نبدلوها ببديل واضح بدل ما تبقى خط
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (!img || img.tagName !== 'IMG' || !img.closest('.chat-img, .chat-post')) return;
    const span = document.createElement('span');
    span.className = 'chat-img-broken';
    span.textContent = 'ما قدرناش نبانو الصورة';
    img.replaceWith(span);
  }, true);

  // الصورة كاملة ولا تفاعل على الرسالة
  $('#ms-chat-body')?.addEventListener('click', async (e) => {
    if (suppressClick && !e.target.closest('.msg-react-bar')) {
      suppressClick = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const react = e.target.closest('[data-react-id]');
    if (react) {
      e.stopPropagation();
      document.querySelectorAll('.msg-react-bar').forEach((b) => b.remove());
      try {
        await cloudRpc('react_message', { p_device: deviceId(), p_id: react.dataset.reactId, p_reaction: react.dataset.react });
      } catch { toast('ما قدرناش نتفاعلو', 'error'); }
      loadChat(true);
      return;
    }
    const img = e.target.closest('.chat-img img');
    if (img) openLightbox(img.src);
  });

  // ضغطة طويلة على الرسالة = تفاعلات
  let pressTimer = null;
  let pressStart = null;
  let suppressClick = false;
  const cancelPress = () => { clearTimeout(pressTimer); pressTimer = null; pressStart = null; };
  $('#ms-chat-body')?.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.chat-bubble');
    if (!b || e.target.closest('button')) return;
    cancelPress();
    pressStart = { x: e.clientX, y: e.clientY };
    pressTimer = setTimeout(() => { pressTimer = null; suppressClick = true; showReactions(b); }, 450);
  });
  $('#ms-chat-body')?.addEventListener('pointermove', (e) => {
    if (!pressStart) return;
    if (Math.abs(e.clientX - pressStart.x) > 10 || Math.abs(e.clientY - pressStart.y) > 10) cancelPress();
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => $('#ms-chat-body')?.addEventListener(ev, cancelPress));

  $('#ms-list')?.addEventListener('click', (e) => {
    const row = e.target.closest('[data-chat]');
    if (row) openChat(row);
  });  $('#ms-back')?.addEventListener('click', closeChat);
  $('#ms-chat-form')?.addEventListener('submit', sendText);
  $('#ms-search')?.addEventListener('input', renderList);
  $('#ms-me')?.addEventListener('click', () => toast('بدّل معلوماتك من تطبيق حرفي', 'info', 2500));
  $('#ms-photo')?.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file || !chat) return;
    try {
      toast('راه يرفع الصورة...', 'info', 1500);
      const url = await uploadChatImage(file);
      await cloudRpc('send_message', { p_device: deviceId(), p_to: chat.ref, p_body: '', p_type: 'image', p_image: url });
      loadChat(true);
    } catch { toast('ما قدرناش نرسلو الصورة', 'error'); }
  });
}

// تحديث راسل الحرفي (بحال تطبيق حرفي)
async function checkUpdate() {
  const bridge = window.AndroidBridge;
  if (!bridge || !bridge.getAppVersion) return;
  const cmp = (a, b) => {
    const pa = String(a || '0').split('.').map(Number);
    const pb = String(b || '0').split('.').map(Number);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const x = pa[i] || 0;
      const y = pb[i] || 0;
      if (x !== y) return x - y;
    }
    return 0;
  };
  try {
    const res = await fetch('https://raw.githubusercontent.com/hmachikh16-boop/brikol-takhmarat/main/public/downloads/messenger-version.json?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) return;
    const info = await res.json();
    if (cmp(info.apkVersion, bridge.getAppVersion()) <= 0) return;
    const bar = document.createElement('div');
    bar.className = 'ms-update';
    bar.innerHTML = `<span>تحديث جديد v${esc(info.apkVersion)}</span><button type="button">حمّل</button>`;
    bar.querySelector('button').addEventListener('click', () => {
      const url = 'https://raw.githubusercontent.com/hmachikh16-boop/brikol-takhmarat/main/public/downloads/messenger.apk';
      if (bridge.installUpdate) bridge.installUpdate(url);
      else window.open(url, '_blank');
    });
    document.querySelector('.ms-header')?.after(bar);
  } catch { /* بلا إنترنت */ }
}

document.addEventListener('DOMContentLoaded', () => {
  bind();
  loadList();
  checkUpdate();
  // نسجلو الهوية باش الإشعارات فالخلفية تخدم
  try {
    if (window.AndroidBridge && window.AndroidBridge.setDeviceId) window.AndroidBridge.setDeviceId(deviceId());
    if (window.AndroidBridge && window.AndroidBridge.setCloudConfig && CLOUD) window.AndroidBridge.setCloudConfig(CLOUD.url, CLOUD.key);
  } catch { /* ignore */ }
  // دعوة من تطبيق حرفي: rassil://chat?ref=...&name=...
  const params = new URLSearchParams(location.search);
  const ref = params.get('ref');
  if (ref) {
    const name = params.get('name') || 'صديق';
    setTimeout(() => openChat({ dataset: { chat: ref, name, avatar: '', specialty: '', online: '' } }), 300);
  }
  setInterval(() => { if (!document.hidden && !chat) loadList(); }, 20000);
});

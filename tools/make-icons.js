'use strict';

/*
 * مولّد أيقونات التطبيق (PNG) بدون أي مكتبة خارجية.
 * يستعمل zlib المدمجة ف Node باش يكتب ملفات PNG صحيحة.
 * التشغيل: node tools/make-icons.js
 */

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

// ---------------------------------------------------------------------------
// كتابة PNG
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// الرسم
// ---------------------------------------------------------------------------
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smoothstep = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

function segmentDistance(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const apx = px - ax;
  const apy = py - ay;
  const t = clamp((apx * abx + apy * aby) / (abx * abx + aby * aby), 0, 1);
  const dx = px - (ax + t * abx);
  const dy = py - (ay + t * aby);
  return Math.hypot(dx, dy);
}

// شكل المطرقة بوحدات 64 (نفس icon.svg)
const GLYPH = [
  { ax: 18, ay: 46, bx: 36, by: 28, r: 3.5 },  // المقبض
  { ax: 33, ay: 21, bx: 45, by: 33, r: 6.5 },  // الراس
];

// ألوان التدرج (نفس icon.svg): #10b981 -> #f59e0b
const C0 = [16, 185, 129];
const C1 = [245, 158, 11];

function render(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const scale = size / 64;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // إحداثيات بوحدات 64 (مع النص فوسط البكسل)
      const u = (x + 0.5) / scale;
      const v = (y + 0.5) / scale;

      // خلفية متدرجة قطرية
      const t = clamp((u + v) / 128, 0, 1);
      let r = Math.round(C0[0] + (C1[0] - C0[0]) * t);
      let g = Math.round(C0[1] + (C1[1] - C0[1]) * t);
      let b = Math.round(C0[2] + (C1[2] - C0[2]) * t);

      // لمعة خفيفة فوق
      const glow = Math.max(0, 1 - Math.hypot(u - 22, v - 16) / 42) ** 2 * 0.18;
      r = Math.round(r + (255 - r) * glow);
      g = Math.round(g + (255 - g) * glow);
      b = Math.round(b + (255 - b) * glow);

      // رمي المطرقة بالبيضاء مع تنعيم الحواف
      let alpha = 0;
      for (const s of GLYPH) {
        const d = segmentDistance(u, v, s.ax, s.ay, s.bx, s.by) - s.r;
        alpha = Math.max(alpha, smoothstep(0.6, -0.6, d));
      }
      if (alpha > 0) {
        r = Math.round(r + (255 - r) * alpha);
        g = Math.round(g + (255 - g) * alpha);
        b = Math.round(b + (255 - b) * alpha);
      }

      const i = (y * size + x) * 4;
      rgba[i] = r;
      rgba[i + 1] = g;
      rgba[i + 2] = b;
      rgba[i + 3] = 255;
    }
  }
  return rgba;
}

// ---------------------------------------------------------------------------
const outDir = path.join(__dirname, '..', 'public', 'assets', 'icons');
fs.mkdirSync(outDir, { recursive: true });

const targets = [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['apple-touch-icon.png', 180],
];

for (const [name, size] of targets) {
  const png = encodePng(size, size, render(size));
  fs.writeFileSync(path.join(outDir, name), png);
  console.log(`✓ ${name} (${size}x${size}, ${png.length} bytes)`);
}

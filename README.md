# بريكول تخمارت · Brikol Takhmarat

تطبيق عربي جديد قيد الإنشاء، بتصميم خفيف وعصري.
A new Arabic app by **Hma Chikh** — currently under construction.

## الوصف · About

واجهة أولية (Web App Shell) للتطبيق: صفحة هبوط عربية RTL بتصميم زجاجي (Frosted Glass)، تعمل بدون أي مكتبات خارجية، وتدعم الوضع الفاتح والداكن تلقائياً حسب إعدادات الجهاز.

This repository hosts the initial web shell: a self-contained Arabic RTL landing page with a frosted-glass design language, a live Arabic clock, and automatic light/dark support via `prefers-color-scheme`.

## بنية الملفات · File structure

```
.
├── index.html            # صفحة الهبوط (HTML + CSS مضمّنة)
├── app.js                # ساعة عربية مباشرة + تحية حسب الوقت والوضع
├── manifest.webmanifest  # بيانات التطبيق (PWA manifest)
├── icon.svg              # أيقونة التطبيق
└── README.md
```

## التشغيل · How to open

- افتح `index.html` مباشرةً في المتصفح (نقرة مزدوجة) — لا يحتاج الأمر أي تثبيت.
- أو عبر GitHub Pages: من إعدادات المستودع فعّل Pages على الفرع `main` والمجلد الجذر (`/`)، ثم افتح:
  <https://hmachikh16-boop.github.io/brikol-takhmarat/>

> ملاحظة: عند الفتح مباشرة من القرص قد لا يعمل ملف `manifest.webmanifest` بسبب قيود المتصفح على `file://`، أما الصفحة نفسها فتعمل كاملة.

## المطوّر · Developer

Hma Chikh

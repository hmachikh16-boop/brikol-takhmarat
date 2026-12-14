# بريكول تخمارت 🛠️

**الحرفي اللي قريب منك** — منصة كتجمع الحرفيين والمهنيين المغاربة فبلاصة وحدة:
البناء، الكهرباء، السباكة، الصباغة، النجارة، البلاط والزليج، الجبص، الحدادة،
الألمنيوم، التكييف، التنظيف، البستنة... وكلشي اللي كتحتاجو الدار والحي.

فيه **ثلاثة وجوه**:

| تطبيق الهاتف 📱 | لوحة التحكم 🎛️ | السيرفر ⚙️ |
|---|---|---|
| APK أندرويد بواجهة رمادية زجاجية | لوحة زجاجية داكنة للحاسوب | Node.js + SQLite |
| قلب على حرفي حسب التخصص/المدينة/الاسم | زيد / بدّل / حذف الحرفيين وأرقامهم | بلا أي مكتبة خارجية |
| السمعة، الكفاءة، الخبرة والتوثيق | الكفاءة (1-5)، السمعة (0-5)، التقييمات | قاعدة بيانات محلية |
| اتصال وواتساب بضغطة | تسيير طلبات الناس والإحصائيات | تحديثات سهلة |
| تحديث تلقائي من السيرفر | كلمة سر محمية + نسخ احتياطي | API واضح |

## لقطات

![واجهة الناس](docs/screenshot-home.jpeg)

![لوحة التحكم](docs/screenshot-admin.jpeg)

## التشغيل السريع

المشروع **بدون أي تبعيات** (ما خاصكش `npm install`). كل ما تحتاجو Node.js 22.5+
(فيه `node:sqlite` المدمجة).

```bash
node server.js
```

ولا على Windows: دوبل كليك على `start.bat` (كيتحل المتصفح أوتوماتيك).

- التطبيق: <http://localhost:3456>
- لوحة التحكم: <http://localhost:3456/admin>
- كلمة السر الافتراضية: **`admin123`** (بدّلها من الإعدادات من أول دخول)

### من التيليفون

حاسوبك والتيليفون خاصهم يكونو فنفس شبكة الواي فاي، ودخل من التيليفون على رابط
الشبكة (مثلا `http://192.168.1.10:3456`). الروابط كتلقاها فـ **الإعدادات ← روابط التطبيق**.

## تطبيق الهاتف (APK) 📱

الملف جاهز فـ `public/downloads/bricol-takhmart.apk` وكيتحمّل حتى من السيرفر على
`/downloads/bricol-takhmart.apk`.

1. حمّل الـ APK على التيليفون (من المتصفح: افتح رابط السيرفر + `/downloads/bricol-takhmart.apk`).
2. سمح بالتثبيت من مصادر غير معروفة إلا طلب أندرويد.
3. حل التطبيق، دخل عنوان السيرفر (مثلا `192.168.1.10:3456`)، واضغط **دخل للتطبيق**.

الواجهة محلية فالتطبيق (شاشة الاتصال)، والتطبيق كيتحمّل من السيرفر — يعني أي تحديث
فالواجهة كيوصل للتيليفون أوتوماتيكياً. إلا كانت نسخة APK جديدة فالسيرفر، شاشة
الاتصال كتعرض **تحديث متوفر** وتقدر تحمّلو مباشرة.

> ⚠️ **مهم**: مفتاح التوقيع `android/release.keystore` ما كاينش فـ git. حافظ عليه!
> بلا بيه ما تقدرش تصبّ التحديثات فوق النسخة المثبتة (خاصك تحيد وتعيد التثبيت).

### إعادة بناء الـ APK

```powershell
powershell -ExecutionPolicy Bypass -File android/build-apk.ps1
```

الملفات اللي خاصك تعدّل فيها قبل النشر:
- `android/AndroidManifest.xml` → رفع `versionCode` و`versionName`.
- `public/downloads/version.json` → كيتحدّث أوتوماتيكياً بالنسخة الجديدة.

الأدوات: Android SDK (build-tools + platform) و JDK. المسارات فوق `build-apk.ps1`.

## تطبيق الحاسوب (EXE) 🖥️

لوحة التحكم كتشتغل حتى كنافذة مستقلة بحال أي برنامج (Electron)، وكيشعل السيرفر
الداخلي بوحدو.

```powershell
node desktop/build-desktop.js
```

النتيجة: `desktop/dist/BricolTakhmart-win32-x64/Bricol Takhmart.exe` (محمول، بلا تنصيب).

- المتطلبات: Electron (`npm install electron` فـ `desktop/`) واختياري `resedit`
  للأيقونة ومعلومات النسخة. إلا كان Electron مثبت فمشروع آخر، السكريبت كيلقاه.
- البيانات ديال تطبيق الحاسوب كتخزن فـ `%APPDATA%\Bricol Takhmart\data`.
- التحديثات: التطبيق كيتحقق من إصدارات GitHub اللي كتنشر، وكيعرض التحديث إلا كان.
- ملف EXE كبير (~200MB) ما كاينش فـ git — كل واحد كيبنيو محلياً.

## الإعدادات (متغيرات البيئة)

| المتغير | الافتراضي | الوصف |
|---|---|---|
| `PORT` | `3456` | المنفذ |
| `HOST` | `0.0.0.0` | العنوان (خليها باش تدخل من الشبكة) |
| `ADMIN_PASSWORD` | `admin123` | كلمة السر ديال أول تشغيل فقط |
| `BRICOL_DATA_DIR` | `./data` | مجلد البيانات |
| `BRICOL_DB` | `./data/bricol.db` | مسار قاعدة البيانات |
| `BRICOL_SEED` | `1` | خليها `0` باش تبدا بلا البيانات التجريبية |

## الاختبارات

```bash
node tests/smoke.js
```

كيشعل السيرفر على قاعدة بيانات مؤقتة وكيجرّب 25 حالة: الدخول، الصلاحيات،
الإضافة والتعديل والحذف، الطلبات، التصدير...

## بنية المشروع

```
bricol-takhmart/
├── server.js                 # سيرفر Node + API + SQLite (بلا تبعيات)
├── public/
│   ├── index.html            # التطبيق ديال الناس
│   ├── admin.html            # لوحة التحكم الزجاجية
│   ├── manifest.webmanifest
│   ├── sw.js                 # Service Worker (PWA)
│   ├── downloads/            # APK + version.json
│   └── assets/               # css / js / icons
├── android/                  # مشروع APK (WebView)
│   ├── AndroidManifest.xml
│   ├── java/                 # MainActivity + الجسر
│   ├── assets/launcher.html  # شاشة الاتصال الرمادية الزجاجية
│   └── build-apk.ps1
├── desktop/                  # تطبيق Electron
│   ├── main.js
│   └── build-desktop.js
├── tools/make-icons.js       # مولّد الأيقونات PNG (zlib مدمجة)
├── tests/smoke.js
├── start.bat / stop.bat
└── data/                     # قاعدة البيانات (ما كتترفعش لـ git)
```

## API مختصر

عام:

- `GET /api/meta` — معلومات التطبيق، التخصصات والروابط
- `GET /api/version` — النسخة الحالية ونسخة الـ APK
- `GET /api/artisans?q=&specialty=&city=&sort=` — لائحة الحرفيين الظاهرين
- `GET /api/artisans/:id` — تفاصيل حرفي
- `POST /api/requests` — إرسال طلب خدمة

محمي (كوكي جلسة):

- `POST /api/login` / `POST /api/logout` / `GET /api/me`
- `GET /api/admin/stats`
- `GET|POST /api/admin/artisans`
- `PUT|PATCH|DELETE /api/admin/artisans/:id`
- `GET /api/admin/requests` · `PATCH|DELETE /api/admin/requests/:id`
- `POST /api/admin/password`
- `GET /api/admin/export`

## ملاحظات

- كل البيانات محلية فـ SQLite. ما كاين حتى اتصال بخدمات خارجية (غير التحقق من التحديثات).
- `data/` مستثنى من git.
- الـ PWA كيتثبّت على `localhost` ولا HTTPS؛ عبر شبكة محلية HTTP استعمل الـ APK.

---

صنع بـ ❤️ — بريكول تخمارت

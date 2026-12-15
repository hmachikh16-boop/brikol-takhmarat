# كيفاش ترفع تحديث وتوصلو لتطبيق الهاتف

## 1) رفع رقم النسخة
في `android/AndroidManifest.xml`:
- `android:versionCode` → زيد 1 (لازم يزيد في كل نسخة)
- `android:versionName` → مثلا `1.6.9`

## 2) بناء الـ APK
```powershell
powershell -ExecutionPolicy Bypass -File android/build-apk.ps1
```
- كيولد `public/downloads/bricol-takhmart.apk`
- وكيحدّث `public/downloads/version.json` (النسخة + ملاحظات التحديث)
- يحتاج Android SDK + JDK (المسارات فوق في السكريبت)

## 3) النشر في 3 بلايص
| البلاصة | المستودع | شنو كيترفع |
|---|---|---|
| مستودع التطبيق | `hmachikh16-boop/brikol-takhmarat` | كل ملفات المشروع + الـ APK + version.json |
| مستودع المتجر | `hmachikh16-boop/hmachikh16-boop.github.io` | `bricol-takhmart.apk` + الأصول + `apps-catalog.json` + `index.html` |
| إصدار GitHub | `v1.0.0` في مستودع التطبيق | APK و EXE كـ assets |

**كيفاش نرفع بلا git/gh:** عبر GitHub REST API بالتوكن المخزن في Windows Credential Manager (target: `gh:github.com:hmachikh16-boop`). الطريقة: Git Data API (blobs → tree مع base_tree → commit → PATCH ref). سكريبتات الجلسة السابقة في `%TEMP%\opencode\publish-bricol.js` (تطبيق) و `publish-store-assets.js` (متجر) و `replace-asset.js` (إصدار) تقدر تعاودهم مثال.

## 4) تحديث الكاتالوغ ديال المتجر
```powershell
cd apps-site
node tools/publish-catalog.js --check
node tools/publish-catalog.js --publish    # خاص GH_TOKEN
node tools/inject-catalog.js
# إذا تبدل index.html: ارفعو للمستودع
```

## 5) تحديث التطبيق المثبت في الديسكتوب
```powershell
Copy-Item "public\*" "$env:USERPROFILE\Desktop\Bricol Takhmart\resources\app\public" -Recurse -Force
Copy-Item "server.js" "$env:USERPROFILE\Desktop\Bricol Takhmart\resources\app\server.js" -Force
```
من بعد **سدّ وحلّ** التطبيق باش ياخد الكود الجديد.

## 6) كيفاش يوصل التحديث للتيليفون
- التطبيق في التليفون كيتحقق من:
  `https://raw.githubusercontent.com/hmachikh16-boop/brikol-takhmarat/main/public/downloads/version.json`
- إلا النسخة الجديدة أكبر من المثبتة: كيبان **«تحديث جديد متوفر»** → «حمّل التحديث»
  - التحميل كيتم **داخل التطبيق** (بلا متصفح)
  - ومن بعد كيتحل مثبّت أندرويد → «تحديث»
- أول مرة فقط: أندرويد كيطلب السماح للتطبيق بتثبيت التطبيقات (مصادر غير معروفة).
- **مهم:** لازم نفس مفتاح التوقيع `android/release.keystore` وإلا التحديث ما يتثبتش فوق القديم (خاصك تحيد وتعيد التثبيت).
- إلا ما بانش التحديث فوراً: GitHub كيخلي كاش دقايق، ومن بعد كيبان.

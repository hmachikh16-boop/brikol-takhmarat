# ملاحظات الجلسة — بريكول تخمارت

> ملف تسليم للجلسة الجديدة. حدّثو في كل مرة قبل ما تسدّ الجلسة.

## المشروع
- المسار: `C:\Users\Hma Chikh\Documents\Default Project\bricol-takhmart`
- منصة الحرفيين والخدمات (ولاية تخمارت، الجزائر).
- **التطبيق (الهاتف)**: WebView APK + واجهة ويب محلية، واجهة زجاجية رمادية.
- **اللوحة (الحاسوب)**: تطبيق Electron مثبت على الديسكتوب، وكتشغل السيرفر المحلي (Node + SQLite) .
- **السحابة**: Supabase (قاعدة مشتركة بين التطبيق واللوحة).

## التقنيات
- Node.js بلا أي تبعية + `node:sqlite`.
- Android APK يتنتج بـ Android SDK + JDK (بلا Gradle) عبر `android/build-apk.ps1`.
- Electron من مشروع Souq POS عبر `desktop/build-desktop.js`.

## الإصدارات
- آخر نسخة منشورة: **1.6.8** (check `public/downloads/version.json`).
- المستودع: https://github.com/hmachikh16-boop/brikol-takhmarat
- المتجر: https://hmachikh16-boop.github.io/

## اللي خدام
- الحرفيين (كتالوغ، بحث، فلترة، تخصصات بأيقونات، مميزين بكروت دوّارة).
- بروفيل الحرفي: تقييمات، امتيازات، أعمال، بطاقة عضوية، مستوى، إحصائيات، كارت تحفيزية.
- التسجيل كحرفي: التطبيق كيرسل → اللوحة كتقبل/ترفض/تعدل → كيتزاد الحرفي.
- شكاوي، طلبات خدمة، تقييمات (5 نجوم + تعليق، حذف في 5 دقايق).
- صور الأعمال (Supabase Storage).
- الدارجة الجزائرية في الواجهات.

## إعدادات مهمة
- كلمة سر لوحة التحكم: `199500` (قابلة للتبديل من الإعدادات).
- مشروع Supabase: ref `upqrsedqlfibuxvcsqbk` → `https://upqrsedqlfibuxvcsqbk.supabase.co`.
- المفتاح العام (publishable) مضبوط في `android/cloud-config.json` وبيانات اللوحة.
- المفتاح السري مخزن في قاعدة بيانات اللوحة المحلية فقط (`%APPDATA%\Bricol Takhmart\data\bricol.db`).
- SQL الكامل: `supabase/schema.sql` (يتشغل في Supabase → SQL Editor).
- التوكن ديال GitHub: في Windows Credential Manager (gh:github.com/hmachikh16-boop).

## البناء والنشر
1. APK: `powershell -ExecutionPolicy Bypass -File android/build-apk.ps1` (يرفع رقم النسخة في `android/AndroidManifest.xml` قبلو).
2. المتجر: انشر الملفات عبر سكريبتات الجلسة (`tools/publish-*` في المستودع)، أو `node tools/publish-catalog.js --publish` في `apps-site`.
3. الإصدار: ارفع APK/EXE لإصدار GitHub v1.0.0.
4. حدّث `public/downloads/version.json` بالنسخة الجديدة (كيتحسب أوتوماتيكياً من المانيفست).

## آخر الأشياء اللي تصححت
- البحث الذكي (تطبيع الحروف العربية).
- استرجاع الاسم/الحساب بمعرّف الهاتف بعد مسح الداتا.
- إخفاء البروفيل في باقي التبويبات.
- دمج الـ meta (باش ما تختفيش الامتيازات).
- مطابقة الحرفي بالاسم إلا ما لقاهش بالمعرّف.
- تنظيف الذاكرة المحلية أوتوماتيكياً عند كل تحديث.

## أفكار مازال
- استضافة السيرفر على الإنترنت باش كلشي يكون مباشر.
- تحسين المزيد من الواجهات.

## مثال لبداية الجلسة الجديدة
> اقرا `docs/SESSION-NOTES.md` في مشروع بريكول تخمارت وكمل منين وقفنا.

## النشر والتحديثات
- دليل رفع التحديث حتى يوصل لتطبيق الهاتف: `docs/UPDATING.md`

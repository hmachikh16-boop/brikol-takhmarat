'use strict';

/*
 * بناء تطبيق الحاسوب (Windows x64) بدون electron-builder:
 * كياخذ Electron الموجود وكيحط فيه المشروع ديالنا.
 *
 * التشغيل: node desktop/build-desktop.js
 * المتطلبات:
 *   - Electron (فـ desktop/node_modules أو ELECTRON_DIST)
 *   - resedit اختياري (للأيقونة ومعلومات النسخة فـ EXE)
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(__dirname, 'dist');
const OUT = path.join(DIST, 'BricolTakhmart-win32-x64');
const PRODUCT = 'Bricol Takhmart';
const EXE_NAME = PRODUCT + '.exe';

const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

function findElectronDist() {
  const candidates = [
    process.env.ELECTRON_DIST,
    path.join(__dirname, 'node_modules', 'electron', 'dist'),
    path.join(ROOT, '..', 'souq-pos', 'node_modules', 'electron', 'dist'),
    path.join(ROOT, '..', 'word-puzzle', 'desktop', 'node_modules', 'electron', 'dist'),
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, 'electron.exe'))) return c;
  }
  throw new Error('Electron ما موجودش. دير npm install electron فـ desktop/ ولا حدد ELECTRON_DIST.');
}

function findResedit() {
  const candidates = [
    path.join(__dirname, 'node_modules', 'resedit'),
    path.join(ROOT, '..', 'word-puzzle', 'desktop', 'node_modules', 'resedit'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, 'package.json'))) return c;
  }
  return null;
}

function copyFile(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

function patchExeResources(exePath) {
  const reseditPath = findResedit();
  if (!reseditPath) {
    console.log('  ! resedit ما موجودش — غادي تبقى أيقونة Electron الافتراضية.');
    return;
  }
  const ResEdit = require(reseditPath);

  const exeData = fs.readFileSync(exePath);
  const exe = ResEdit.NtExecutable.from(exeData, { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(exe);

  // معلومات النسخة
  const versions = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
  if (versions.length) {
    const [maj, min, pat] = rootPkg.version.split('.').map((n) => parseInt(n, 10) || 0);
    const vi = versions[0];
    vi.setFileVersion(maj, min, pat, 0);
    vi.setProductVersion(maj, min, pat, 0);
    vi.setStringValues({ lang: 1033, codepage: 1200 }, {
      ProductName: PRODUCT,
      FileDescription: PRODUCT + ' — Dashboard',
      CompanyName: PRODUCT,
      LegalCopyright: `© ${new Date().getFullYear()} ${PRODUCT}`,
      OriginalFilename: EXE_NAME,
    });
    vi.outputToResourceEntries(res.entries);
  }

  // الأيقونة (PNG مدعومة مباشرة فـ Windows Vista+)
  const iconPath = path.join(ROOT, 'public', 'assets', 'icons', 'icon-192.png');
  if (fs.existsSync(iconPath)) {
    const png = fs.readFileSync(iconPath);
    const rawIcon = ResEdit.Data.RawIconItem.from(png, 192, 192, 32);
    const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
    if (groups.length) {
      ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
        res.entries, groups[0].id, groups[0].lang, [rawIcon]
      );
    }
  }

  res.outputResource(exe);
  fs.writeFileSync(exePath, Buffer.from(exe.generate()));
  console.log('  ✓ تحدثت الأيقونة ومعلومات النسخة فـ EXE');
}

function main() {
  const electronDist = findElectronDist();
  console.log('Electron:', electronDist);

  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });
  fs.cpSync(electronDist, OUT, { recursive: true });

  const exePath = path.join(OUT, EXE_NAME);
  fs.renameSync(path.join(OUT, 'electron.exe'), exePath);
  fs.rmSync(path.join(OUT, 'resources', 'default_app.asar'), { force: true });

  const appDir = path.join(OUT, 'resources', 'app');
  fs.mkdirSync(appDir, { recursive: true });

  copyFile(path.join(ROOT, 'server.js'), path.join(appDir, 'server.js'));
  copyFile(path.join(ROOT, 'shared', 'catalog.js'), path.join(appDir, 'shared', 'catalog.js'));
  fs.cpSync(path.join(ROOT, 'public'), path.join(appDir, 'public'), { recursive: true });
  copyFile(path.join(__dirname, 'main.js'), path.join(appDir, 'desktop', 'main.js'));
  copyFile(path.join(ROOT, 'tools', 'publish-data.ps1'), path.join(appDir, 'tools', 'publish-data.ps1'));

  fs.writeFileSync(path.join(appDir, 'package.json'), JSON.stringify({
    name: 'bricol-takhmart',
    productName: PRODUCT,
    version: rootPkg.version,
    description: 'بريكول تخمارت — لوحة التحكم',
    main: 'desktop/main.js',
  }, null, 2));

  patchExeResources(exePath);

  console.log('\n✓ EXE جاهز:');
  console.log('  ' + exePath);
}

main();

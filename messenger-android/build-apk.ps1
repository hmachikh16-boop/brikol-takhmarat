# ===========================================================================
# Build the Bricol Takhmart Android APK without Gradle.
# Requires: Android SDK (build-tools + platform) and a JDK.
# Run:  powershell -ExecutionPolicy Bypass -File build-apk.ps1
# ===========================================================================
$ErrorActionPreference = 'Stop'

$JDK  = 'C:\Program Files\Android\Android Studio\jbr'
$SDK  = "$env:LOCALAPPDATA\Android\Sdk"
$BT   = "$SDK\build-tools\36.0.0"
$AJAR = "$SDK\platforms\android-36\android.jar"
$PRJ  = $PSScriptRoot

$KS_PASS = 'bricol2026'
$OUT_APK = Join-Path $PRJ '..\public\downloads\messenger.apk'

$env:JAVA_HOME = $JDK
$env:PATH = "$JDK\bin;$BT;$env:PATH"

foreach ($p in @($JDK, $BT, $AJAR)) {
  if (-not (Test-Path $p)) { throw "Missing required path: $p" }
}

$BUILD = Join-Path $PRJ 'build'
if (Test-Path $BUILD) { Remove-Item $BUILD -Recurse -Force }
New-Item -ItemType Directory -Force (Join-Path $BUILD 'gen'), (Join-Path $BUILD 'classes') | Out-Null
New-Item -ItemType Directory -Force (Join-Path $PRJ 'res\drawable') | Out-Null

# App icon comes from the web assets (single source of truth)
Copy-Item (Join-Path $PRJ '..\public\assets\icons\messenger-192.png') (Join-Path $PRJ 'res\drawable\icon.png') -Force

Write-Host '== 1/9 prepare bundled web app =='
& node (Join-Path $PRJ 'prepare-assets.js')
if ($LASTEXITCODE -ne 0) { throw 'prepare-assets failed' }

Write-Host '== 2/9 compile resources =='
& "$BT\aapt2.exe" compile --dir (Join-Path $PRJ 'res') -o (Join-Path $BUILD 'res.zip')
if ($LASTEXITCODE -ne 0) { throw 'aapt2 compile failed' }

Write-Host '== 3/9 link resources =='
& "$BT\aapt2.exe" link -o (Join-Path $BUILD 'base.apk') -I $AJAR `
  --manifest (Join-Path $PRJ 'AndroidManifest.xml') `
  -R (Join-Path $BUILD 'res.zip') `
  --auto-add-overlay
if ($LASTEXITCODE -ne 0) { throw 'aapt2 link failed' }

Write-Host '== 3b/9 add assets (jar: forward slashes) =='
# aapt2 -A على Windows كيكتب المسارات بخط مائل خلفي، وأندرويد ما كيلقاهاش.
# jar كيستعمل '/' دايماً.
& "$JDK\bin\jar.exe" uf (Join-Path $BUILD 'base.apk') -C $PRJ assets
if ($LASTEXITCODE -ne 0) { throw 'jar assets failed' }

Write-Host '== 3/8 compile java =='
$sources = (Get-ChildItem (Join-Path $PRJ 'java') -Filter *.java -Recurse).FullName
& "$JDK\bin\javac.exe" -source 8 -target 8 -Xlint:-options -classpath "$AJAR" -d (Join-Path $BUILD 'classes') $sources
if ($LASTEXITCODE -ne 0) { throw 'javac failed' }

Write-Host '== 4/8 dex =='
$classes = (Get-ChildItem (Join-Path $BUILD 'classes') -Recurse -Filter *.class).FullName
& "$BT\d8.bat" --lib $AJAR --release --output $BUILD $classes
if ($LASTEXITCODE -ne 0) { throw 'd8 failed' }

Write-Host '== 5/8 merge dex =='
& "$JDK\bin\jar.exe" uf (Join-Path $BUILD 'base.apk') -C $BUILD classes.dex
if ($LASTEXITCODE -ne 0) { throw 'jar merge failed' }

Write-Host '== 6/8 align =='
& "$BT\zipalign.exe" -p -f 4 (Join-Path $BUILD 'base.apk') (Join-Path $BUILD 'aligned.apk')
if ($LASTEXITCODE -ne 0) { throw 'zipalign failed' }

Write-Host '== 7/8 keystore =='
$KS = Join-Path $PRJ 'release.keystore'
if (-not (Test-Path $KS)) {
  Write-Host '   creating a new keystore (keep it safe: updates need the same key!)'
  & "$JDK\bin\keytool.exe" -genkeypair -keystore $KS -alias bricol -keyalg RSA -keysize 2048 `
    -validity 10000 -storepass $KS_PASS -keypass $KS_PASS `
    -dname "CN=Bricol Takhmart, O=Bricol, C=MA"
}
else {
  Write-Host '   using existing keystore'
}

Write-Host '== 8/8 sign =='
New-Item -ItemType Directory -Force (Split-Path $OUT_APK) | Out-Null
& "$BT\apksigner.bat" sign --v4-signing-enabled false --ks $KS --ks-pass "pass:$KS_PASS" --key-pass "pass:$KS_PASS" --out $OUT_APK (Join-Path $BUILD 'aligned.apk')
if ($LASTEXITCODE -ne 0) { throw 'apksigner sign failed' }
& "$BT\apksigner.bat" verify $OUT_APK
if ($LASTEXITCODE -ne 0) { throw 'apksigner verify failed' }

# ---------------------------------------------------------------------------
# Update public/downloads/version.json (UTF-8 without BOM, via .NET)
# ---------------------------------------------------------------------------
$manifest = [System.IO.File]::ReadAllText((Join-Path $PRJ 'AndroidManifest.xml'), [System.Text.Encoding]::UTF8)
$m = [regex]::Match($manifest, 'android:versionName="([^"]+)"')
$ver = if ($m.Success) { $m.Groups[1].Value } else { '1.0.0' }

$vj = Join-Path $PRJ '..\public\downloads\messenger-version.json'
$notes = ''
if (Test-Path $vj) {
  try {
    $old = ([System.IO.File]::ReadAllText($vj, [System.Text.Encoding]::UTF8)) | ConvertFrom-Json
    if ($old.notes) { $notes = $old.notes }
  } catch { }
}
$notesJson = $notes.Replace('\', '\\').Replace('"', '\"')
$json = @"
{
  "apkVersion": "$ver",
  "apkUrl": "/downloads/messenger.apk",
  "notes": "$notesJson"
}
"@
[System.IO.File]::WriteAllText($vj, $json, (New-Object System.Text.UTF8Encoding($false)))

$size = [math]::Round((Get-Item $OUT_APK).Length / 1KB)
Write-Host ""
Write-Host "APK READY ($size KB) -> $OUT_APK"
Write-Host "version.json updated (v$ver)"

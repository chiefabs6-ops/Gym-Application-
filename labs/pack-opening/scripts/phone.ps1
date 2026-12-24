# Builds Pack Test and installs it on the USB-connected phone, next to Gym Log.
#   npm run phone            (from labs/pack-opening)
# Flags: -Prebuild after app.json / native changes, -NoInstall to only build, -NoOpen to leave the phone's screen alone.
param([switch]$Prebuild, [switch]$NoInstall, [switch]$NoOpen)
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
$android = Join-Path $root 'android'
$apk = Join-Path $android 'app\build\outputs\apk\release\app-release.apk'
$log = Join-Path $env:TEMP 'packtest-build.log'
function Fail($m) { Write-Host "FAILED: $m" -ForegroundColor Red; exit 1 }

# Android Studio's JDK: the system one is too new for this Gradle (see docs/release-apk.md).
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk" }
$adb = Join-Path $env:ANDROID_HOME 'platform-tools\adb.exe'

if ($Prebuild -or -not (Test-Path $android)) {
  Push-Location $root
  npx expo prebuild -p android --no-install --clean
  $code = $LASTEXITCODE; Pop-Location
  if ($code -ne 0) { Fail 'expo prebuild' }
}
node (Join-Path $root "scripts\use-pictures.mjs")
if ($LASTEXITCODE -ne 0) { Fail 'copying your card pictures' }
Push-Location $android
& .\gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a *> $log
$code = $LASTEXITCODE; Pop-Location
if ($code -ne 0) {
  Get-Content $log | Select-String 'What went wrong|error:|e: |Error:' | Select-Object -First 12
  Fail "build. Full log: $log"
}
Write-Host ("Built, {0:N1} MB" -f ((Get-Item $apk).Length / 1MB))
if ($NoInstall) { exit 0 }

$phones = @(& $adb devices | Select-String '\tdevice$' | ForEach-Object { ($_ -split "`t")[0] } | Where-Object { $_ -notlike 'emulator-*' })
if ($phones.Count -ne 1) { Fail "need exactly one phone, found $($phones.Count)" }
$out = & $adb -s $phones[0] install -r $apk 2>&1 | Out-String
if ($out -notmatch 'Success') { Write-Host $out; Fail 'install' }
if ($NoOpen) { Write-Host 'Installed'; exit 0 }
& $adb -s $phones[0] shell monkey -p com.gymlog.packtest -c android.intent.category.LAUNCHER 1 *> $null
Write-Host 'Installed and opened'

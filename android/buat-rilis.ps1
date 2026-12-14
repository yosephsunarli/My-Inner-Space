# Build versi rilis buat Google Play (file .aab) dan isi public/.well-known/assetlinks.json.
#   .\buat-rilis.ps1                                   build + catat sidik jari kunci upload
#   .\buat-rilis.ps1 -PlaySha256 "AB:CD:..." -TanpaBuild  cuma tambah sidik jari kunci Play (dari Play Console)
# Password kunci diminta di sini, dipakai selama build, lalu dihapus dari memori.
param(
  [string]$PlaySha256 = '',
  [switch]$TanpaBuild,
  [string]$Keystore = ''
)
$ErrorActionPreference = 'Stop'
$jbr = 'C:\Program Files\Android\Android Studio\jbr'
$keytool = Join-Path $jbr 'bin\keytool.exe'
if (-not $Keystore) { $Keystore = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\kunci-android\my-inner-space-upload.jks')) }
$assetFile = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\public\.well-known\assetlinks.json'))
$shaPattern = '^([0-9A-F]{2}:){31}[0-9A-F]{2}$'

function Write-AssetLinks([string[]]$prints) {
  New-Item -ItemType Directory -Force (Split-Path $assetFile) | Out-Null
  $list = ($prints | ForEach-Object { '"' + $_ + '"' }) -join ",`n        "
  $json = @"
[
  {
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": {
      "namespace": "android_app",
      "package_name": "app.myinnerspace.diary",
      "sha256_cert_fingerprints": [
        $list
      ]
    }
  }
]
"@
  [IO.File]::WriteAllText($assetFile, $json + "`n")
  Write-Host "assetlinks.json diperbarui: $assetFile" -ForegroundColor Green
}

$prints = @()
if (Test-Path $assetFile) {
  $old = Get-Content $assetFile -Raw | ConvertFrom-Json
  $prints += @($old[0].target.sha256_cert_fingerprints)
}

if ($PlaySha256) {
  $p = $PlaySha256.Trim().ToUpper()
  if ($p -notmatch $shaPattern) { throw "Sidik jari SHA-256 nggak valid: $PlaySha256" }
  $prints += $p
}

if (-not $TanpaBuild) {
  if (-not (Test-Path $Keystore)) {
    Write-Host 'Kunci belum ada. Jalanin dulu: .\buat-kunci.ps1' -ForegroundColor Yellow
    exit 1
  }
  $bstr = [IntPtr]::Zero
  $ownPassword = -not $env:MIS_STORE_PASSWORD
  try {
    if ($ownPassword) {
      $sec = Read-Host 'Password kunci' -AsSecureString
      $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
      $env:MIS_STORE_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    }
    $env:MIS_KEYSTORE = $Keystore
    $env:MIS_KEY_ALIAS = 'upload'
    $env:JAVA_HOME = $jbr

    $info = & $keytool -list -v -keystore $Keystore -alias upload -storepass:env MIS_STORE_PASSWORD
    if ($LASTEXITCODE -ne 0) { throw 'Password salah, atau file kuncinya rusak.' }
    $m = $info | Select-String 'SHA256:\s*([0-9A-F:]{95})'
    if (-not $m) { throw 'Sidik jari SHA-256 kunci upload nggak ketemu.' }
    $uploadSha = $m.Matches[0].Groups[1].Value
    Write-Host "Sidik jari kunci upload: $uploadSha"
    $prints = @($uploadSha) + $prints

    Push-Location $PSScriptRoot
    try {
      & .\gradlew.bat bundleRelease assembleRelease --console=plain -q
      if ($LASTEXITCODE -ne 0) { throw 'Build gagal.' }
    } finally { Pop-Location }
  } finally {
    if ($bstr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
    if ($ownPassword) { Remove-Item Env:MIS_STORE_PASSWORD -ErrorAction SilentlyContinue }
    Remove-Item Env:MIS_KEYSTORE, Env:MIS_KEY_ALIAS -ErrorAction SilentlyContinue
  }

  $gradle = Get-Content (Join-Path $PSScriptRoot 'app\build.gradle.kts') -Raw
  $version = [regex]::Match($gradle, 'versionName = "([^"]+)"').Groups[1].Value
  $code = [regex]::Match($gradle, 'versionCode = (\d+)').Groups[1].Value
  $dist = Join-Path $PSScriptRoot 'dist'
  New-Item -ItemType Directory -Force $dist | Out-Null
  $aab = Join-Path $dist "my-inner-space-$version-$code.aab"
  $apk = Join-Path $dist "my-inner-space-$version-$code.apk"
  Copy-Item (Join-Path $PSScriptRoot 'app\build\outputs\bundle\release\app-release.aab') $aab -Force
  Copy-Item (Join-Path $PSScriptRoot 'app\build\outputs\apk\release\app-release.apk') $apk -Force
  Write-Host ''
  Write-Host "Siap upload ke Play Console: $aab" -ForegroundColor Green
  Write-Host "APK buat dites langsung di HP: $apk"
}

$prints = @($prints | Where-Object { $_ } | Select-Object -Unique)
if ($prints.Count -gt 0) { Write-AssetLinks $prints }
Write-Host 'Jangan lupa: assetlinks.json harus di-push ke main biar app tampil tanpa address bar.'

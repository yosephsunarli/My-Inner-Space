# Bikin kunci upload (upload key) buat Google Play. Cukup SEKALI.
# Password-nya kamu ketik sendiri di jendela ini. Jangan kirim password ke siapa pun, termasuk ke chat.
# Kuncinya disimpan di luar repo (ISENG\kunci-android), jadi nggak ikut ke GitHub, tapi ikut ke-backup OneDrive.
param([string]$Keystore = '')
$ErrorActionPreference = 'Stop'
$keytool = 'C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe'
if (-not $Keystore) { $Keystore = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\kunci-android\my-inner-space-upload.jks')) }

if (Test-Path $Keystore) {
  Write-Host "Kunci sudah ada: $Keystore" -ForegroundColor Yellow
  Write-Host 'Nggak dibikin ulang, biar kunci lama nggak ketimpa.'
  exit 1
}
New-Item -ItemType Directory -Force (Split-Path $Keystore) | Out-Null

Write-Host 'Ketik password baru buat kuncinya (minimal 6 karakter), lalu ketik ulang.' -ForegroundColor Cyan
& $keytool -genkeypair -keystore $Keystore -storetype PKCS12 -alias upload -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=My Inner Space'
if ($LASTEXITCODE -ne 0) { throw 'keytool gagal bikin kunci.' }

Write-Host ''
Write-Host "Kunci tersimpan di: $Keystore" -ForegroundColor Green
Write-Host 'PENTING: simpan password-nya di password manager, dan jangan hapus file kunci ini.'
Write-Host 'Tanpa kunci + password ini, update app di Play Store jadi ribet.'

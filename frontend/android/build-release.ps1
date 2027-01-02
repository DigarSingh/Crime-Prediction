# Build unsigned first. Only the signing tools get the DPAPI-protected password.
[CmdletBinding()]
param([string]$OutputDirectory = "$PSScriptRoot\app\build\outputs\signed")

$ErrorActionPreference = 'Stop'
$signing = Join-Path $env:LOCALAPPDATA 'CrimeSafe\Signing'
$store = (Resolve-Path "$signing\crimesafe-upload.p12").Path
$certificate = (Resolve-Path "$signing\upload-cert.pem").Path
$secret = (Resolve-Path "$signing\upload.dpapi").Path
if (!$env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$tools = Join-Path $env:ANDROID_HOME 'build-tools\35.0.0'
$version = [regex]::Match((Get-Content "$PSScriptRoot\app\build.gradle" -Raw), 'versionName\s+"([\d.]+)"').Groups[1].Value
if (!$version) { throw 'Missing Android version' }
$directory = (New-Item -ItemType Directory -Path $OutputDirectory -Force).FullName
$apk = Join-Path $directory "CrimeSafe-AI-v$version-release.apk"
$aab = Join-Path $directory "CrimeSafe-AI-v$version-release.aab"
Push-Location "$PSScriptRoot\.."
try {
    npm.cmd run android:sync
    if ($LASTEXITCODE) { throw 'Android sync failed' }
    Set-Location $PSScriptRoot
    if (!(Test-Path 'app\google-services.json')) { throw 'Firebase configuration missing' }
    .\gradlew.bat :app:assembleRelease :app:bundleRelease --console plain
    if ($LASTEXITCODE) { throw 'Gradle release build failed' }

    $password = Get-Content -Raw -LiteralPath $secret | ConvertTo-SecureString
    try {
        $env:CRIMESAFE_UPLOAD_PASSWORD = ([pscredential]::new('upload', $password)).GetNetworkCredential().Password
        & "$tools\apksigner.bat" sign --ks $store --ks-key-alias crimesafe-upload --ks-pass env:CRIMESAFE_UPLOAD_PASSWORD --key-pass env:CRIMESAFE_UPLOAD_PASSWORD --out $apk 'app\build\outputs\apk\release\app-release-unsigned.apk'
        if ($LASTEXITCODE) { throw 'APK signing failed' }
        & jarsigner.exe -keystore $store -storetype PKCS12 -storepass:env CRIMESAFE_UPLOAD_PASSWORD -signedjar $aab 'app\build\outputs\bundle\release\app-release.aab' crimesafe-upload
        if ($LASTEXITCODE) { throw 'Bundle signing failed' }
    } finally {
        Remove-Item Env:\CRIMESAFE_UPLOAD_PASSWORD -ErrorAction SilentlyContinue
        $password.Dispose()
    }
    & "$tools\zipalign.exe" -c -P 16 4 $apk
    if ($LASTEXITCODE) { throw 'APK alignment failed' }
    $badging = & "$tools\aapt.exe" dump badging $apk
    if ($LASTEXITCODE -or ($badging -match 'application-debuggable') -or !($badging -match "versionName='$version'")) { throw 'Invalid release manifest' }
    $cert = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new($certificate)
    $digest = ([BitConverter]::ToString([System.Security.Cryptography.SHA256]::Create().ComputeHash($cert.RawData))).Replace('-', '')
    $verified = & "$tools\apksigner.bat" verify --print-certs $apk
    if ($LASTEXITCODE -or !($verified -match "certificate SHA-256 digest: $digest")) { throw 'Unexpected APK signature' }
    $jar = & jarsigner.exe '-J-Duser.language=en' -verify $aab
    if ($LASTEXITCODE -or !($jar -match 'jar verified\.') -or ($jar -match 'unsigned entries')) { throw 'Invalid bundle signature' }
    $bundleCert = & keytool.exe -printcert -jarfile $aab
    if ($LASTEXITCODE -or !(($bundleCert -replace ':','') -match $digest)) { throw 'Unexpected bundle signer' }
    Write-Output "Verified both release signatures for version $version"
    Get-FileHash -Algorithm SHA256 -LiteralPath $apk,$aab
} finally {
    Pop-Location
}

# Sends one notification to a unique test topic and checks CrimeSafe's own notifications.
param([Parameter(Mandatory)][string]$DeviceSerial)

$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$adb=Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
$devices=@(& $adb devices | Where-Object {$_ -match '^\S+\s+device$'})
if ($devices.Count -ne 1) { throw 'Connect one authorized test phone.' }
$id=($devices[0] -split '\s+')[0]
if ($id -ne $DeviceSerial) {throw 'The connected phone does not match the specified test device.'}
$pkg='in.crimesafe.journey'
$topic='crimesafe_test_'+[guid]::NewGuid().ToString('N')
$config=Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'app/google-services.json') | ConvertFrom-Json
$projectId=$config.project_info.project_id
if ($projectId -notmatch '^[a-z][a-z0-9-]{4,28}[a-z0-9]$') { throw 'Invalid Firebase project ID.' }
$token=(& gcloud.cmd auth print-access-token --quiet)
if (!$token) { throw 'Google Cloud authentication is required.' }
$headers=@{Authorization="Bearer $token"; 'x-goog-user-project'=$projectId}
function Invoke-CrimeSafeTestPhase([string]$phase) {
    $result = & $adb -s $id shell am instrument -w -e testTopic $topic -e class "$pkg.PushDeliveryTest#$phase" "$pkg.test/androidx.test.runner.AndroidJUnitRunner"
    if ($LASTEXITCODE -ne 0 -or ($result -join ' ') -notmatch 'OK \(1 test\)') {
        $result | Select-Object -First 15
        throw "$phase failed"
    }
    Write-Output "$phase passed"
}
$payload=@{
    message=@{
        topic=$topic
        notification=@{title='CrimeSafe AI test';body='Firebase delivery test only. No action required.'}
        android=@{ttl='90s';priority='high';notification=@{channel_id='crimesafe_public';tag=$topic}}
    }
} | ConvertTo-Json -Depth 6 -Compress
try {
    Invoke-CrimeSafeTestPhase subscribe
    Start-Sleep -Seconds 4
    if (& $adb -s $id shell pidof $pkg) {throw 'App process still active before delivery.'}
    $sent=Invoke-RestMethod -Uri "https://fcm.googleapis.com/v1/projects/$projectId/messages:send" -Headers $headers -Method Post -ContentType 'application/json' -Body $payload
    if (!$sent.name) {throw 'Firebase did not accept the notification.'}
    Write-Output 'FCM accepted the message with the app process closed.'
    Start-Sleep -Seconds 8
    Invoke-CrimeSafeTestPhase verifyDelivery
} finally {
    Invoke-CrimeSafeTestPhase unsubscribe
}

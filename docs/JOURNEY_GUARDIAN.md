# Journey Guardian preview

## Try a trip

1. Open **Routes** on mobile or **Safe Route** on desktop and choose a start and destination. Select a route on the map or in the comparison table. The provider supplies the order. City markers represent relative city volume and use sampled route points.
2. Choose **Start navigation** on a road route with driving steps. Geometric estimates have no driving guidance. Keep the browser in the foreground. Android requests location permission and uses a foreground location service for an active journey.
3. Enable voice or device alerts if desired. GPS accuracy worse than 40 metres or a stale fix pauses guidance. Three fixes more than 80 metres off the route over at least four seconds trigger a new request. A failed request keeps the previous route.
4. Select a check-in interval. Choose **Share live location** and then **Start sharing** to create a viewer link. Choosing **Cancel** leaves sharing off. Use **Copy private link** or **Draft SMS**. On a compatible phone, the latter opens a draft with the link in your messaging app. Select a trusted recipient there and review the message before sending. CrimeSafe does not read your contacts. Discarding the draft leaves sharing active until you choose **Stop sharing**. A link beginning with localhost or 127.0.0.1 only works on the same machine. The viewer must keep the page open to receive updates and grant notification permission for device alerts.
5. Use **I'm okay** to acknowledge a prompt. The app prompts after a five-minute stop or sustained deviation. A missed check-in appears on the viewer page after a minute of grace. GPS or internet loss can cause a missed check-in. The app sends no automatic SMS, email or emergency dispatch.
6. **Stop sharing** revokes location access while guidance continues. **End journey** stops guidance. Sustained proximity to the road endpoint also ends the journey. Test with simulated positions before field use.

## What leaves the device

**More → Trusted contacts** lets you save, edit, call and remove numbers. Android and the main web app store entries locally on the device. Anyone with access to the app can view them. The GitHub Pages build keeps contacts in memory until a reload or tab close. You can also open **Manage contacts** during a journey. After you confirm sharing, select an SMS recipient or leave the recipient blank. Review the number and message in the SMS app before sending. The contacts list is never sent to the CrimeSafe API.

During guidance, the nearby report panel shows verified submissions from the last 24 hours within 500 metres and 1 kilometre. The larger area includes the smaller one. Enable device alerts to receive a local notice for new reports and when a previously seen report first enters the closer band. Duplicate GPS fixes do not repeat the same alert. These counts describe reporting activity. They cannot establish whether a route is safe.

Drag the guidance map to pause centering. Tap **Recenter** to resume following GPS. Weak or stale GPS pauses the nearby report display.

The API receives coordinates for route requests and checks for nearby reports every 30 seconds during guidance. Road services receive routing endpoints. Map providers receive viewport tile requests. The route copy button includes both endpoints in the URL.

Location sharing is a separate action. A viewer link contains a random token after the URL fragment marker. Anyone with this link can view the latest shared position. The server stores token digests, the check-in schedule and one position rounded to four decimals. GPS uploads are limited to one per ten seconds. The link expires after two hours. Ending a journey clears its position and retains the finished status for five minutes. Closing a tab attempts cancellation. A lost connection can prevent that request.

The API removes expired records and clears coordinates older than two minutes on journey requests. The background pipeline also runs this cleanup every minute while the service is awake. Check the `journey_cleanup` flag on `/api/health`. For a deployment with the pipeline disabled, schedule the following command every minute against the same database from the backend folder.

```powershell
python -m flask --app app journeys purge
```

Use HTTPS and add the exact web frontend origins to the API CORS allowlist. The API separately allows the Android origin `https://localhost` for public endpoints. Keep request bodies and bearer links out of access logs. Make sure the hosting environment allows the new database table. The app factory creates it during startup.

## Evidence and coverage

Destination insights count verified community reports within 500 metres and 1 km, using the past 30 days. Times describe when reports were submitted in IST. Device alerts use verified submissions from the past 24 hours. The separate historical chart uses city benchmark data with simulated coordinates. Avoid interpreting any count as an individual risk probability.

Local assistant lookups cover reports, stations and submission times. AI reminders use the existing authenticated Neon AI endpoint and require available service credits. They send the city and typed question. Avoid entering personal details.

For forecast validation, download the populated district list from the admin panel. Fill 2023 totals using a comparable source and omit unresolved rows. Check for boundary changes and category definitions before scoring. Partial matches report errors on matched rows only. The evaluator compares the model against a baseline that repeats 2022 counts. The bundled trainer targets 2023. Keep the frozen forecasts and panel intact when experimenting with a later target year.

## Offline access

Load the production build online once and select **Save route on device**. The browser stores one road outline, driving steps and up to eight nearby station records. Reopen `/safe-route` offline. The saved route remains in that browser until replaced, removed or cleared with site data. Map tiles, live tracking, rerouting and notifications depend on connectivity.

## Places and navigation

In Safe Route, expand **Saved places** under the destination to choose a place or save a name and coordinates. **Account & places** lists destinations and opens them in the planner. Planning a route sends coordinates to the routing service. Device saves are available to anyone using that app profile and persist through account sign-out. GitHub Pages keeps them only until reload. Android and the hosted web app offer optional account storage after sign-in. Saving a place locally never uploads existing device saves to the account.

Use **Preview voice guidance** in Safe Route to play a sample without starting a journey. Voice guidance can be enabled during a journey. Use **Replay cue** to hear the current instruction again. The app pauses guidance when GPS is unreliable or the phone goes off route. Test with simulated GPS before road use.

## Android build

Use JDK 21 and Android SDK Platform 36. Set ANDROID_HOME or add sdk.dir in android/local.properties. The app uses Android text-to-speech for English directions. From the frontend folder run the following commands in PowerShell.

```powershell
npm.cmd ci
npm.cmd run android:sync
Set-Location android
.\gradlew.bat assembleDebug
```

The output is `frontend/android/app/build/outputs/apk/debug/app-debug.apk`. This is a Capacitor debug build. The public endpoints in `frontend/.env.android` require the matching web and API release. Override them in `.env.android.local` for a separate HTTPS test deployment. Test background tracking, permissions, notification delivery, locked-screen behaviour, signal loss, battery restrictions and cancellation on a physical phone before release.

### Signed local builds on Windows

Use JDK 21, Android build tools 35.0.0 and the Firebase client configuration described below. From the frontend directory, run `./android/build-release.ps1` under the Windows account that provisioned the key. It syncs web assets and builds unsigned artifacts first. The script reads a pre-provisioned PKCS12 keystore, public certificate and Windows-protected password from the current user's local application data directory. It verifies the signer on the APK and AAB and checks APK alignment and the release manifest.

The default output directory is `android/app/build/outputs/signed`. The script performs no upload. Keep the private key and recovery credentials in separate secure backups. A copy of the encrypted password file alone may be unusable on another computer or account. Use a separate device for the signed build. The debug installation has a different certificate, and removing it can erase local data.

## Optional Android public alerts

The Android app can subscribe to the Firebase Cloud Messaging topic `crimesafe_public_alerts`. Put the Android client configuration for `in.crimesafe.journey` in `frontend/android/app/google-services.json` before building. Git ignores this local file. Builds without it hide the control. Keep server credentials out of the Android project.

Open **More → Public alerts → Enable** to opt in. Android may request notification permission. The app waits for Firebase confirmation before showing a subscription. Choose **Disable** to unsubscribe. A pending change needs connectivity. Reopen the app to check its status. **Turn off** retries cancellation if a change remains unconfirmed.

This topic is for general public announcements. Anyone using the app can subscribe. Keep private details, incident coordinates, journey links and check-in information out of broadcasts. The app handles messages in the foreground, and Android handles notification payloads in the background. Local journey reminders continue independently. This setup does not automatically forward reports or SOS events to the topic.

### Test delivery with the Android app closed

Use a dedicated test phone with the matching debug build, notification permission and no active trip. This test stops the running app, subscribes the device to a unique temporary topic, sends one labeled test message and checks the app's own notification tray. It removes the notification and unsubscribes in the cleanup step. It does not send to public subscribers. Use a Google Cloud login with FCM send access.

From `frontend/android` on Windows, with one test device connected, run the following in PowerShell. Replace the serial with the value from `adb devices`.

```powershell
$serial = 'TEST_PHONE_SERIAL'
.\gradlew.bat :app:assembleDebugAndroidTest
adb -s $serial install -t app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
.\test-push.ps1 -DeviceSerial $serial
adb -s $serial uninstall in.crimesafe.journey.test
```

## Browser checks

With the backend listening on port 5000, build and preview the frontend. In another PowerShell session in the frontend directory run the tests.

```powershell
npm.cmd run build
npm.cmd run preview
```

```powershell
$env:JOURNEY_E2E_URL = 'http://127.0.0.1:3000'
npm.cmd run test:e2e
```

The journey tests simulate GPS, routing and contact responses. The offline check uses the production service worker. The existing application tests also exercise the running API.

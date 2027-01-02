# CrimeSafe AI Android release review

## Build and test

The app ID is `in.crimesafe.journey`. Version 1.6 uses version code 7 and targets Android 16 (API 36). See [Google Play target requirements](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en) and [Android build instructions](JOURNEY_GUARDIAN.md#android-build).

Run `npm.cmd test`, `npm.cmd run android:sync` and `node scripts/check-android-bridge.mjs` from the frontend directory. The last command loads the Android build with the Neon SDK, fake native responses and blocked network access. Verify actual cookie persistence and speech separately on Android. The native transport accepts only the listed CrimeSafe HTTPS endpoints, disables redirects and relies on Android's cookie manager. The web client uses normal browser requests. Keep Capacitor logging disabled in builds used for sign-in.

Run `android/build-release.ps1` from the frontend directory. Verify both release signatures against the local upload certificate. Check the final package name, target SDK, permissions, manifest and [16 KB library alignment](https://developer.android.com/guide/practices/page-sizes). Run `python scripts/check_android_artifacts.py RELEASE.apk RELEASE.aab DEBUG.apk` with the actual file paths to compare packaged assets and check native load segments. Keep the upload key and recovery material outside source control. The GitHub test APK uses the existing debug certificate. Use the signed AAB for Play review after testing and approval.

## Device checks before distribution

- Open the app at 360 px and in landscape. Confirm the system status and navigation bars leave the tabs and SOS button accessible.
- Use Safe Route → Preview voice guidance. Check for audible English speech, immediate cancellation, interruption and recovery. Start a controlled test route. Check that weak GPS pauses guidance and ending the journey removes the location notification.
- Use a dedicated test account and fictional destinations. Save to the device first, then explicitly save a different place to the account. Check it on a second client. Relaunch, sign out, sign in as another tester and confirm there is no carryover of account places. Check deletion across devices. Avoid real home or work addresses.
- Check that notification and location refusals are handled. Use an isolated topic for delivery testing. Do not send a real SOS, SMS or public alert.
- Verify the public privacy and deletion pages in a signed-out browser. Check that the email recipient is monitored and rehearse support handling with a test account before publication.

## Play Console preparation

[Privacy policy](https://crime-prediction-india.vercel.app/privacy) and [account deletion requests](https://crime-prediction-india.vercel.app/delete-account) are accessible without login. Deletion opens an email draft. The support team must verify ownership, handle Neon Auth sessions and profile deletion and erase the associated watchlist. Review the separate device and client-identifier records with the requester. Confirm any residual retention and completion date. Verify the support process and actual service retention before making policy declarations. See [account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en).

Review the [User Data policy](https://support.google.com/googleplay/android-developer/answer/10144311?hl=en) and complete Data safety for the actual production configuration. Include coordinates, account credentials, saved places, incident content, network and installation identifiers, notifications, mapping providers and the optional AI service. Verify each provider's retention and sharing terms. Provide reviewer access for account-only functions.

Prepare a [foreground service declaration](https://support.google.com/googleplay/android-developer/answer/13392821?hl=en) for the location service. Show the user starting navigation, the persistent notification, continued guidance with the screen off, and the stop control. The release requests fine and coarse location plus a location foreground service. It does not request ACCESS_BACKGROUND_LOCATION. Confirm the Play Console requirements for the actual use case before submission.

Check store listing assets, content rating, testing eligibility and Play App Signing enrollment in the developer account. Building or signing locally does not enroll the app or submit it to Google Play.

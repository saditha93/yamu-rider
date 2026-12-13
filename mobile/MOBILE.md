# yamu.taxi mobile app

Use Node 24 and run `npm ci`, then `npm run typecheck`. Copy `.env.example` for local development. A physical device needs the API's local network address instead of 127.0.0.1. Run `npm start`.

## GitHub Android staging builds

Use a lightweight tag on the current remote staging commit. Run the following from this repository after pushing staging. Check the included Actions allowance before triggering a build.

```sh
git fetch origin staging
tag="apk-staging-$(date -u +%Y%m%d-%H%M%S)"
git tag "$tag" origin/staging
git push origin "refs/tags/$tag"
```

Open the Android staging APK run in Actions. Download and extract the artifact within one day. Verify the checksum with `shasum -a 256 -c *.sha256` and install the APK. Each new run increments versionCode. A rerun of the same run keeps its version. Staging changes to the workflow or mobile/ci also trigger a validation build. Other pushes and pull requests do not build an APK.

The workflow generates Android sources with the installed Expo CLI and builds with Gradle on Linux. It does not contact EAS Build or use an Expo token. The public values must match the staging profile in mobile/eas.json. The job checks the staging commit, Android package, signer, version and API. Keep the existing signing certificate to support in-place updates. Restrict repository write access to trusted maintainers.

YAMU_STAGING_SIGNING is an encrypted repository secret. Its value is base64 of a JSON object containing keystore (base64 JKS), keystorePassword, keyAlias and keyPassword. Do not commit these values or reuse this key for production. The signing step uses a temporary directory and the only uploaded files are the APK and its SHA-256.

Google Play internal testing is a separate release step after developer account setup. Decide on the Play package and upload key before the first bundle. The current workflow only produces staging APKs and never uploads to a store.

## Driver position acceptance test

Use a staging Driver with foreground sharing enabled after assignment. Confirm Rider displays one yellow car and a capture time. Move the test location, then verify the same marker updates on a foreground refresh. Drag the map and verify the camera stays put until **Follow driver** is tapped. Confirm Google Maps can open the current position. Stop sharing and verify the marker and link disappear after 30 seconds from capture. Repeat with Rider backgrounded, GPS disabled and map tiles unavailable. After cancellation or completion, confirm there is no driver marker. The map shows the most recent fix, without interpolation or road ETA.

## Public staging downloads

Share https://downloads.yamu.taxi/rider or https://downloads.yamu.taxi/rider.apk with testers. Downloads are public. Sign in inside the app with an enabled staging account. Never include passwords or private keys in an app or release. After signing and artifact verification, a separate job uses a short-lived GitHub Actions identity to upload the APK. Check the publish job before announcing a version. Retry a failed publish job without rebuilding. The site retains the current and previous APK per role.

## Session recovery

The first login after upgrading from an in-memory build requires the staging account password. Supabase stores the session in SecureStore inside the app sandbox. Sign out on shared devices. Local sign-out removes the device session even when remote revocation cannot complete offline. A restart requires a network check of the current role before displaying a ride. Foreground refresh resumes automatically. The ride is read from the server and the app does not persist the PIN, booking commands or GPS sharing preference.

Use Node 24 and run `node --test session.test.mjs`. On Android, sign in, force-stop and reopen during an assigned ride. Verify the existing trip returns without a second request. Repeat offline and restore connectivity. Verify device sign-out survives another restart and a wrong-role account cannot enter. Test Driver location separately because sharing requires a new opt-in after process death. Repeat on iOS before releasing there.

## Optional biometric app lock

On supported phones, sign in once and select Enable on the biometric prompt. Not now leaves the normal persistent session enabled. A setting below the ride controls lets you opt in later or turn the lock off. After enabling, cold start and a minute in the background require the phone's enrolled biometrics. Use password instead signs out of the local session and resets the opt-in after successful password login to the same account. Any enrolled biometric can authorize access. Avoid shared phones.

This is a local app lock on the existing Supabase session. A separate SecureStore item requires native biometric authentication. The system owns fingerprint and face data. Server role verification and session expiry still apply. Test cancellation, removal of enrolled fingerprints, cold start, return from background and the password path on supported physical devices before live rollout.

# Hivora Android test APK

The Android app is the same web app (`app/`) wrapped with Capacitor 9 (`capacitor.config.json`, `android/`).
App ID `uk.hivora.app`. Inside the app `js/native.js` switches off the service worker, Install / Check for updates and
ads, opens the website's own pages in the browser and handles the back button. Web and iPhone are unchanged.

## Get a test APK (phone only)
1. GitHub › **Actions** › **Android test APK** › **Run workflow** (it also runs by itself on every push to `feature/android`).
2. When it's green (about 5–8 minutes): GitHub › **Releases** › **Android test build** › tap **Hivora-test.apk**.
3. Open the download. Android asks to allow installing from Chrome (or Files) once: allow it, then **Install**.
4. Newer test builds install over the old one (same test key, build number counts up). Sign in once.

## What works where (0.103.0)
- **Buying Premium:** only through Google Play, never the website's card checkout (Play's rules). Switched off until
  `config.revenuecat.nativeApiKeyGoogle` (RevenueCat's public `goog_…` key) is filled in, and it only works in a build
  installed from the Play test track. Before buying, the app asks the server, so nobody who's already Premium is charged
  twice. Someone who bought on hivora.uk sees "Billed through hivora.uk", with no link. Use Settings › Admin › Give Premium to test.
- **Notifications:** Firebase on phones with Google Play services; on Amazon Fire / Huawei, alarms set on the device.
- **App Links:** `https://hivora.uk/app/…` opens the app. Android checks `/.well-known/assetlinks.json` on hivora.uk,
  which lists the test key now; add Google Play's app-signing SHA-256 (Play Console › Test and release › App integrity)
  after the first upload. Email links from the app go to hivora.uk/app/ (not localhost).
- **Outside links** (phone numbers, email, maps, websites) open in the phone's own apps: Capacitor hands any address
  that isn't the app to Android.

## Google Play bundle (.aab)
The workflow also builds a signed `.aab` when these GitHub secrets exist (Settings › Secrets and variables › Actions):
`HIVORA_UPLOAD_KEYSTORE` (the upload keystore, base64), `HIVORA_UPLOAD_STORE_PASSWORD`, `HIVORA_UPLOAD_KEY_ALIAS`,
`HIVORA_UPLOAD_KEY_PASSWORD`. Download **Hivora-google-play-aab** from the run's page and upload it in Play Console.
Use Play App Signing (the default): Google keeps the real signing key, and a lost upload key can be reset.
Account deletion page for the Play listing: https://hivora.uk/delete-account.html

## Test key
`android/test-signing.keystore` (password `android`) signs test builds only, so each one can update the last.
It is not a secret and is never used for Google Play: Play builds will be signed with a key kept only in GitHub secrets.

## Regenerate icons/splash
`python3 tools/android-icons.py` (from the web icons in `app/icons/`).

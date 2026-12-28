# Hivora Android test APK

The Android app is the same web app (`app/`) wrapped with Capacitor 9 (`capacitor.config.json`, `android/`).
App ID `uk.hivora.app`. Inside the app `js/native.js` switches off the service worker, Install / Check for updates and
ads, opens the website's own pages in the browser and handles the back button. Web and iPhone are unchanged.

## Get a test APK (phone only)
1. GitHub › **Actions** › **Android test APK** › **Run workflow** (it also runs by itself on every push to `feature/android`).
2. When it's green (about 5–8 minutes): GitHub › **Releases** › **Android test build** › tap **Hivora-test.apk**.
3. Open the download. Android asks to allow installing from Chrome (or Files) once: allow it, then **Install**.
4. Newer test builds install over the old one (same test key, build number counts up). Sign in once.

## Not in test builds yet
- Buying Premium (needs Google Play Billing via the Play test track). Use Settings › Admin › Give Premium to test Premium.
- Push notifications (needs Firebase, plan step E). The in-app notification centre still works.
- Opening hivora.uk/app links straight in the app (App Links, needs the Play signing key).

## Test key
`android/test-signing.keystore` (password `android`) signs test builds only, so each one can update the last.
It is not a secret and is never used for Google Play: Play builds will be signed with a key kept only in GitHub secrets.

## Regenerate icons/splash
`python3 tools/android-icons.py` (from the web icons in `app/icons/`).

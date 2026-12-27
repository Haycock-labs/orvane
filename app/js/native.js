/* ==========================================================================
   Hivora — the Android app (Capacitor). Everything here only runs inside the app from Google Play / a test APK:
   on the web and on iPhone (Home Screen) isNative() is false and nothing changes.
   - The app's files are bundled in the APK (capacitor.config.json: webDir "app"), served from https://localhost/.
   - No service worker and no "Check for updates" / "Install Hivora": the APK updates as a whole (app.js checks isNative()).
   - Links to the website's own pages (../privacy.html, ../terms.html, ../display/) open https://hivora.uk/… in the
     phone's browser, because those pages aren't in the APK.
   - The Android back button: closes the open sheet, else goes back a page, else leaves the app (like any Android app).
   Capacitor puts window.Capacitor on the page before any script runs; plugins are reached through Capacitor.Plugins,
   so the web app still needs no build step.
   ========================================================================== */
export const SITE = 'https://hivora.uk/';

export function isNative() {
  try { const C = window.Capacitor; return !!(C && typeof C.isNativePlatform === 'function' && C.isNativePlatform()); } catch (_) { return false; }
}

/** '../privacy.html#ads' → 'https://hivora.uk/privacy.html#ads'; anything else → '' (leave it alone). */
export function siteUrlFor(href) {
  const h = String(href || '');
  if (!h.startsWith('../')) return '';
  const rest = h.replace(/^(\.\.\/)+/, '');
  return rest && !/^[a-z]+:/i.test(rest) ? SITE + rest : '';
}

export function initNative(DM) {
  if (!isNative()) return false;
  document.documentElement.classList.add('is-native');
  const App = window.Capacitor.Plugins && window.Capacitor.Plugins.App;

  // the website's own pages open in the phone's browser (Capacitor sends outside https links there)
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest && e.target.closest('a[href]'); if (!a) return;
    const url = siteUrlFor(a.getAttribute('href')); if (!url) return;
    e.preventDefault(); window.open(url, '_blank');
  }, true);

  // Android back button
  if (App && App.addListener) {
    App.addListener('backButton', () => {
      const top = DM.Modal && DM.Modal.top && DM.Modal.top();
      if (top) { DM.Modal.close(top); return; }
      const h = (location.hash || '').replace(/^#\/?/, '');
      if (h && h !== 'home') { if (history.length > 1) history.back(); else location.hash = '#/home'; return; }
      App.exitApp();
    });
  }
  return true;
}

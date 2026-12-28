/* ==========================================================================
   Hivora — the Android app (Capacitor). Everything here only runs inside the app from Google Play / a test APK:
   on the web and on iPhone (Home Screen) isNative() is false and nothing changes.
   - The app's files are bundled in the APK (capacitor.config.json: webDir "app"), served from https://localhost/.
   - No service worker and no "Check for updates" / "Install Hivora": the APK updates as a whole (app.js checks isNative()).
   - Links to the website's own pages (../privacy.html, ../terms.html, ../display/) open https://hivora.uk/… in the
     phone's browser, because those pages aren't in the APK.
   - Android back (button or edge swipe): closes the open sheet or menu, else opens the menu; it never changes page.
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

  // Android back (the button, or swiping in from the screen edge, which Android always turns into "back").
  // 0.101.1: the edge swipe is also how Hivora's menu opens, so back never changes page: it closes what's open,
  // otherwise opens the menu (Menu navigation style) or does nothing. Leave the app with Android's Home gesture.
  if (App && App.addListener) App.addListener('backButton', () => onBack(DM));
  return true;
}

/** What Android back does. → 'sheet' | 'menu-close' | 'menu-open' | 'none' (exported for tests) */
export function onBack(DM) {
  const top = DM.Modal && DM.Modal.top && DM.Modal.top();
  if (top) { DM.Modal.close(top); return 'sheet'; }
  if (document.body.classList.contains('navdrawer-open')) { const c = document.querySelector('[data-nav-close]'); if (c) c.click(); return 'menu-close'; }
  if (document.body.classList.contains('nav-menu')) { const b = document.getElementById('navMenuBtn'); if (b) { b.click(); return 'menu-open'; } }
  return 'none';
}


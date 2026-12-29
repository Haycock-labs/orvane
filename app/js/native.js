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
  initAppLinks(App);
  initNativePush();
  return true;
}

/* 0.103.0 App Links: a https://hivora.uk/app/… link (an email link, a shared link) opens the app instead of the browser
   (android/…/AndroidManifest.xml + /.well-known/assetlinks.json). It goes to the same place in the app. */
/** 'https://hivora.uk/app/?token_hash=x&type=email#/money' → { search: '?token_hash=…', hash: '#/money' }; not ours → null. */
export function appLinkTarget(url) {
  let u; try { u = new URL(String(url || '')); } catch (_) { return null; }
  if (u.protocol !== 'https:' || !/^(www\.)?hivora\.uk$/i.test(u.hostname) || !/^\/app(\/|\/index\.html)?$/.test(u.pathname)) return null;
  const hash = /^#\/[A-Za-z0-9/_-]{0,80}$/.test(u.hash) ? u.hash : (/^#(error|error_code|error_description)=/.test(u.hash) ? u.hash : '');
  return { search: u.search.length > 1 ? u.search : '', hash };
}
const LINK_DONE = 'hivora:appLinkDone';
function openAppLink(url) {
  const t = appLinkTarget(url); if (!t) return;
  if (!t.search) { if (t.hash) location.hash = t.hash; return; }
  // A sign-in link (?token_hash=…) is read when the app starts, so start it again with the link's address. Once only:
  // after the restart Android still reports the same launch link.
  try { if (sessionStorage.getItem(LINK_DONE) === url) return; sessionStorage.setItem(LINK_DONE, url); } catch (_) { /* go anyway */ }
  location.replace(`${location.origin}/${t.search}${t.hash}`);
}
function initAppLinks(App) {
  if (!App) return;
  try { if (App.addListener) App.addListener('appUrlOpen', (e) => openAppLink(e && e.url)); } catch (_) { /* ignore */ }
  try { if (App.getLaunchUrl) Promise.resolve(App.getLaunchUrl()).then((r) => { if (r && r.url) openAppLink(r.url); }).catch(() => {}); } catch (_) { /* ignore */ }
}

/** Android route for a notification's url ('./#/notifications' → '#/notifications'); anything else → ''. */
export function routeFromPush(url) {
  const m = /^(?:\.\/)?(#\/[A-Za-z0-9/_-]{0,80})$/.exec(String(url || ''));
  return m ? m[1] : '';
}

/* 0.102.0 notifications (Firebase): one "Reminders" channel (people can tune it in Android's settings), and tapping a
   notification opens the screen it's about. Turning notifications on/off and saving the phone is in js/push.js. */
function initNativePush() {
  const P = window.Capacitor.Plugins && window.Capacitor.Plugins.PushNotifications; if (!P) return;
  try { Promise.resolve(P.createChannel({ id: 'reminders', name: 'Reminders', description: 'Tasks, bills, events and messages from your partner', importance: 4, visibility: 1, vibration: true })).catch(() => {}); } catch (_) { /* older Android: no channels */ }
  try {
    P.addListener('pushNotificationActionPerformed', (a) => {
      const data = (a && a.notification && a.notification.data) || {};
      const r = routeFromPush(data.url); if (r) location.hash = r;
    });
  } catch (_) { /* ignore */ }
}

/** What Android back does. → 'sheet' | 'menu-close' | 'menu-open' | 'none' (exported for tests) */
export function onBack(DM) {
  const top = DM.Modal && DM.Modal.top && DM.Modal.top();
  if (top) { DM.Modal.close(top); return 'sheet'; }
  if (document.body.classList.contains('navdrawer-open')) { const c = document.querySelector('[data-nav-close]'); if (c) c.click(); return 'menu-close'; }
  if (document.body.classList.contains('nav-menu')) { const b = document.getElementById('navMenuBtn'); if (b) { b.click(); return 'menu-open'; } }
  return 'none';
}


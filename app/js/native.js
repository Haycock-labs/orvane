/* ==========================================================================
   Hivora — the Android app (Capacitor). Everything here only runs inside the app from Google Play / a test APK:
   on the web and on iPhone (Home Screen) isNative() is false and nothing changes.
   - The app's files are bundled in the APK (capacitor.config.json: webDir "app"), served from https://localhost/.
   - No service worker and no "Install Hivora": the APK updates as a whole. 0.104.1: "Check for updates" (and a banner when a
     newer test APK is out) downloads the new APK; installing it over the old one keeps everything (same signing key).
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
  initApkUpdates(DM);
  return true;
}

/* ---------- 0.104.1 updates for the APK (not from Google Play yet) ----------
   The newest test APK is on the GitHub release "android-test"; its title says "… (Hivora 0.104.1, build 14)". Hivora
   asks GitHub once every 6 hours (and when you tap Check for updates). If that version is newer than this app, a banner
   offers to download it: the phone's browser downloads Hivora.apk, you open it and tap Install, and Android puts it over
   the old one, keeping everything. "Later" hides the banner until an even newer version comes out. */
export const APK_URL = 'https://github.com/Haycock-labs/orvane/releases/download/android-test/Hivora.apk';
export const RELEASE_API = 'https://api.github.com/repos/Haycock-labs/orvane/releases/tags/android-test';
const CHECK_KEY = 'hivora:apkCheck', SKIP_KEY = 'hivora:apkSkip', CHECK_EVERY = 6 * 60 * 60 * 1000;
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (_) { /* private: this session only */ } };
/** Is version a newer than b? ('0.104.1' vs '0.104.0' → true). Anything unreadable → false. */
export function isNewer(a, b) {
  const p = (v) => (/^\d+(\.\d+){0,3}$/.test(String(v || '')) ? String(v).split('.').map(Number) : null);
  const x = p(a), y = p(b); if (!x || !y) return false;
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; }
  return false;
}
/** The version in the release title "Android test build (Hivora 0.104.1, build 14)" → '0.104.1', or ''. */
export function releaseVersion(r) { const m = /Hivora (\d+\.\d+\.\d+)/.exec((r && r.name) || ''); return m ? m[1] : ''; }
/** → { latest: '0.104.1' | '', newer: bool } (null when it couldn't ask and nothing is remembered). */
export async function checkApkUpdate(current, { force = false, fetchFn = (...a) => fetch(...a), now = Date.now() } = {}) {
  let saved = null; try { saved = JSON.parse(lsGet(CHECK_KEY) || 'null'); } catch (_) { saved = null; }
  let latest = saved && saved.latest ? saved.latest : '';
  if (force || !saved || !(now - saved.at < CHECK_EVERY)) {
    try {
      const r = await fetchFn(RELEASE_API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
      if (r.ok) { latest = releaseVersion(await r.json()); lsSet(CHECK_KEY, JSON.stringify({ at: now, latest })); }
      else if (!latest) return null;
    } catch (_) { if (!latest) return null; }
  }
  return { latest, newer: isNewer(latest, current) };
}
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function updateBanner(latest, step = 'offer') {
  let el = document.getElementById('apkUpdate');
  if (!el) { el = document.createElement('div'); el.id = 'apkUpdate'; el.className = 'apk-update'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.innerHTML = step === 'offer'
    ? `<div class="apk-update__text"><strong>Hivora ${esc(latest)} is ready</strong><span>Tap Update to download it, then open it and tap Install. Everything you’ve added stays.</span></div>
       <div class="apk-update__btns"><button type="button" class="btn btn--primary" data-apk="get">Update</button><button type="button" class="btn btn--ghost" data-apk="later">Later</button></div>`
    : `<div class="apk-update__text"><strong>Downloading in your browser</strong><span>When it’s done, open <b>Hivora.apk</b> and tap Install. If Android asks, allow installs from your browser.</span></div>
       <div class="apk-update__btns"><button type="button" class="btn btn--ghost" data-apk="close">Close</button></div>`;
  el.dataset.v = latest;
  return el;
}
function hideBanner() { const el = document.getElementById('apkUpdate'); if (el) el.remove(); }
function setStatus(text) { const s = document.getElementById('updateStatus'); if (s) s.textContent = text; }
function initApkUpdates(DM) {
  const current = (DM && DM.APP && DM.APP.version) || '';
  const run = async (force) => {
    if (force) setStatus('Checking…');
    const r = await checkApkUpdate(current, { force });
    if (!r) { if (force) setStatus('Couldn’t check just now. Try again when you’re online.'); return; }
    if (r.newer && (force || lsGet(SKIP_KEY) !== r.latest)) { updateBanner(r.latest); if (force) setStatus(`Version ${r.latest} is ready: tap Update`); }
    else if (force) { hideBanner(); setStatus(`You have the latest version (${current})`); }
  };
  document.addEventListener('click', (e) => {
    const t = e.target && e.target.closest; if (!t) return;
    const chk = e.target.closest('[data-action="check-updates"]');
    if (chk) { e.preventDefault(); e.stopImmediatePropagation(); run(true); return; }   // not the website's service-worker check
    const b = e.target.closest('[data-apk]'); if (!b) return;
    const v = (document.getElementById('apkUpdate') || {}).dataset?.v || '';
    if (b.dataset.apk === 'get') { window.open(APK_URL, '_blank'); updateBanner(v, 'downloading'); }
    else if (b.dataset.apk === 'later') { lsSet(SKIP_KEY, v); hideBanner(); }
    else hideBanner();
  }, true);
  setTimeout(() => run(false), 4000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) run(false); });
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


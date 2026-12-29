// 0.102.0 Android app notifications (Firebase), with a fake Capacitor PushNotifications plugin and a fake server:
// turn on (permission from the tap, token saved as fcm:…), off (row removed), blocked wording, tapping a notification
// opens its screen, sign-out forgets the phone, a new token is re-saved quietly. Run: node tests/native_push_ui_test.js
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..', 'app'); const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
const results = []; const ok = (n, c, d = '') => { results.push(!!c); console.log(`${c ? 'PASS' : 'FAIL'} ${n}${c ? '' : '  -> ' + d}`); };
const TOKEN = 'dQw4w9WgXcQ:APA91bHPRgkF_fake_token_0123456789';

(async () => {
  await new Promise((r) => server.listen(0, r)); const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  await ctx.addInitScript((TOKEN) => {
    try { localStorage.setItem('daymate:consent', JSON.stringify({ analytics: false, at: '2026-12-01T00:00:00Z', v: 1 })); } catch (_) {}
    const L = {}; window.__push = { perm: 'prompt', asked: 0, registered: 0, channels: [], token: TOKEN, L };
    const on = (ev, fn) => { (L[ev] = L[ev] || []).push(fn); return Promise.resolve({ remove() { L[ev] = (L[ev] || []).filter((f) => f !== fn); } }); };
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android',
      Plugins: {
        App: { addListener() { return { remove() {} }; }, exitApp() {} },
        PushNotifications: {
          checkPermissions: async () => ({ receive: window.__push.perm }),
          requestPermissions: async () => { window.__push.asked++; if (window.__push.perm === 'prompt') window.__push.perm = window.__push.answer || 'granted'; return { receive: window.__push.perm }; },
          register: async () => { window.__push.registered++; setTimeout(() => (L.registration || []).forEach((f) => f({ value: window.__push.token })), 50); },
          createChannel: async (c) => { window.__push.channels.push(c.id); },
          addListener: on,
        } } };
  }, TOKEN);
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/`); await page.waitForFunction(() => window.DAYMATE);
  await page.evaluate(async () => {
    DAYMATE.Store.setSettings({ onboarded: true, name: 'Luke' }); DAYMATE.Modal.close('m-welcome'); document.querySelector('#splash')?.remove();
    const g = document.getElementById('authGate'); if (g) g.hidden = true;
    const { session } = await import('./js/session.js');
    window.__server = { rpc: [], deleted: [] };
    session.user = { id: 'u1', email: 'a@b.c' }; DAYMATE.Account.authResolved = true; DAYMATE.Account.user = session.user;
    session.client = {
      rpc: async (name, args) => { window.__server.rpc.push({ name, args }); return { data: null, error: null }; },
      from: (t) => ({ delete: () => ({ eq: async (c, v) => { window.__server.deleted.push({ t, c, v }); return { error: null }; } }) }),
      functions: { invoke: async () => ({ data: { sent: 1 }, error: null }) },
    };
  });
  ok('Android: a "Reminders" notification channel is made', await page.evaluate(() => window.__push.channels.includes('reminders')));
  const openPrefs = () => page.evaluate(() => { const b = document.createElement('button'); b.dataset.action = 'open-notify-prefs'; document.body.appendChild(b); b.click(); b.remove(); });
  await openPrefs(); await page.waitForTimeout(500);
  ok('off: offers Turn on, says Android asks (not "browser")', await page.isVisible('#pushBtn[data-action="enable-push"]') && /Android asks for permission/.test(await page.textContent('#notifyBody')));
  ok('nothing asked before the tap', await page.evaluate(() => window.__push.asked === 0 && window.__push.registered === 0));
  await page.click('#pushBtn'); await page.waitForTimeout(700);
  const rpc = await page.evaluate(() => window.__server.rpc.filter((r) => r.name === 'register_push_subscription'));
  ok('tap: Android asked, phone saved as fcm:<token>', rpc.length === 1 && rpc[0].name === 'register_push_subscription' && rpc[0].args.p_endpoint === `fcm:${TOKEN}` && rpc[0].args.p_p256dh === 'android', JSON.stringify(rpc));
  ok('now says Phone notifications are on, with Send a test', /Phone notifications are on/.test(await page.textContent('#notifyBody')) && await page.isVisible('#testPushBtn'));
  // a tapped notification opens its screen
  await page.evaluate(() => { location.hash = '#/home'; }); await page.waitForTimeout(200);
  await page.evaluate(() => (window.__push.L.pushNotificationActionPerformed || []).forEach((f) => f({ notification: { data: { url: './#/notifications' } } })));
  await page.waitForTimeout(300);
  ok('tapping a notification opens Notifications', (await page.evaluate(() => location.hash)) === '#/notifications');
  await page.evaluate(() => (window.__push.L.pushNotificationActionPerformed || []).forEach((f) => f({ notification: { data: { url: 'https://evil.example/x' } } })));
  await page.waitForTimeout(200);
  ok('…and ignores anything that isn’t a Hivora screen', (await page.evaluate(() => location.hash)) === '#/notifications');
  // quiet re-save when the token changes (app start / sign in)
  await page.evaluate(async () => { window.__push.token = 'NEW_TOKEN_abcdefghijklmnopqrstuvwxyz'; const push = await import('./js/push.js'); await push.resyncIfOptedIn(DAYMATE); });
  const rpc2 = await page.evaluate(() => window.__server.rpc.filter((r) => r.name === 'register_push_subscription'));
  ok('a new token is saved quietly, without asking again', rpc2.length === 2 && rpc2[1].args.p_endpoint === 'fcm:NEW_TOKEN_abcdefghijklmnopqrstuvwxyz' && await page.evaluate(() => window.__push.asked === 1));
  // off
  await openPrefs(); await page.waitForTimeout(500);
  await page.click('#pushBtn[data-action="disable-push"]'); await page.waitForTimeout(500);
  const del = await page.evaluate(() => window.__server.deleted);
  ok('Turn off removes this phone from the server', del.some((d) => d.t === 'push_subscriptions' && d.v === 'fcm:NEW_TOKEN_abcdefghijklmnopqrstuvwxyz'), JSON.stringify(del));
  ok('…and says off', /Phone notifications are off/.test(await page.textContent('#notifyBody')));
  // sign-out forgets the phone
  await page.evaluate(async () => { window.__server.deleted = []; localStorage.setItem('hivora:fcmToken', 'TOK_signout_0123456789abcdef'); const push = await import('./js/push.js'); await push.detachThisDevice(); });
  ok('signing out removes this phone', await page.evaluate(() => window.__server.deleted.some((d) => d.v === 'fcm:TOK_signout_0123456789abcdef')));
  // blocked
  await page.evaluate(() => { window.__push.perm = 'denied'; }); await openPrefs(); await page.waitForTimeout(500);
  ok('blocked: points to Android Settings › Apps › Hivora › Notifications', /Settings › Apps › Hivora › Notifications/.test(await page.textContent('#notifyBody')) && !(await page.isVisible('#pushBtn')));
  ok('no page errors', !errs.length, errs.join(' | '));
  await browser.close(); server.close();
  const f = results.filter((x) => !x).length; console.log(`\n${results.length - f}/${results.length} passed`); process.exit(f ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

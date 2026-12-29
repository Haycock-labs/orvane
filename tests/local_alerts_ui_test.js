// 0.102.1 Android without Google Play services (Amazon Fire, Huawei): Firebase fails with MISSING_INSTANCEID_SERVICE,
// so turning notifications on switches to alarms set on the device (fake Capacitor LocalNotifications), kept up to
// date as things change; test, turn off. Run: node tests/local_alerts_ui_test.js
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..', 'app'); const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
const results = []; const ok = (n, c, d = '') => { results.push(!!c); console.log(`${c ? 'PASS' : 'FAIL'} ${n}${c ? '' : '  -> ' + d}`); };
(async () => {
  await new Promise((r) => server.listen(0, r)); const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 800, height: 1280 } });
  await ctx.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  await ctx.addInitScript(() => {
    try { localStorage.setItem('daymate:consent', JSON.stringify({ analytics: false, at: '2026-12-01T00:00:00Z', v: 1 })); } catch (_) {}
    const L = {}; const on = (ev, fn) => { (L[ev] = L[ev] || []).push(fn); return Promise.resolve({ remove() {} }); };
    window.__ln = { perm: 'prompt', pending: [], scheduled: [], cancelled: 0, L };
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {
      App: { addListener() { return { remove() {} }; }, exitApp() {} },
      PushNotifications: {   // Fire tablet: Android asks, then Firebase fails like on Luke's tablet
        checkPermissions: async () => ({ receive: 'granted' }), requestPermissions: async () => ({ receive: 'granted' }),
        register: async () => { setTimeout(() => (L.registrationError || []).forEach((f) => f({ error: 'java.util.concurrent.ExecutionException: java.io.IOException: MISSING_INSTANCEID_SERVICE' })), 30); },
        createChannel: async () => {}, addListener: on },
      LocalNotifications: {
        checkPermissions: async () => ({ display: window.__ln.perm }),
        requestPermissions: async () => { if (window.__ln.perm === 'prompt') window.__ln.perm = 'granted'; return { display: window.__ln.perm }; },
        schedule: async ({ notifications }) => { window.__ln.scheduled.push(...notifications); window.__ln.pending.push(...notifications.map((n) => ({ id: n.id, title: n.title, body: n.body, at: n.schedule.at }))); },
        getPending: async () => ({ notifications: window.__ln.pending.slice() }),
        cancel: async ({ notifications }) => { const ids = new Set(notifications.map((n) => n.id)); window.__ln.pending = window.__ln.pending.filter((n) => !ids.has(n.id)); window.__ln.cancelled += ids.size; },
        createChannel: async () => {}, addListener: on },
    } };
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/`); await page.waitForFunction(() => window.DAYMATE);
  await page.evaluate(async () => {
    const S = DAYMATE.Store; S.setSettings({ onboarded: true, name: 'Luke' }); DAYMATE.Modal.close('m-welcome'); document.querySelector('#splash')?.remove();
    const g = document.getElementById('authGate'); if (g) g.hidden = true;
    const { session } = await import('./js/session.js');
    session.user = { id: 'u1', email: 'a@b.c' }; DAYMATE.Account.authResolved = true; DAYMATE.Account.user = session.user;
    session.client = { rpc: async () => ({ data: null, error: null }), from: () => ({ delete: () => ({ eq: async () => ({ error: null }) }) }), functions: { invoke: async () => ({ data: { sent: 0 }, error: null }) } };
    const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const hm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const in3h = new Date(Date.now() + 3 * 3600e3), tomorrow = new Date(Date.now() + 86400e3), next2w = new Date(Date.now() + 14 * 86400e3);
    S.setSettings({ notify: { ...S.state.settings.notify, tasks: true, bills: true, appointments: true, reminders: true, leadMinutes: [0], defaultTime: '09:00' } });
    S.add('tasks', { title: 'Bins out', date: ymd(in3h), time: hm(in3h), completed: false, priority: 'normal', notes: '' });
    S.add('reminders', { kind: 'bill', title: 'Phones', date: ymd(tomorrow), time: '', repeat: '', done: false, note: '', category: 'bills', important: false });
    S.add('reminders', { kind: 'event', title: 'Far away', date: ymd(next2w), time: '10:00', repeat: '', done: false, note: '', category: 'other', important: false });
  });
  const openPrefs = () => page.evaluate(() => { const b = document.createElement('button'); b.dataset.action = 'open-notify-prefs'; document.body.appendChild(b); b.click(); b.remove(); });
  await openPrefs(); await page.waitForTimeout(400);
  await page.click('#pushBtn[data-action="enable-push"]'); await page.waitForTimeout(900);
  const toast = await page.textContent('#toasts');
  ok('Fire tablet: Firebase fails, so it switches to device alarms (no raw Java error)', /alarms on this device/.test(toast) && !/java/i.test(toast), toast);
  ok('says it’s on, explains no Google Play services, partner messages in the bell', /Phone notifications are on/.test(await page.textContent('#notifyBody')) && /no Google Play services/.test(await page.textContent('#notifyBody')) && /partner/.test(await page.textContent('#notifyBody')));
  const sched = await page.evaluate(() => window.__ln.pending.map((n) => `${n.title}|${n.body}`));
  ok('alarms set for Bins out (task) and Phones (bill); not for the event 2 weeks away', sched.some((x) => /^Task due\|Bins out · Due now/.test(x)) && sched.some((x) => /^Bill reminder\|Phones/.test(x)) && !sched.some((x) => /Far away/.test(x)), JSON.stringify(sched));
  ok('remembered on this device (local mode)', await page.evaluate(() => localStorage.getItem('hivora:pushMode') === 'local'));
  // a new task re-sets the alarms (2 s after the change)
  await page.evaluate(() => { const d = new Date(Date.now() + 5 * 3600e3); DAYMATE.Store.add('tasks', { title: 'Ring mum', date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, time: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, completed: false, priority: 'normal', notes: '' }); });
  await page.waitForTimeout(2600);
  const p2 = await page.evaluate(() => window.__ln.pending.map((n) => n.body));
  ok('adding a task re-sets the alarms, without doubling up', p2.some((b) => /Ring mum/.test(b)) && p2.filter((b) => /Bins out/.test(b)).length === 1, JSON.stringify(p2));
  // ticking it off removes its alarm
  await page.evaluate(() => { const t = DAYMATE.Store.state.tasks.find((x) => x.title === 'Bins out'); DAYMATE.Store.update('tasks', t.id, { completed: true }); });
  await page.waitForTimeout(2600);
  ok('ticking a task off removes its alarm', !(await page.evaluate(() => window.__ln.pending.some((n) => /Bins out/.test(n.body)))));
  // test
  await openPrefs(); await page.waitForTimeout(400);
  await page.click('#testPushBtn'); await page.waitForTimeout(400);
  ok('Send a test: an alarm in 3 seconds on this device', /pop up in 3 seconds/.test(await page.textContent('#toasts')) && await page.evaluate(() => window.__ln.scheduled.some((n) => n.title === 'Hivora test')));
  // off
  await page.click('#pushBtn[data-action="disable-push"]'); await page.waitForTimeout(500);
  ok('Turn off clears every alarm', await page.evaluate(() => window.__ln.pending.length === 0) && /Phone notifications are off/.test(await page.textContent('#notifyBody')));
  // tapping an alarm opens Notifications
  await page.evaluate(() => { location.hash = '#/home'; (window.__ln.L.localNotificationActionPerformed || []).forEach((f) => f({ notification: { extra: { url: './#/notifications' } } })); });
  await page.waitForTimeout(300);
  ok('tapping an alarm opens Notifications', (await page.evaluate(() => location.hash)) === '#/notifications');
  ok('no page errors', !errs.length, errs.join(' | '));
  await browser.close(); server.close();
  const f = results.filter((x) => !x).length; console.log(`\n${results.length - f}/${results.length} passed`); process.exit(f ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

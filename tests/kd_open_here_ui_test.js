// 0.106.1: "Open the kitchen display here" on the Household Kitchen display card: shown on tablets and bigger screens (not
// phones), Premium only, opens ./display/?from=app; the display then shows "Back to Hivora". Run: node tests/kd_open_here_ui_test.js
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..', 'app');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ttf': 'font/ttf' };
// Answers like the Android app's file server (Capacitor, html5mode): an address whose last part has no "." gets the app's
// start page (/index.html), even under /display/. That is what broke 0.106.1's button inside the APK.
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); const last = p.split('/').filter(Boolean).pop() || ''; if (p === '/' || !last.includes('.')) p = '/index.html'; const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end('nf'); } res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
  (f.endsWith(path.join('js', 'config.js')) ? res.end(fs.readFileSync(f, 'utf8').replace('requireLogin: true', 'requireLogin: false')) : fs.createReadStream(f).pipe(res)); });
const results = []; const ok = (n, c, d = '') => { results.push(!!c); console.log(`${c ? 'PASS' : 'FAIL'} ${n}${c ? '' : '  -> ' + d}`); };
async function signedIn(browser, base, { w, h, plan = 'premium' }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' }); const page = await ctx.newPage(); const errors = [];
  await ctx.route(/supabase\.co|jsdelivr|googletagmanager|googlesyndication/, (r) => r.abort());
  await ctx.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { App: { addListener() { return Promise.resolve({ remove() {} }); }, getLaunchUrl: async () => undefined } } }; });   // like the Android app (its file server is imitated below)
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base); await page.waitForFunction(() => window.DAYMATE); await page.addScriptTag({ path: path.join(__dirname, 'fake_supabase.js') });
  await page.evaluate(async ({ plan }) => {
    const DM = window.DAYMATE; const { Store, storage, Account } = DM; const { createSync } = await import('./js/sync.js'); const { session } = await import('./js/session.js');
    const be = window.makeFakeBackend(); window.__be = be; const UA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; be.seedUser(UA, plan);
    await Store.useAdapter(storage.localAdapter(storage.userCacheKey(UA) + ':ui')); Store.setTracking(true);
    session.client = be.client(UA); session.user = { id: UA }; Account.user = { id: UA, email: 'amy@example.com' };
    session.sync = createSync({ client: session.client, user: { id: UA }, DM }); await session.sync.sync();
    Store.setSettings({ onboarded: true, name: 'Amy' }); DM.Modal.close('m-welcome'); document.querySelector('#splash')?.remove();
    window.location.hash = '#/home'; await new Promise((r) => setTimeout(r, 50)); window.location.hash = '#/household';
  }, { plan });
  await page.waitForSelector('#hhDisplay .hh-kd__top', { timeout: 8000 }).catch(() => {}); await page.waitForTimeout(400);
  return { ctx, page, errors };
}
(async () => {
  await new Promise((r) => server.listen(0, r)); const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  { const { ctx, page, errors } = await signedIn(browser, base, { w: 1024, h: 768 });
    const a = await page.$('[data-kd-here]');
    ok('tablet: "Open the kitchen display here" on the Kitchen display card', !!a && await a.isVisible());
    ok('…opens this device’s display, marked as from the app', a && (await a.getAttribute('href')) === './display/index.html?from=app');
    ok('no errors', !errors.length, errors.join(' | '));
    // 0.106.3: follow it, like the Android app would: the display itself loads, with its styles, and Back returns to the app
    await page.click('[data-kd-here]'); await page.waitForTimeout(1200);
    ok('following it opens the display page with its styles (not the app’s start page)', /\/display\/index\.html\?from=app$/.test(page.url()) && await page.evaluate(() => !!document.getElementById('kdGrid') && [...document.styleSheets].some((s) => /display\.css/.test(s.href || '') && s.cssRules.length > 50)), page.url());
    ok('Back to Hivora leads to the app', await page.evaluate(() => new URL(document.getElementById('kdExit').getAttribute('href'), location.href).pathname) === '/');
    await ctx.close(); }
  { const { ctx, page } = await signedIn(browser, base, { w: 390, h: 844 });
    const a = await page.$('[data-kd-here]');
    ok('phone: not shown (phones pair a separate display)', !a || !(await a.isVisible()));
    await ctx.close(); }
  { const { ctx, page } = await signedIn(browser, base, { w: 1024, h: 768, plan: 'free' });
    ok('Free plan: no button (the card shows Premium instead)', !(await page.$('[data-kd-here]')));
    await ctx.close(); }
  { const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' }); const page = await ctx.newPage();
    await page.goto(`${base}display/index.html?sample&from=app`); await page.waitForSelector('.kd-card'); await page.waitForTimeout(200);
    ok('display opened from the app: "Back to Hivora" goes to the app', await page.isVisible('#kdExit') && (await page.getAttribute('#kdExit', 'href')) === '../');
    await page.goto(`${base}display/index.html?sample`); await page.waitForSelector('.kd-card');
    ok('a kiosk display (not from the app): no Back button', !(await page.isVisible('#kdExit')));
    await ctx.close(); }
  await browser.close(); server.close();
  const f = results.filter((x) => !x).length; console.log(`\n${results.length - f}/${results.length} passed`); process.exit(f ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

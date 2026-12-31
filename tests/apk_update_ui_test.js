// 0.104.1: in the Android app (fake Capacitor), Hivora checks the GitHub "android-test" release; when its version is
// newer it shows "Hivora X is ready" → Update opens the APK download; Later hides it until an even newer version;
// Settings › Check for updates checks straight away; not shown on the website or when up to date.
// Run: node tests/apk_update_ui_test.js
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..', 'app'); const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
const results = []; const ok = (n, c, d = '') => { results.push(!!c); console.log(`${c ? 'PASS' : 'FAIL'} ${n}${c ? '' : '  -> ' + d}`); };
const VERSION = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8').match(/version: '([^']+)'/)[1];
const bump = (v) => v.split('.').map((x, i, a) => (i === a.length - 1 ? +x + 1 : x)).join('.');
async function open(browser, { native = true, latest = bump(VERSION), skip = '' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 400, height: 860 } });
  let calls = 0;
  await ctx.route(/^https?:\/\/(?!localhost)/, (r) => {
    if (/api\.github\.com\/repos\/Haycock-labs\/orvane\/releases\/tags\/android-test/.test(r.request().url())) { calls++; return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ name: `Android test build (Hivora ${latest}, build 99)` }) }); }
    return r.abort();
  });
  await ctx.addInitScript(({ native, skip }) => {
    try { localStorage.setItem('daymate:consent', JSON.stringify({ analytics: false, at: '2026-12-01T00:00:00Z', v: 1 })); if (skip) localStorage.setItem('hivora:apkSkip', skip); } catch (_) {}
    window.__opened = []; const o = window.open; window.open = (u, t) => { window.__opened.push(u); return null; };
    if (native) window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { App: { addListener() { return Promise.resolve({ remove() {} }); }, exitApp() {}, getLaunchUrl: async () => undefined } } };
  }, { native, skip });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/`); await page.waitForFunction(() => window.DAYMATE);
  await page.evaluate(() => { DAYMATE.Store.setSettings({ onboarded: true, name: 'Luke' }); DAYMATE.Modal.close('m-welcome'); document.querySelector('#splash')?.remove(); const g = document.getElementById('authGate'); if (g) g.hidden = true; });
  return { ctx, page, errs, calls: () => calls };
}
(async () => {
  await new Promise((r) => server.listen(0, r)); const browser = await chromium.launch();
  { const { ctx, page, errs, calls } = await open(browser);
    await page.waitForSelector('#apkUpdate', { timeout: 8000 }).catch(() => {});
    ok('newer APK out: "Hivora X is ready" banner', new RegExp(`Hivora ${bump(VERSION).replace(/\./g, '\\.')} is ready`).test(await page.textContent('#apkUpdate').catch(() => '')));
    await page.click('[data-apk="get"]'); await page.waitForTimeout(150);
    ok('Update opens the APK download, then explains Install', (await page.evaluate(() => window.__opened[0])) === 'https://github.com/Haycock-labs/orvane/releases/download/android-test/Hivora.apk' && /open Hivora\.apk and tap Install/.test(await page.textContent('#apkUpdate')));
    await page.click('[data-apk="close"]'); await page.waitForTimeout(100);
    ok('Close hides it', !(await page.$('#apkUpdate')));
    ok('checked GitHub once, remembered for 6 hours', calls() === 1 && await page.evaluate(() => !!JSON.parse(localStorage.getItem('hivora:apkCheck')).latest));
    await page.evaluate(() => { location.hash = '#/more/help'; }); await page.waitForTimeout(400);
    const row = await page.$('[data-action="check-updates"]');
    ok('Settings › Check for updates is shown in the app', !!row && await row.isVisible(), 'row missing');
    if (row) { await row.evaluate((e) => e.click()); await page.waitForTimeout(400); }
    ok('Check for updates asks again straight away and shows the banner', calls() === 2 && !!(await page.$('#apkUpdate')) && /is ready/.test(await page.textContent('#updateStatus').catch(() => '')));
    await page.$eval('[data-apk="later"]', (e) => e.click()); await page.waitForTimeout(100);
    ok('Later hides it and remembers that version', !(await page.$('#apkUpdate')) && (await page.evaluate(() => localStorage.getItem('hivora:apkSkip'))) === bump(VERSION));
    ok('no page errors', !errs.length, errs.join(' | '));
    await ctx.close(); }
  { const { ctx, page } = await open(browser, { skip: bump(VERSION) }); await page.waitForTimeout(5000);
    ok('after Later: no banner for that version on the next start', !(await page.$('#apkUpdate')));
    await ctx.close(); }
  { const { ctx, page } = await open(browser, { latest: VERSION }); await page.waitForTimeout(5000);
    ok('up to date: no banner', !(await page.$('#apkUpdate')));
    await page.evaluate(() => { location.hash = '#/more/help'; }); await page.waitForTimeout(400);
    await page.$eval('[data-action="check-updates"]', (e) => e.click()); await page.waitForTimeout(400);
    ok('Check for updates says you have the latest', /latest version/.test(await page.textContent('#updateStatus')));
    await ctx.close(); }
  { const { ctx, page, calls } = await open(browser, { native: false }); await page.waitForTimeout(5000);
    ok('website: never asks GitHub, no banner', calls() === 0 && !(await page.$('#apkUpdate')));
    await ctx.close(); }
  await browser.close(); server.close();
  const f = results.filter((x) => !x).length; console.log(`\n${results.length - f}/${results.length} passed`); process.exit(f ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

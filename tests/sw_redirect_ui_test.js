// 0.106.4: hivora.uk (Cloudflare) answers …/index.html with a redirect to the folder (…/display/index.html → …/display/).
// The service worker caches ./display/index.html, so the cached copy was a "redirected" response, and browsers refuse a
// redirected response for a page load (Android WebView / Fully: net::ERR_FAILED). Now the worker stores a clean copy, and
// the tablet button uses ./display/ on the website. Served like Cloudflare. Run: node tests/sw_redirect_ui_test.js
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const [p0, q] = req.url.split('?'); let p = decodeURIComponent(p0);
  if (/\/index\.html$/.test(p)) { res.writeHead(307, { Location: p.replace(/index\.html$/, '') + (q ? `?${q}` : '') }); return res.end(); }   // like Cloudflare's auto-trailing-slash
  let f = path.join(ROOT, p); if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  res.end(f.endsWith(path.join('js', 'config.js')) ? fs.readFileSync(f, 'utf8').replace('requireLogin: true', 'requireLogin: false') : fs.readFileSync(f));
});
const results = []; const ok = (n, c, d = '') => { results.push(!!c); console.log(`${c ? 'PASS' : 'FAIL'} ${n}${c ? '' : '  -> ' + d}`); };
(async () => {
  await new Promise((r) => server.listen(0, r)); const base = `http://localhost:${server.address().port}/app/`;
  const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`${base}display/?sample`); await page.waitForSelector('.kd-card');
  await page.waitForFunction(async () => { const r = await navigator.serviceWorker.getRegistration(); return !!(r && r.active); }, null, { timeout: 20000 });
  await page.reload(); await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 10000 });
  const loads = async (url) => { try { const r = await page.goto(url); await page.waitForSelector('.kd-card, #kdGrid, #app, .auth', { timeout: 6000 }); return !!r; } catch (e) { return String(e.message).slice(0, 120); } };
  let r = await loads(`${base}display/index.html?sample&from=app`);
  ok('…/display/index.html?from=app loads through the service worker (no ERR_FAILED)', r === true && !!(await page.$('.kd-card')), r);
  r = await loads(`${base}display/?sample&from=app`);
  ok('…/display/ loads through the service worker', r === true && !!(await page.$('.kd-card')), r);
  ok('…with its styles', await page.evaluate(() => getComputedStyle(document.querySelector('.kd-card')).borderRadius !== '0px'));
  r = await loads(`${base}index.html`);
  ok('…/app/index.html loads through the service worker', r === true && !!(await page.$('#app, [data-route], .auth-gate, #authGate')), r);
  ok('the cached pages are stored without the redirect', await page.evaluate(async () => { const ks = await caches.keys(); const c = await caches.open(ks.find((k) => k.startsWith('daymate-'))); const a = await c.match('./display/index.html'); const b = await c.match('./index.html'); return !!a && !a.redirected && !!b && !b.redirected; }));
  // the tablet button on the website links to ./display/ (no redirect at all)
  await page.goto(`${base}?x=1`); await page.waitForFunction(() => window.DAYMATE);
  const href = await page.evaluate(async () => { const m = await import('./js/displays.js'); return typeof m.displayAddress === 'function'; });
  ok('displays module loads', href);
  ok('no page errors', !errs.length, errs.join(' | '));
  await browser.close(); server.close();
  const f = results.filter((x) => !x).length; console.log(`\n${results.length - f}/${results.length} passed`); process.exit(f ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

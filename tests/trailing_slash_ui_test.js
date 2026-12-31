// 0.106.2: /app and /app/display opened without the trailing "/" go to the "/" address first, so styles and pictures load.
// Serves the repo root like hivora.uk does (index.html for a folder, with or without the slash). Run: node tests/trailing_slash_ui_test.js
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ttf': 'font/ttf' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); let f = path.join(ROOT, p);
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');   // like a host that serves /app without redirecting
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
const results = []; const ok = (n, c, d = '') => { results.push(!!c); console.log(`${c ? 'PASS' : 'FAIL'} ${n}${c ? '' : '  -> ' + d}`); };
(async () => {
  await new Promise((r) => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch(); const ctx = await browser.newContext({ serviceWorkers: 'block' }); const page = await ctx.newPage();
  await ctx.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  await page.goto(`${base}/app#/money`); await page.waitForTimeout(800);
  ok('/app → /app/ (hash kept)', new URL(page.url()).pathname === '/app/' && page.url().endsWith('#/money'), page.url());
  ok('…and the styles load', await page.evaluate(() => [...document.styleSheets].some((s) => /styles\.css/.test(s.href || '') && s.cssRules.length > 100)));
  await page.goto(`${base}/app/display?sample`); await page.waitForTimeout(800);
  ok('/app/display → /app/display/ (query kept)', new URL(page.url()).pathname === '/app/display/' && /sample/.test(page.url()), page.url());
  ok('…and the display draws with its styles', !!(await page.$('.kd-card')) && await page.evaluate(() => getComputedStyle(document.querySelector('.kd-card')).borderRadius !== '0px'));
  await page.goto(`${base}/app/`); await page.waitForTimeout(300);
  ok('/app/ stays as it is', new URL(page.url()).pathname === '/app/');
  await browser.close(); server.close();
  const f = results.filter((x) => !x).length; console.log(`\n${results.length - f}/${results.length} passed`); process.exit(f ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

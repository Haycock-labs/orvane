// 0.101.2 Hivora for Android download: the website (banner, hero, nav, Android tab, android.html) and the app
// (one-off nudge + Install sheet card in Chrome on Android only). Run: node tests/android_download_ui_test.js
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..'); const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
const results = []; const ok = (n, c, d = '') => { results.push(!!c); console.log(`${c ? 'PASS' : 'FAIL'} ${n}${c ? '' : '  -> ' + d}`); };
const APK = 'https://github.com/Haycock-labs/orvane/releases/download/android-test/Hivora.apk';
const UA = { android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  desktop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36' };
async function ctxFor(browser, who) {
  const ctx = await browser.newContext({ viewport: who === 'desktop' ? { width: 1280, height: 800 } : { width: 390, height: 844 }, userAgent: UA[who], serviceWorkers: 'block' });
  await ctx.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem('daymate:consent', JSON.stringify({ analytics: false, at: '2026-12-01T00:00:00Z', v: 1 })); } catch (_) {} });
  return ctx;
}
(async () => {
  await new Promise((r) => server.listen(0, r)); const base = `http://localhost:${server.address().port}/`; const browser = await chromium.launch();
  // ---------- website ----------
  {
    const ctx = await ctxFor(browser, 'android'); const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(base); await page.waitForTimeout(500);
    ok('site: banner across the top says Android app, links to android.html', await page.isVisible('a.apk-banner') && /Hivora for Android is here/.test(await page.textContent('a.apk-banner')) && (await page.getAttribute('a.apk-banner', 'href')) === 'android.html');
    ok('site: hero has Get the Android app', await page.isVisible('a.hero__android'));
    ok('site: on Android the Android tab opens first and shows the download', await page.isVisible('#panel-android .apk-card a[href="android.html"]'));
    ok('site: nav has Android app', (await page.$$('#navLinks a[href="android.html"]')).length === 1);
    await page.click('a.apk-banner'); await page.waitForLoadState('domcontentloaded'); await page.waitForTimeout(300);
    ok('android.html: big Download for Android button → Hivora.apk', (await page.getAttribute('#dlBtn', 'href')) === APK && await page.isVisible('#dlBtn'));
    ok('android.html: on an Android phone no "not on Android" note', !(await page.isVisible('#notAndroid')));
    ok('android.html: install steps + early-access notes', /Download anyway/.test(await page.textContent('main')) && /Turn on phone notifications/.test(await page.textContent('main')));
    ok('site: no page errors', !errs.length, errs.join(' | '));
    await ctx.close();
    const c2 = await ctxFor(browser, 'desktop'); const p2 = await c2.newPage(); await p2.goto(base + 'android.html'); await p2.waitForTimeout(200);
    ok('android.html on a computer: explains to open it on the phone', await p2.isVisible('#notAndroid'));
    await c2.close();
  }
  // ---------- app ----------
  const appCtx = async (who, native = false) => {
    const ctx = await ctxFor(browser, who);
    if (native) await ctx.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { App: { addListener() { return { remove() {} }; }, exitApp() {} } } }; });
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(base + 'app/'); await page.waitForFunction(() => window.DAYMATE);
    await page.evaluate(() => { DAYMATE.Store.setSettings({ onboarded: true, name: 'Luke' }); DAYMATE.Modal.close('m-welcome'); document.querySelector('#splash')?.remove();
      const g = document.getElementById('authGate'); if (g) g.hidden = true; DAYMATE.Account.authResolved = true; DAYMATE.Account.user = { id: 'u1', email: 'a@b.c' }; });
    for (const h of ['#/planner', '#/money', '#/household', '#/home']) { await page.evaluate((h) => { location.hash = h; }, h); await page.waitForTimeout(250); }
    await page.waitForTimeout(1900);
    return { ctx, page, errs };
  };
  {
    const { ctx, page, errs } = await appCtx('android');
    ok('app, Chrome on Android: "Hivora for Android is here" nudge after looking around', await page.isVisible('#installNudge.install-nudge--apk') && (await page.getAttribute('#installNudge a[data-action="apk-nudge-go"]', 'href')) === '../android.html');
    await page.click('#installNudge [data-action="apk-nudge-close"]'); await page.waitForTimeout(200);
    ok('app: Not now hides it for good', !(await page.$('#installNudge')) && await page.evaluate(() => !!localStorage.getItem('hivora:apkNudge')));
    await page.reload(); await page.waitForFunction(() => window.DAYMATE);
    await page.evaluate(() => { const g = document.getElementById('authGate'); if (g) g.hidden = true; DAYMATE.Modal.close('m-welcome'); document.querySelector('#splash')?.remove(); });
    for (const h of ['#/planner', '#/money', '#/household', '#/home']) { await page.evaluate((h) => { location.hash = h; }, h); await page.waitForTimeout(250); }
    await page.waitForTimeout(1900);
    ok('app: …and it doesn’t come back', !(await page.$('#installNudge')));
    await page.evaluate(() => { const b = document.createElement('button'); b.dataset.action = 'install-app'; document.body.appendChild(b); b.click(); }); await page.waitForTimeout(400);
    ok('app: Install sheet on Android starts with Get the Android app', await page.isVisible('#installBody .apk-help a[href="../android.html"]'));
    ok('app (Android Chrome): no page errors', !errs.length, errs.join(' | '));
    await ctx.close();
  }
  {
    const { ctx, page } = await appCtx('iphone');
    ok('app, iPhone: no Android nudge', !(await page.$('#installNudge.install-nudge--apk')));
    await ctx.close();
  }
  {
    const { ctx, page } = await appCtx('android', true);
    ok('app, inside the Android app: no Android nudge (already have it)', !(await page.$('#installNudge')));
    await ctx.close();
  }
  await browser.close(); server.close();
  const f = results.filter((x) => !x).length; console.log(`\n${results.length - f}/${results.length} passed`); process.exit(f ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

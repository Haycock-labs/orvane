// 0.101.0 Android app (Capacitor) behaviour, with a fake window.Capacitor (no Android phone here): the app counts as
// installed, no service worker, no Install / Check for updates, website links open hivora.uk in the browser, the back
// button closes a sheet / goes back / leaves. Also checks the normal web page is unchanged.   Run: node tests/native_ui_test.js
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..', 'app'); const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
const results = []; const ok = (n, c, d = '') => { results.push(!!c); console.log(`${c ? 'PASS' : 'FAIL'} ${n}${c ? '' : '  -> ' + d}`); };

async function boot(browser, native) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  await ctx.addInitScript((native) => {
    try { localStorage.setItem('daymate:consent', JSON.stringify({ analytics: false, at: '2026-12-01T00:00:00Z', v: 1 })); } catch (_) {}
    window.__opened = []; const realOpen = window.open; window.open = (u, t) => { window.__opened.push(u); return null; };
    if (native) {
      window.__exited = 0; window.__back = null;
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android',
        Plugins: { App: { addListener: (ev, fn) => { if (ev === 'backButton') window.__back = fn; return { remove() {} }; }, exitApp: () => { window.__exited++; } } } };
    }
  }, native);
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/`); await page.waitForFunction(() => window.DAYMATE);
  await page.evaluate(() => { DAYMATE.Store.setSettings({ onboarded: true, name: 'Luke' }); DAYMATE.Modal.close('m-welcome'); document.querySelector('#splash')?.remove();
    const st = document.createElement('style'); st.textContent = '#authGate{display:none!important}'; document.head.appendChild(st);
    DAYMATE.Account.authResolved = true; DAYMATE.Account.user = { id: 'u1', email: 'a@b.c' }; });
  await page.waitForTimeout(800);
  return { ctx, page, errs };
}
const go = async (page, h) => { await page.evaluate((h) => { location.hash = h; }, h); await page.waitForTimeout(400); };

(async () => {
  await new Promise((r) => server.listen(0, r)); const browser = await chromium.launch();
  // ---------- inside the Android app ----------
  {
    const { ctx, page, errs } = await boot(browser, true);
    ok('Android: html gets is-native before anything draws', await page.evaluate(() => document.documentElement.classList.contains('is-native')));
    ok('Android: no service worker registered', await page.evaluate(async () => !navigator.serviceWorker || (await navigator.serviceWorker.getRegistrations()).length === 0));
    ok('Android: counts as installed', await page.evaluate(() => DAYMATE.helpers.isStandalone()));
    await go(page, '#/more/help');
    ok('Android: no Install Hivora in Settings › Help; Check for updates is back for the APK (0.104.1, spec change)', (await page.isVisible('[data-action="check-updates"]')) && !(await page.isVisible('[data-action="install-app"]')));
    await go(page, '#/more/privacy');
    const link = await page.$('#view-more a[href^="../privacy.html"], #view-more a[href^="../terms.html"]');
    if (link) { await link.click(); await page.waitForTimeout(200); }
    const opened = await page.evaluate(() => window.__opened);
    ok('Android: a link to the website’s privacy/terms page opens https://hivora.uk/… in the browser', !!link && opened.length === 1 && /^https:\/\/hivora\.uk\/(privacy|terms)\.html/.test(opened[0]), JSON.stringify(opened));
    // back button / edge swipe (0.101.1): never changes page
    await go(page, '#/home'); await go(page, '#/money');
    await page.evaluate(() => DAYMATE.Modal.open('m-task')); await page.waitForTimeout(250);
    await page.evaluate(() => window.__back()); await page.waitForTimeout(300);
    ok('Android back: closes the open sheet first, stays on Money', !(await page.evaluate(() => DAYMATE.Modal.top())) && await page.evaluate(() => location.hash) === '#/money');
    await page.evaluate(() => window.__back()); await page.waitForTimeout(300);
    ok('Android back, nothing open, Orb style: stays on Money (no page change)', (await page.evaluate(() => location.hash)) === '#/money' && (await page.evaluate(() => window.__exited)) === 0);
    // Menu navigation style: back / left-edge swipe opens the menu, then closes it
    await page.evaluate(() => { const b = document.querySelector('[data-action="nav-style"][data-v="menu"]'); if (b) b.click(); else { document.body.classList.add('nav-menu'); } });
    await go(page, '#/more/navigation'); await page.evaluate(() => { const b = document.querySelector('[data-action="nav-style"][data-v="menu"]'); if (b) b.click(); }); await go(page, '#/money');
    await page.evaluate(() => window.__back()); await page.waitForTimeout(300);
    ok('Android back, Menu style: opens the menu, stays on Money', await page.evaluate(() => document.body.classList.contains('navdrawer-open')) && (await page.evaluate(() => location.hash)) === '#/money');
    await page.evaluate(() => window.__back()); await page.waitForTimeout(300);
    ok('Android back again: closes the menu', !(await page.evaluate(() => document.body.classList.contains('navdrawer-open'))) && (await page.evaluate(() => location.hash)) === '#/money');
    // notifications say "coming soon", not "this browser"
    await page.evaluate(() => { const b = document.createElement('button'); b.dataset.action = 'open-notify-prefs'; document.body.appendChild(b); b.click(); }); await page.waitForTimeout(700);
    const np = await page.evaluate(() => (document.querySelector('#notifyBody') || document.body).textContent);
    ok('Android without the notifications part (old build): says update the app, not "this browser"', /Update the Android app/.test(np) && !/This browser can/.test(np), np.slice(0, 200));   // 0.102.0 wording
    ok('Android: no page errors', !errs.length, errs.join(' | '));
    await ctx.close();
  }
  // ---------- the normal website: nothing changes ----------
  {
    const { ctx, page, errs } = await boot(browser, false);
    ok('web: no is-native', !(await page.evaluate(() => document.documentElement.classList.contains('is-native'))));
    await go(page, '#/more/help');
    ok('web: Check for updates still there', await page.isVisible('[data-action="check-updates"]'));
    await go(page, '#/more/privacy');
    const link = await page.$('#view-more a[href^="../privacy.html"], #view-more a[href^="../terms.html"]');
    ok('web: website links are left alone (normal links)', !!link && await page.evaluate(() => window.__opened.length === 0) && /\.\.\/(privacy|terms)\.html/.test(await link.getAttribute('href')));
    ok('web: no page errors', !errs.length, errs.join(' | '));
    await ctx.close();
  }
  await browser.close(); server.close();
  const f = results.filter((x) => !x).length; console.log(`\n${results.length - f}/${results.length} passed`); process.exit(f ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

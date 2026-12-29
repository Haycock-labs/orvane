// 0.103.0 Google Play prep, inside a pretend Android app (fake Capacitor): Premium only through Google Play (never the
// website's checkout), store prices, no double charge, web buyers see "Billed through hivora.uk" with no link,
// App Links, email links to hivora.uk/app/, no Apple Maps. Run: node tests/play_prep_ui_test.js
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..', 'app'); const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
let GOOGLE_KEY = '';
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
  if (f.endsWith(path.join('js', 'config.js'))) return res.end(fs.readFileSync(f, 'utf8').replace('requireLogin: true', 'requireLogin: false').replace(/webPublicKey: '[^']*'/, "webPublicKey: 'rcb_test_key'").replace("nativeApiKeyGoogle: ''", `nativeApiKeyGoogle: '${GOOGLE_KEY}'`));
  fs.createReadStream(f).pipe(res); });
const results = []; const ok = (n, c, d = '') => { results.push(!!c); console.log(`${c ? 'PASS' : 'FAIL'} ${n}${c ? '' : '  -> ' + d}`); };
const FREE = { plan: 'free', status: 'active', current_period_end: null, source: 'default', will_renew: null, store: null };
const WEB_PREMIUM = { plan: 'premium', status: 'active', current_period_end: '2027-02-01T00:00:00Z', source: 'revenuecat', will_renew: true, store: 'stripe' };
const PLAY_PREMIUM = { ...WEB_PREMIUM, store: 'play_store' };

async function start(browser, base, { launchUrl = '' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 400, height: 860 } });
  const cdn = []; await ctx.route(/^https?:\/\/(?!localhost)/, (r) => { cdn.push(r.request().url()); r.abort(); });
  await ctx.addInitScript((launchUrl) => {
    try { localStorage.setItem('daymate:consent', JSON.stringify({ analytics: false, at: '2026-12-01T00:00:00Z', v: 1 })); } catch (_) {}
    const L = {}; const on = (ev, fn) => { (L[ev] = L[ev] || []).push(fn); return Promise.resolve({ remove() {} }); };
    const rc = window.__rc = [];
    window.__appL = L;
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {
      App: { addListener: on, exitApp() {}, getLaunchUrl: async () => (launchUrl ? { url: launchUrl } : undefined) },
      Purchases: {
        configure: async (o) => { rc.push('configure:' + o.appUserID + ':' + o.apiKey); },
        logIn: async (o) => { rc.push('logIn:' + o.appUserID); },
        getOfferings: async () => ({ current: { monthly: { identifier: '$rc_monthly', product: { priceString: '€3.49' } }, annual: { identifier: '$rc_annual', product: { priceString: '€27.99' } }, availablePackages: [] } }),
        purchasePackage: async ({ aPackage }) => { rc.push('purchase:' + aPackage.identifier); },
        restorePurchases: async () => { rc.push('restore'); return {}; },
      },
    } };
  }, launchUrl);
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(base); await page.waitForFunction(() => window.DAYMATE);
  await page.evaluate(() => { DAYMATE.Store.setSettings({ onboarded: true, name: 'Luke' }); DAYMATE.Modal.close('m-welcome'); document.querySelector('#splash')?.remove(); const g = document.getElementById('authGate'); if (g) g.hidden = true; });
  return { ctx, page, errs, cdn };
}
const server_ = (page, row) => page.evaluate(async (row) => {
  const { session } = await import('./js/session.js');
  const S = window.__srv = { row, calls: [] };
  session.client = {
    from: () => ({ select() { return this; }, eq() { return this; }, maybeSingle: () => Promise.resolve({ data: S.row, error: null }), then(res) { return Promise.resolve({ data: [], error: null }).then(res); } }),
    functions: { invoke: async (name, { body }) => { S.calls.push([name, body && body.action]); return { data: { ok: true, plan: S.row.plan }, error: null }; } },
    rpc: async () => ({ data: null, error: null }),
  };
  session.user = { id: 'u-111', email: 'a@b.c' }; DAYMATE.Account.set({ configured: true, user: { id: 'u-111', email: 'a@b.c' }, authResolved: true });
  DAYMATE.Account.set({ entitlement: { plan: 'free', status: 'active', currentPeriodEnd: null, source: 'default', willRenew: null, store: null } });
}, row);
const openPaywall = async (page) => { await page.evaluate(() => DAYMATE.views.openPremium('')); await page.waitForTimeout(500); };

(async () => {
  await new Promise((r) => server.listen(0, r)); const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();

  /* A. Android app, Google key not set yet: never the website's card checkout */
  { GOOGLE_KEY = '';
    const { ctx, page, errs, cdn } = await start(browser, base); await server_(page, FREE); await openPaywall(page);
    const btn = await page.evaluate(() => { const b = document.querySelector('#premiumActions .btn--gold'); return b && { dis: b.disabled, t: b.textContent }; });
    ok('A no Google key: "open soon", even though the website checkout is set up', btn && btn.dis && /open soon/.test(btn.t), JSON.stringify(btn));
    ok('A the website payment library is never loaded in the app', !cdn.some((u) => /purchases-js/.test(u)));
    ok('A terms talk about Google Play, not the website refund', /Google Play account/.test(await page.textContent('#m-premium')) && !/Bought on the web/.test(await page.textContent('#m-premium')));
    ok('A email links from the app go to hivora.uk/app/', await page.evaluate(async () => (await import('./js/supabase.js')).redirectUrl() === 'https://hivora.uk/app/'));
    ok('A no page errors', !errs.length, errs.join(' | '));
    await ctx.close(); }

  /* B. Key set: Google Play purchase with Play's prices; no double charge */
  { GOOGLE_KEY = 'goog_test123';
    const { ctx, page, errs, cdn } = await start(browser, base); await server_(page, FREE); await openPaywall(page);
    const t = await page.textContent('#m-premium');
    ok('B prices come from Google Play', /€3\.49/.test(t) && /€27\.99/.test(t), t.slice(0, 300));
    await page.click('[data-plan="monthly"]'); await page.waitForTimeout(200);
    await page.evaluate(() => { window.__srv.row = { plan: 'premium', status: 'active', current_period_end: '2027-02-01T00:00:00Z', source: 'revenuecat', will_renew: true, store: 'stripe' }; });   // bought on the website meanwhile
    await page.click('[data-action="upgrade-premium"]'); await page.waitForTimeout(800);
    let rc = await page.evaluate(() => window.__rc);
    ok('B already Premium on the server: no purchase, says so', !rc.some((x) => x.startsWith('purchase')) && /already have Premium/.test(await page.textContent('#toasts')), JSON.stringify(rc));
    await page.evaluate(() => { window.__srv.row = { plan: 'free', status: 'active', current_period_end: null, source: 'default', will_renew: null, store: null }; DAYMATE.Account.set({ entitlement: { plan: 'free', status: 'active', currentPeriodEnd: null, source: 'default', willRenew: null, store: null } }); });
    await page.evaluate(() => DAYMATE.Modal.close('m-premium')); await openPaywall(page); await page.click('[data-plan="monthly"]'); await page.waitForTimeout(200);
    await page.click('[data-action="upgrade-premium"]'); await page.waitForTimeout(800);
    rc = await page.evaluate(() => window.__rc);
    ok('B Free: buys through Google Play with the account id', rc.includes('configure:u-111:goog_test123') && rc.includes('purchase:$rc_monthly') && !cdn.some((u) => /purchases-js/.test(u)), JSON.stringify(rc));
    ok('B server asked to confirm', await page.evaluate(() => window.__srv.calls.some((c) => c[0] === 'revenuecat' && c[1] === 'refresh')));
    ok('B no page errors', !errs.length, errs.join(' | '));
    await ctx.close(); }

  /* C. Premium bought on the website, then the Android app: no manage link */
  { GOOGLE_KEY = 'goog_test123';
    const { ctx, page, errs } = await start(browser, base); await server_(page, WEB_PREMIUM);
    await page.evaluate(() => DAYMATE.Account.set({ entitlement: { plan: 'premium', status: 'active', currentPeriodEnd: '2027-02-01T00:00:00Z', source: 'revenuecat', willRenew: true, store: 'stripe' } }));
    await openPaywall(page);
    const a = await page.textContent('#premiumActions');
    ok('C web buyer: "Billed through hivora.uk", no Manage button, no link', /Billed through hivora\.uk/.test(a) && !(await page.$('[data-action="manage-subscription"]')) && !(await page.$('#premiumActions a')), a);
    await page.evaluate(() => DAYMATE.Account.set({ entitlement: { plan: 'premium', status: 'active', currentPeriodEnd: '2027-02-01T00:00:00Z', source: 'revenuecat', willRenew: true, store: 'play_store' } }));
    await page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });
    await page.waitForTimeout(200); await page.evaluate(() => DAYMATE.Modal.close('m-premium')); await openPaywall(page);
    await page.click('[data-action="manage-subscription"]'); await page.waitForTimeout(200);
    ok('C Play buyer: Manage opens Google Play subscriptions for Hivora', (await page.evaluate(() => window.__opened[0])) === 'https://play.google.com/store/account/subscriptions?package=uk.hivora.app');
    ok('C no page errors', !errs.length, errs.join(' | '));
    await ctx.close(); }

  /* D. App Links + Apple Maps */
  { const { ctx, page, errs } = await start(browser, base);
    await page.evaluate(() => (window.__appL.appUrlOpen || []).forEach((f) => f({ url: 'https://hivora.uk/app/#/money' }))); await page.waitForTimeout(200);
    ok('D a hivora.uk/app/#/money link opens Money in the app', (await page.evaluate(() => location.hash)) === '#/money');
    await page.evaluate(() => (window.__appL.appUrlOpen || []).forEach((f) => f({ url: 'https://evil.example/app/#/more' }))); await page.waitForTimeout(200);
    ok('D links to other sites are ignored', (await page.evaluate(() => location.hash)) === '#/money');
    const shown = await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = '<a href="https://maps.apple.com/?daddr=x">Apple</a><a href="https://www.google.com/maps/dir/?api=1&destination=x">Google</a>'; document.body.appendChild(d); const r = [...d.querySelectorAll('a')].map((a) => getComputedStyle(a).display !== 'none'); d.remove(); return r; });
    ok('D Apple Maps hidden in the Android app, Google Maps shown', shown[0] === false && shown[1] === true, JSON.stringify(shown));
    ok('D no page errors', !errs.length, errs.join(' | '));
    await ctx.close(); }

  /* E. Cold start from an email sign-in link: restarts once with the link, no loop */
  { const link = 'https://hivora.uk/app/?token_hash=abcdef123456&type=email';
    const { ctx, page, errs } = await start(browser, base, { launchUrl: link });
    await page.waitForTimeout(1500);
    const st = await page.evaluate(() => ({ search: location.search, done: sessionStorage.getItem('hivora:appLinkDone') }));
    ok('E launched by an email link: the app restarted with the link once', st.done === link, JSON.stringify(st));
    const n = await page.evaluate(() => performance.getEntriesByType('navigation').length);
    await page.waitForTimeout(1200);
    ok('E and it doesn’t keep restarting', (await page.evaluate(() => sessionStorage.getItem('hivora:appLinkDone'))) === link && n === 1);
    ok('E no page errors', !errs.length, errs.join(' | '));
    await ctx.close(); }

  await browser.close(); server.close();
  const f = results.filter((x) => !x).length; console.log(`\n${results.length - f}/${results.length} passed`); process.exit(f ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

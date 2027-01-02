/* 0.111.0 Effects: lists settle in when a screen opens, a spark when something is ticked off, Money's big number counts up
   (ending on exactly the figure money.js wrote), spending bars grow in. On for everyone, Settings › Appearance › Effects turns
   them off (kept after a reload), Reduce motion always turns them off, and automated browsers keep them off unless a test asks.
   Run: node tests/effects_ui_test.js   (fixed date Fri 18 Dec 2026, 10:00) */
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..', 'app');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('nf'); } res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
const results = []; const ok = (n, c, d = '') => { results.push(c); console.log(`${c ? 'PASS' : 'FAIL'} ${n}${c ? '' : '  -> ' + String(d).slice(0, 400)}`); };

async function boot(browser, { fx = true, reduced = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block', reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await ctx.addInitScript((fx) => { const Base = window.Date, off = new Base('2026-12-18T10:00:00').getTime() - Base.now();
    class D extends Base { constructor(...a) { if (a.length) super(...a); else super(Base.now() + off); } static now() { return Base.now() + off; } } D.__orvaneFrozen = true; window.Date = D;
    try { localStorage.setItem('daymate:consent', JSON.stringify({ analytics: false, at: '2026-12-01T00:00:00Z', v: 1 })); if (fx) localStorage.setItem('hivora:effectsInTests', '1'); } catch (_) {} }, fx);
  await ctx.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'warning' && /hook failed/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://localhost:${server.address().port}/`); await page.waitForFunction(() => window.DAYMATE);
  await seed(page);
  return { ctx, page, errors };
}
async function seed(page) {
  await page.evaluate(() => { DAYMATE.Store.setSettings({ name: 'Luke', onboarded: true }); const st = document.createElement('style'); st.textContent = '#authGate{display:none!important}'; document.head.appendChild(st); DAYMATE.Modal.close('m-welcome');
    DAYMATE.Account.set({ user: { id: 'u1', email: 'a@b.c' }, entitlement: { plan: 'premium', status: 'active', currentPeriodEnd: null, source: 'lifetime', willRenew: false } });
    const S = DAYMATE.Store;
    if (!S.state.tasks.length) {
      ['Pack PE kit', 'Pay the water bill', 'Book the MOT', 'Call Grandma'].forEach((title) => S.add('tasks', { title, priority: 'medium', category: 'personal', repeat: '', date: '2026-12-18', time: '', completed: false, completedOn: '', completedAt: '' }));
      S.add('household', { kind: 'income', title: 'Wages', text: '', pence: 150000, freq: 'monthly', date: '2026-12-01' });
      S.add('household', { kind: 'budget', title: 'food', text: '', pence: 30000 });
      S.add('household', { kind: 'spend', title: 'Aldi', text: '', cat: 'food', pence: 12345, date: '2026-12-05' });
    } });
  await page.waitForTimeout(300);
}
const nav = (page, h) => page.evaluate((h) => { location.hash = h; }, h);
const fxRows = (page) => page.evaluate(() => document.querySelectorAll('.view:not([hidden]) .fx-in').length);
const heroTxt = (page) => page.evaluate(() => (document.querySelector('#view-money .mn-hero__big') || {}).textContent || '');

(async () => {
  await new Promise((r) => server.listen(0, r));
  const browser = await chromium.launch();

  // 1. Automated browsers: off unless a test asks (so every other screen test reads final numbers at once)
  { const { ctx, page, errors } = await boot(browser, { fx: false });
    ok('automated browser without the test flag: effects off (no data-fx)', !(await page.evaluate(() => document.documentElement.dataset.fx)));
    await nav(page, '#/planner'); await page.waitForTimeout(60);
    ok('…and nothing animates', (await fxRows(page)) === 0);
    await nav(page, '#/money'); await page.waitForTimeout(450);
    const base = await heroTxt(page);
    ok('…and Money shows its figure straight away (£1,376.55)', base === '£1,376.55', base);
    ok('no page errors (effects off)', errors.length === 0, errors.join(' | '));
    await ctx.close(); }

  // 2. Effects on
  { const { ctx, page, errors } = await boot(browser);
    ok('effects on: <html data-fx="on"> from before first paint', (await page.evaluate(() => document.documentElement.dataset.fx)) === 'on');
    await nav(page, '#/planner'); await page.waitForTimeout(40);
    const n = await fxRows(page);
    ok('opening Planner: the visible rows settle in, one after another', n >= 3, n);
    const delays = await page.evaluate(() => [...document.querySelectorAll('.view:not([hidden]) .fx-in')].slice(0, 3).map((e) => e.style.getPropertyValue('--fx-d')));
    ok('…staggered (0ms, 55ms, 110ms)', delays.join() === '0ms,55ms,110ms', delays.join());
    await page.waitForTimeout(1200);
    ok('…and once played the rows are left alone (no fx-in left, fully visible)', (await fxRows(page)) === 0 && (await page.evaluate(() => [...document.querySelectorAll('#view-planner .pl-row')].every((e) => getComputedStyle(e).opacity === '1'))));
    // a later refresh of the same screen (e.g. a sync) does not replay
    await page.evaluate(() => DAYMATE.Store.add('tasks', { title: 'New from sync', priority: 'medium', category: 'personal', repeat: '', date: '2026-12-18', time: '', completed: false, completedOn: '', completedAt: '' }));
    await page.waitForTimeout(60);
    ok('a refresh of the same screen (new item synced in) doesn’t replay the animation', (await fxRows(page)) === 0);

    // Spark on tick
    await nav(page, '#/home'); await page.waitForTimeout(900);
    const tick = page.locator('#view-home [data-action="toggle-task"][aria-checked="false"]').first();
    await tick.click(); await page.waitForTimeout(80);
    ok('ticking a task off: a spark bursts from the tick (8 lines)', (await page.evaluate(() => document.querySelectorAll('.fx-sparks i').length)) === 8);
    await page.waitForTimeout(800);
    ok('…and it cleans up after itself', (await page.evaluate(() => document.querySelectorAll('.fx-sparks').length)) === 0);
    await page.locator('#view-home [data-action="toggle-task"][aria-checked="true"]').first().click(); await page.waitForTimeout(80);
    ok('unticking: no spark', (await page.evaluate(() => document.querySelectorAll('.fx-sparks').length)) === 0);
    const planTick = page.locator('#view-planner [data-action="planner-toggle"][aria-checked="false"]');
    await nav(page, '#/planner'); await page.waitForTimeout(900); await planTick.first().click(); await page.waitForTimeout(80);
    ok('ticking in the Planner sparks too', (await page.evaluate(() => document.querySelectorAll('.fx-sparks').length)) === 1);
    await page.waitForTimeout(800);

    // Count up
    await nav(page, '#/money'); await page.waitForTimeout(250);
    const mid = await heroTxt(page);
    const label = await page.evaluate(() => document.querySelector('#view-money .mn-hero__big').getAttribute('aria-label'));
    ok('opening Money: the big number is counting up (a smaller £ figure, same format)', /^£[\d,]+\.\d\d$/.test(mid) && mid !== '£1,376.55', mid);
    ok('…screen readers get the real figure while it counts', label === '£1,376.55', label);
    await page.waitForTimeout(1100);
    ok('…and it ends on exactly the figure Money worked out (£1,376.55)', (await heroTxt(page)) === '£1,376.55', await heroTxt(page));
    ok('…with the label removed afterwards', !(await page.evaluate(() => document.querySelector('#view-money .mn-hero__big').hasAttribute('aria-label'))));
    await page.click('#view-money [data-action="mn-tab"][data-tab="expenses"]'); await page.waitForTimeout(200);
    if (await page.$('#view-money [data-action="mn-tab"][data-tab="budget"]')) { await page.click('#view-money [data-action="mn-tab"][data-tab="budget"]'); }
    await page.waitForTimeout(40);
    const grow = await page.evaluate(() => document.querySelectorAll('#view-money .mn-bar > i.fx-grow').length);
    ok('Expenses › Categories: the spending bars grow in', grow >= 1, grow);
    await page.waitForTimeout(1300);
    ok('…and are left at their real width afterwards', (await page.evaluate(() => document.querySelectorAll('#view-money .fx-grow').length)) === 0);
    ok('no page errors (effects on)', errors.length === 0, errors.join(' | '));

    // Settings switch
    await nav(page, '#/more/appearance'); await page.waitForTimeout(500);
    const sw = page.locator('[data-action="look-effects"]');
    ok('Settings › Appearance has an Effects switch, on', (await sw.count()) === 1 && (await sw.getAttribute('aria-checked')) === 'true');
    ok('…that mentions Reduce motion', /Reduce motion/.test(await sw.textContent()));
    const rep0 = await page.textContent('#fxReport');
    ok('0.111.1: Try effects shows a readout of what this device sees', /switch on · motion ok · fx on · styles ok · started · \d+ screens, \d+ rows, \d+ sparks, \d+ counts/.test(rep0), rep0);
    await page.click('[data-action="look-effects-test"]'); await page.waitForTimeout(80);
    ok('…tapping it sparks (8 lines) and updates the readout', (await page.evaluate(() => document.querySelectorAll('.fx-sparks i').length)) === 8 && (await page.textContent('#fxReport')) !== rep0, await page.textContent('#fxReport'));
    await page.waitForTimeout(700);
    await sw.click(); await page.waitForTimeout(200);
    ok('turning it off: switch off, data-fx gone, saved on this device', (await page.locator('[data-action="look-effects"]').getAttribute('aria-checked')) === 'false' && !(await page.evaluate(() => document.documentElement.dataset.fx)) && (await page.evaluate(() => localStorage.getItem('hivora:effects'))) === 'off');
    await page.reload(); await page.waitForFunction(() => window.DAYMATE); await seed(page);
    ok('…still off after a reload (before first paint too)', !(await page.evaluate(() => document.documentElement.dataset.fx)));
    await nav(page, '#/planner'); await page.waitForTimeout(40);
    ok('…and nothing animates any more', (await fxRows(page)) === 0);
    await nav(page, '#/money'); await page.waitForTimeout(250);
    ok('…Money shows its figure straight away', (await heroTxt(page)) === '£1,376.55', await heroTxt(page));
    await nav(page, '#/more/appearance'); await page.waitForTimeout(500);
    await page.click('[data-action="look-effects"]'); await page.waitForTimeout(200);
    ok('turning it back on works', (await page.evaluate(() => document.documentElement.dataset.fx)) === 'on' && (await page.evaluate(() => localStorage.getItem('hivora:effects'))) === 'on');
    ok('no page errors (Settings)', errors.length === 0, errors.join(' | '));
    await ctx.close(); }

  // 3. Reduce motion always wins
  { const { ctx, page, errors } = await boot(browser, { reduced: true });
    await nav(page, '#/planner'); await page.waitForTimeout(40);
    ok('Reduce motion: rows don’t animate', (await fxRows(page)) === 0);
    await nav(page, '#/home'); await page.waitForTimeout(600);
    await page.locator('#view-home [data-action="toggle-task"][aria-checked="false"]').first().click(); await page.waitForTimeout(80);
    ok('Reduce motion: no spark', (await page.evaluate(() => document.querySelectorAll('.fx-sparks').length)) === 0);
    await nav(page, '#/money'); await page.waitForTimeout(250);
    ok('Reduce motion: Money shows its figure straight away', (await heroTxt(page)) === '£1,376.55', await heroTxt(page));
    ok('no page errors (reduce motion)', errors.length === 0, errors.join(' | '));
    await ctx.close(); }

  await browser.close(); server.close();
  const f = results.filter((x) => !x).length; console.log(`\n${results.length - f}/${results.length} passed`); process.exit(f ? 1 : 0);
})();

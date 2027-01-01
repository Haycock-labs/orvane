/* 0.104.0 Kitchen display pages (0.108.0: Meals page; Chores shows the week, stars moved to Kids): tabs, a month calendar with a
   day panel and "Add to this day", chores this week + big star charts, kitchen stock − / + with "Add to the shopping
   list?" at 0, "+N more" on Today's shopping, and back to Today after 2 minutes untouched. Sample data (no account).
   Run: node tests/display_pages_ui_test.js   Screenshots: SHOTS=/tmp/kd node tests/display_pages_ui_test.js */
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ttf': 'font/ttf' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
const results = []; const ok = (n, c, d = '') => { results.push(!!c); console.log(`${c ? 'PASS' : 'FAIL'} ${n}${c ? '' : '  -> ' + d}`); };
const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const fit = (page) => page.evaluate(() => {
  const bad = []; const vh = document.documentElement.scrollHeight > innerHeight + 2 ? Infinity : innerHeight;
  document.querySelectorAll('.kd-card').forEach((c) => { if (!c.querySelector('.kd-scroll') && c.scrollHeight > c.clientHeight + 2) bad.push(c.className + ' overflows'); const r = c.getBoundingClientRect(); if (r.right > innerWidth + 1 || r.bottom > vh + 1) bad.push(c.className + ' off screen'); });
  const t = document.querySelector('#kdTabs').getBoundingClientRect(); if (t.bottom > innerHeight + 1 || t.right > innerWidth + 1) bad.push('tabs off screen');
  return { bad, scrolls: document.documentElement.scrollHeight > innerHeight + 2 };
});
(async () => {
  await new Promise((r) => server.listen(0, r)); const base = `http://localhost:${server.address().port}/app/display/`;
  const browser = await chromium.launch();
  const open = async (q = '', w = 1280, h = 800) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' }); const page = await ctx.newPage();
    const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`${base}?sample&day&at=10:02${q}`); await page.waitForSelector('#kdTabs .kd-tab'); await page.waitForTimeout(250);
    return { ctx, page, errors };
  };
  const { ctx, page, errors } = await open('&theme=day');
  ok('tabs (Kids because there are kids), Today picked', (await page.$$eval('.kd-tab', (b) => b.map((x) => x.dataset.page).join(','))) === 'today,cal,meals,chores,kids,shop' && (await page.getAttribute('.kd-tab[data-page="today"]', 'aria-pressed')) === 'true');
  ok('tabs count chores, kids’ jobs (on Kids) and shopping left', /3/.test(await page.textContent('.kd-tab[data-page="chores"]')) && /3/.test(await page.textContent('.kd-tab[data-page="kids"]')) && /5/.test(await page.textContent('.kd-tab[data-page="shop"]')));
  ok('Today still has the three columns', (await page.$$('#kdGrid .kd-card--meals, #kdGrid .kd-card--chores, #kdGrid .kd-card--shop')).length === 3);

  // Calendar (dates worked out from the page's own clock: run-all freezes it at 2 December)
  const D = (n) => page.evaluate((n) => { const t = new Date(); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; }, n);
  const monthName = (n) => page.evaluate((n) => { const t = new Date(); t.setDate(1); t.setMonth(t.getMonth() + n); return t.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }); }, n);
  const showDay = async (d) => { for (let k = 0; k < 3 && !(await page.$(`[data-cal-day="${d}"]`)); k++) { await page.click('[data-cal-move="1"]'); await page.waitForTimeout(80); } await page.click(`[data-cal-day="${d}"]`); await page.waitForTimeout(100); };
  const today = await D(0);
  await page.click('.kd-tab[data-page="cal"]'); await page.waitForTimeout(150);
  ok('Calendar: this month, whole weeks, today ringed and picked', (await page.textContent('.kd-cal__month')).trim() === await monthName(0) && (await page.$$('.kd-day')).length % 7 === 0
    && (await page.getAttribute('.kd-day.is-today', 'data-cal-day')) === today && (await page.getAttribute('.kd-day.is-sel', 'data-cal-day')) === today && /Today/.test(await page.textContent('.kd-card--dayp h2')));
  ok('Calendar: events on their days, the day panel lists today with times', /Dentist/.test(await page.textContent(`[data-cal-day="${today}"]`)) && /2:00pm/.test(await page.textContent('.kd-dayp')));
  ok('the clock gets smaller on other pages', (await page.$eval('.kd-clock__hm', (e) => parseFloat(getComputedStyle(e).fontSize))) < 70);
  await page.click('[data-cal-move="1"]'); await page.waitForTimeout(100);
  ok('next month, with a Today button', (await page.textContent('.kd-cal__month')).trim() === await monthName(1) && !!(await page.$('[data-cal-today]')));
  ok('weekly Swimming repeats every week of next month', (await page.$$eval('.kd-day', (c) => c.filter((x) => /Swimming/.test(x.textContent)).length)) >= 4);
  await page.click('[data-cal-today]'); await page.waitForTimeout(100);
  const d9 = await D(9); await showDay(d9);
  ok('tap a date: its day shows', (await page.getAttribute('.kd-day.is-sel', 'data-cal-day')) === d9 && /Renew car tax/.test(await page.textContent('.kd-card--dayp')));
  await page.click('.kd-dayp__add'); await page.waitForTimeout(150);
  ok('Add to this day: the sheet says the date (no day chips)', /^On \w+day \d+ \w+$/.test((await page.textContent('#kdSheet .kd-sheet__on')).trim()) && !(await page.$('#kdSheet [data-day]')));
  await page.fill('#kdAddTitle', 'Sam’s party'); await page.fill('#kdAddTime', '15:00'); await page.click('#kdSheet .kd-go'); await page.waitForTimeout(200);
  ok('…added on that day', (await page.$eval('#kdSheet', (e) => e.hidden)) && /Sam’s party/.test(await page.textContent(`[data-cal-day="${d9}"]`)) && /3:00pm/.test(await page.textContent('.kd-dayp')));
  await page.click('[data-cal-today]'); await page.waitForTimeout(100);
  ok('Today button: back to this month and today', (await page.textContent('.kd-cal__month')).trim() === await monthName(0) && /Today/.test(await page.textContent('.kd-card--dayp h2')));
  const y1 = await D(-1);
  if (await page.$(`[data-cal-day="${y1}"]`)) { await page.click(`[data-cal-day="${y1}"]`); await page.waitForTimeout(100); }
  else { await page.click('[data-cal-move="-1"]'); await page.waitForTimeout(80); await page.click(`[data-cal-day="${y1}"]`); await page.waitForTimeout(100); }
  ok('a past day has no Add button', /Yesterday/.test(await page.textContent('.kd-card--dayp h2')) && !(await page.$('.kd-dayp__add')));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'page-cal.png') });

  // 0.107.1 Chores: today's chores + the week ahead; no star charts here (they're on the Kids page)
  await page.click('.kd-tab[data-page="chores"]'); await page.waitForTimeout(150);
  ok('Chores: today’s chores, the week ahead day by day, no stars', (await page.$$('.kd-grid--chores [data-chore]')).length === 4 && (await page.$$('.kd-wk__day')).length === 6 && /Tomorrow/.test(await page.textContent('.kd-wk__day')) && /Walk the dog/.test(await page.textContent('.kd-wk__day')) && !(await page.$('.kd-grid--chores .kd-lh, .kd-grid--chores [data-star]')));
  ok('…repeats show on each day (dog walk daily), one-offs once, with pictures', (await page.$$eval('.kd-wk__list li', (l) => l.filter((x) => /Walk the dog/.test(x.textContent)).length)) === 6 && (await page.$$eval('.kd-wk__list li', (l) => l.filter((x) => /Iron school uniform/.test(x.textContent)).length)) === 1 && /🐕/.test(await page.textContent('.kd-wk__list')));
  await page.click('.kd-grid--chores [data-chore="c3"]'); await page.waitForTimeout(100);
  ok('ticking a chore works here too', (await page.getAttribute('[data-chore="c3"]', 'aria-pressed')) === 'true');
  // 0.107.1 Meals: the week's plan, today first
  await page.click('.kd-tab[data-page="meals"]'); await page.waitForTimeout(150);
  ok('Meals: 7 days × breakfast/lunch/tea, today marked, gaps shown as —', (await page.$$('.kd-mw__row--head .kd-mw__day')).length === 7 && /Today/.test(await page.textContent('.kd-mw__day.is-today')) && (await page.$$('.kd-mw__cell')).length === 21 && /Spag bol/.test(await page.textContent('.kd-mw')) && /Pizza night/.test(await page.textContent('.kd-mw')) && (await page.$$('.kd-mw__cell.is-empty')).length === 10);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'page-meals.png') });
  await page.evaluate(() => { window.HivoraDisplay.data.mealPlan = []; window.HivoraDisplay.render(); });
  ok('Meals with nothing planned says to tap a box', /Tap a box to plan a meal/.test(await page.textContent('.kd-grid--meals')));
  // 0.110.0 plan meals on the display
  const cell = (day, slot) => `.kd-mw__cell[data-meal-day="${day}"][data-meal-slot="${slot}"]`;
  const d0 = await page.evaluate(() => document.querySelector('.kd-mw__cell').dataset.mealDay);
  const d2 = await page.$$eval('.kd-mw__row--head .kd-mw__day', () => document.querySelectorAll('.kd-mw__cell[data-meal-slot="dinner"]')[2].dataset.mealDay);
  await page.click(cell(d2, 'dinner')); await page.waitForTimeout(150);
  ok('tap an empty box: "Tea · <day>" sheet with a box, ideas, no Clear', /^Tea · /.test(await page.textContent('#kdSheetH')) && (await page.inputValue('#kdMealName')) === '' && /Chilli/.test(await page.textContent('#kdSheet [aria-label="Meal ideas"]')) && !(await page.$('[data-meal-clear]')));
  await page.click('#kdSheet [data-meal-idea="Chilli"]'); await page.waitForTimeout(200);
  ok('tap an idea: saved straight away, sheet closes, box shows it', (await page.$eval('#kdSheet', (e) => e.hidden)) && /Chilli/.test(await page.textContent(cell(d2, 'dinner'))));
  await page.click(cell(d0, 'breakfast')); await page.waitForTimeout(150);
  await page.click('#kdSheet .kd-go'); await page.waitForTimeout(100);
  ok('Save with nothing typed asks for a meal', /Type a meal/.test(await page.textContent('.kd-sheet__msg')));
  await page.fill('#kdMealName', '  Boiled   eggs '); await page.click('#kdSheet .kd-go'); await page.waitForTimeout(200);
  ok('type + Save: today’s breakfast set (and Today’s meals card too)', /Boiled eggs/.test(await page.textContent(cell(d0, 'breakfast'))) && (await page.evaluate(() => window.HivoraDisplay.data.meals.breakfast.title)) === 'Boiled eggs');
  await page.click(cell(d2, 'dinner')); await page.waitForTimeout(150);
  ok('tap a planned box: it’s filled in, Chilli not repeated in the ideas, Clear shown', (await page.inputValue('#kdMealName')) === 'Chilli' && !(await page.$('#kdSheet [data-meal-idea="Chilli"]')) && !!(await page.$('[data-meal-clear]')));
  await page.fill('#kdMealName', 'Veggie chilli'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  ok('change it: one meal in the box, not two', /Veggie chilli/.test(await page.textContent(cell(d2, 'dinner'))) && (await page.evaluate((d) => window.HivoraDisplay.data.mealPlan.filter((m) => m.date === d && m.slot === 'dinner').length, d2)) === 1);
  await page.click(cell(d2, 'dinner')); await page.waitForTimeout(150); await page.click('[data-meal-clear]'); await page.waitForTimeout(200);
  ok('Clear takes it off', (await page.$eval(cell(d2, 'dinner'), (e) => e.classList.contains('is-empty'))) && (await page.evaluate(() => document.activeElement && document.activeElement.dataset.mealSlot)) === 'dinner');
  await page.click(cell(d0, 'lunch')); await page.waitForTimeout(150); await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  ok('Escape closes without saving', (await page.$eval('#kdSheet', (e) => e.hidden)) && (await page.$eval(cell(d0, 'lunch'), (e) => e.classList.contains('is-empty'))));
  await page.click('.kd-tab[data-page="chores"]'); await page.waitForTimeout(150);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'page-chores.png') });

  // Shopping & kitchen
  await page.click('.kd-tab[data-page="shop"]'); await page.waitForTimeout(150);
  ok('Shopping & kitchen: the list and the kitchen side by side', !!(await page.$('.kd-grid--shop .kd-card--shop')) && !!(await page.$('.kd-grid--shop .kd-card--stock')));
  ok('stock by aisle, run out last, flags', (await page.$$eval('.kd-stock .kd-stock__name', (r) => r.map((x) => x.lastChild && x.childNodes[1].textContent).join(','))) === 'Eggs,Milk,Bread,Baked beans,Pasta,Orange juice'
    && /Last one/.test(await page.textContent('.kd-stock:nth-child(2)')) && /Out/.test(await page.textContent('.kd-stock.is-out')), await page.$$eval('.kd-stock .kd-stock__name', (r) => r.map((x) => x.textContent).join('|')));
  await page.click('[data-stock="k2"][data-step="1"]'); await page.waitForTimeout(80);
  ok('+ adds one', (await page.textContent('[data-stock="k2"][data-step="1"]').then(() => page.$eval('.kd-stock:has([data-stock="k2"]) strong', (e) => e.textContent))) === '5');
  ok('− is off at 0', await page.$eval('[data-stock="k5"][data-step="-1"]', (e) => e.disabled));
  await page.click('[data-stock="k1"][data-step="-1"]'); await page.waitForTimeout(100);
  ok('Milk to 0: asks to add it to the shopping list', /Milk has run out\. Add it to the shopping list\?/.test(await page.textContent('.kd-card--stock')));
  const before = (await page.$$('.kd-grid--shop [data-shop]')).length;
  await page.click('[data-stock-shop="k1"]'); await page.waitForTimeout(150);
  ok('…Milk is already on the list, so it isn’t added twice', (await page.$$('.kd-grid--shop [data-shop]')).length === before);
  await page.click('[data-stock="k3"][data-step="-1"]'); await page.click('[data-stock="k3"][data-step="-1"]'); await page.waitForTimeout(100);
  await page.click('[data-stock-shop="k3"]'); await page.waitForTimeout(150);
  ok('Pasta run out → Add → on the shopping list', (await page.$$('.kd-grid--shop [data-shop]')).length === before + 1 && /Pasta/.test(await page.textContent('.kd-grid--shop .kd-shop:not(.kd-shop--got)')));
  await page.click('[data-stock="k6"][data-step="-1"]'); await page.waitForTimeout(80);
  ok('no question unless it hits 0', !(await page.$('[data-stock-shop]')));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'page-shop.png') });

  // 0.105.0: stars without the PIN, a party, pictures on jobs (0.107.1: on the Kids page)
  await page.click('.kd-tab[data-page="kids"]'); await page.waitForTimeout(150);
  ok('jobs have pictures (🪥 for teeth, 🧸 for toys)', /🪥/.test(await page.textContent('[data-star-job="k1"][data-job="Brush teeth"]')) && /🧸/.test(await page.textContent('[data-star-job="k1"][data-job="Put toys away"]')));
  const starsBefore = await page.evaluate(() => window.HivoraDisplay.data.helpers.kids[0].stars);
  await page.click('[data-star-job="k1"][data-job="Brush teeth"]'); await page.waitForTimeout(300);
  ok('tap a job: no PIN, ticked straight away, star counted', (await page.$eval('#kdSheet', (e) => e.hidden)) && (await page.getAttribute('[data-star-job="k1"][data-job="Brush teeth"]', 'aria-pressed')) === 'true' && (await page.evaluate(() => window.HivoraDisplay.data.helpers.kids[0].stars)) === starsBefore + 1);
  ok('…and the star party pops up with Sam’s name and the job', /, Sam!/.test(await page.textContent('#kdParty')) && /🪥 Brush teeth/.test(await page.textContent('#kdParty')) && (await page.$$('#kdParty .kd-party__bit')).length >= 20);
  await page.click('#kdParty'); await page.waitForTimeout(100);
  ok('tap the party to skip it', !(await page.$('#kdParty')));
  await page.click('[data-star="k1"]'); await page.waitForTimeout(150);
  ok('Give a star: reasons with pictures, no PIN pad', /💛/.test(await page.textContent('#kdSheet')) && !(await page.$('#kdSheet [data-spin]')));
  await page.click('#kdSheet [data-star-pick="Kind"]'); await page.waitForTimeout(250);
  ok('pick a reason: party, sheet says the star is given', !!(await page.$('#kdParty')) && /Star for Sam/.test(await page.textContent('#kdSheet')));
  await page.click('#kdParty'); await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  await page.evaluate(() => { const k = window.HivoraDisplay.data.helpers.kids[0]; k.stars = k.goal - 1; window.HivoraDisplay.render(); });
  await page.click('[data-star-job="k1"][data-job="Put toys away"]'); await page.waitForTimeout(300);
  ok('reaching the goal: the GOAL party', (await page.$eval('#kdParty', (e) => e.classList.contains('is-goal'))) && /GOAL! Sam!/.test(await page.textContent('#kdParty')) && /Toy car time/.test(await page.textContent('#kdParty')));
  await page.click('#kdParty');
  await page.evaluate(() => { window.HivoraDisplay.data.helpers.starPin = true; });
  await page.click('[data-star-job="k1"][data-job="Make my bed"]'); await page.waitForTimeout(200);
  ok('a database without 044 (star_pin not false): the PIN is still asked', !!(await page.$('#kdSheet [data-spin]')));
  await page.keyboard.press('Escape'); await page.evaluate(() => { window.HivoraDisplay.data.helpers.starPin = false; });

  // 0.106.0: the message, the morning heads-up, the Kids page
  await page.click('.kd-tab[data-page="today"]'); await page.waitForTimeout(100);
  ok('the message shows at the top of the display', /Good luck at school today Sam/.test(await page.textContent('.kd-msg')));
  ok('morning heads-up on Today (10:02): today’s first things', /Today:.*School drop-off 9:15/.test(await page.textContent('.kd-morning')));
  await page.evaluate(() => { const k = window.HivoraDisplay.data.helpers.kids[0]; k.jobsDone = ['Make my bed']; k.stars = 3; });
  await page.click('.kd-tab[data-page="kids"]'); await page.waitForTimeout(150);
  ok('Kids page: Sam big, his prize, jobs as picture buttons', /Sam/.test(await page.textContent('.kd-kid__name')) && /more stars? for Toy car|Toy car time/.test(await page.textContent('.kd-kid__prize')) && (await page.$$('.kd-kjob')).length === 3 && /🛏️/.test(await page.textContent('.kd-kjob')));
  ok('…and the message still shows, smaller', /Good luck/.test(await page.textContent('.kd-head .kd-msg')));
  const jobBefore = await page.evaluate(() => window.HivoraDisplay.data.helpers.kids[0].stars);
  const free = await page.$('.kd-kjob:not(.is-done)'); const fname = await free.getAttribute('data-job'); await free.click(); await page.waitForTimeout(300);
  ok('tap a big job: done, star counted, party', (await page.getAttribute(`.kd-kjob[data-job="${fname}"]`, 'aria-pressed')) === 'true' && (await page.evaluate(() => window.HivoraDisplay.data.helpers.kids[0].stars)) === jobBefore + 1 && !!(await page.$('#kdParty')));
  await page.click('#kdParty').catch(() => {});
  ok('“Jobs today” count goes up', /Jobs today: \d of 3/.test(await page.textContent('.kd-kid__today')));
  await page.click('[data-kid-sel="k2"]'); await page.waitForTimeout(100);
  ok('switch to Ella', /Ella/.test(await page.textContent('.kd-kid__name')) && (await page.$$('.kd-kjob')).length === 1);
  await page.evaluate(() => { window.HivoraDisplay.data.helpers.kids.splice(1, 1); window.HivoraDisplay.render(); });
  ok('one child: the tab is named after them', (await page.textContent('.kd-tab[data-page="kids"]')).includes('Sam'));
  await page.evaluate(() => { window.HivoraDisplay.data.message = ''; window.HivoraDisplay.render(); });
  ok('no message: nothing shown', !(await page.$('.kd-msg')));
  await page.evaluate(() => { window.HivoraDisplay.data.message = 'Good luck at school today Sam ❤️'; window.HivoraDisplay.render(); });

  // 0.107.0: add to the kitchen from the display
  await page.click('.kd-tab[data-page="shop"]'); await page.waitForTimeout(150);
  await page.click('.kd-card--stock [data-add="stock"]'); await page.waitForTimeout(150);
  ok('Add to the kitchen: a text box, aisles, how many', !!(await page.$('#kdStockName')) && (await page.$$('[data-stock-cat]')).length === 10 && (await page.textContent('#kdStockCount')) === '1');
  await page.fill('#kdStockName', 'Tinned tomatoes'); await page.waitForTimeout(50);
  ok('…it guesses the aisle from the name (Cupboard)', (await page.getAttribute('[data-stock-cat="pantry"]', 'aria-checked')) === 'true');
  await page.click('[data-stock-n="1"]'); await page.click('[data-stock-n="1"]'); await page.click('#kdSheet .kd-go'); await page.waitForTimeout(150);
  ok('Add: on the list with 3, the box clears for the next one', /Added: Tinned tomatoes ×3/.test(await page.textContent('#kdSheet')) && (await page.inputValue('#kdStockName')) === '' && (await page.textContent('#kdStockCount')) === '1'
    && await page.evaluate(() => { const x = window.HivoraDisplay.data.stock.find((s) => s.title === 'Tinned tomatoes'); return x && x.count === 3 && x.cat === 'pantry'; }));
  const eggsBefore = await page.evaluate(() => window.HivoraDisplay.data.stock.find((s) => s.title === 'Eggs').count);
  await page.fill('#kdStockName', 'eggs'); await page.click('[data-stock-cat="other"]'); await page.click('#kdSheet .kd-go'); await page.waitForTimeout(150);
  ok('same name again (any case): its count goes up, aisle kept', /Topped up/.test(await page.textContent('#kdSheet')) && await page.evaluate((b) => { const x = window.HivoraDisplay.data.stock.filter((s) => s.title.toLowerCase() === 'eggs'); return x.length === 1 && x[0].count === b + 1 && x[0].cat === 'dairy'; }, eggsBefore));
  await page.click('#kdSheet .kd-go'); await page.waitForTimeout(100);
  ok('empty name: asks for one', /Type what you’ve got first/.test(await page.textContent('#kdSheet')));
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  ok('the kitchen card shows it', /Tinned tomatoes/.test(await page.textContent('.kd-card--stock')));

  // back to Today after a while untouched
  await page.evaluate(() => { window.__kdIdleMs = 1500; });
  await page.waitForTimeout(2800);
  ok('goes back to Today after being left alone', (await page.getAttribute('.kd-tab[data-page="today"]', 'aria-pressed')) === 'true' && !!(await page.$('#kdGrid .kd-card--meals')));

  // Today: + N more instead of a cut-off list
  await page.evaluate(() => { const d = window.HivoraDisplay.data; for (let i = 0; i < 9; i++) d.shopping.push({ id: `g${i}`, name: `Got thing ${i}`, got: true }); window.HivoraDisplay.render(); });
  ok('Today shows 3 got items, then “+ 7 more”', (await page.$$('.kd-col--shop .kd-shop--got [data-shop]')).length === 3 && /\+ 7 more/.test(await page.textContent('.kd-col--shop .kd-more')), await page.textContent('.kd-col--shop'));
  await page.click('.kd-col--shop .kd-more'); await page.waitForTimeout(150);
  ok('“more” opens Shopping & kitchen with every item', (await page.getAttribute('.kd-tab[data-page="shop"]', 'aria-pressed')) === 'true' && (await page.$$('.kd-grid--shop .kd-shop--got [data-shop]')).length === 10);
  ok('no page errors', !errors.length, errors.join(' | '));
  await ctx.close();

  // every page fits the common screens, day and night
  for (const [w, h] of [[1280, 800], [1024, 768], [1920, 1080], [800, 1280]]) {
    for (const p of ['cal', 'meals', 'chores', 'kids', 'shop', 'today']) {
      const o = await open(`&theme=night&page=${p}`, w, h);
      const f = await fit(o.page);
      ok(`${w}×${h} ${p}: nothing cut off${w > h ? ', no scrolling' : ''}`, !f.bad.length && (w < h || !f.scrolls), JSON.stringify(f));
      await o.ctx.close();
    }
  }
  await browser.close(); server.close();
  const failed = results.filter((x) => !x).length; console.log(`\n${results.length - failed}/${results.length} passed`); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

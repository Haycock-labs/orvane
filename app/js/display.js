/* ==========================================================================
   Hivora — Kitchen Display (/app/display/).
   A full-screen "today at a glance" page for a kitchen tablet, laptop, monitor or TV. It is its own small page:
   no app navigation, no Settings, Money or account screens are loaded here at all.
   Stage 3: real data from the Hivora account signed in on this device (js/display-data.js), refreshed every minute;
   ticking a chore saves it like the app does.
   Stage 5: not signed in → the pairing screen (js/display-pair.js): a code + QR approved on a phone, no password here.
   A paired display then reads and writes only through the display_* database functions. "+ Add" on the shopping list
   and on Coming up adds items (quick-add; no assistant/AI on this screen).
   Testing helpers in the address: ?theme=day|night  ?at=17:30 (pretend it's that time)  ?sample (always show sample data)
   ========================================================================== */
import { mealFocus, MEALS, clockParts, longDate, shortTime, binMessage, resolveTheme, capList, choresSummary, atTime } from './display-logic.js';
import { fakeData } from './display-fake.js';
import { connect, loadAll, setChoreDone, loadWeather, addShopping, addEvent, checkVersion, setShoppingGot, removeShopping, clearGot, moneyCall, giveStar, setStock, addStock, planMeal } from './display-data.js';
import { SHOP_CATEGORIES, guessCategory } from './shopping-logic.js';
import { PAGES, PAGE_IDS, IDLE_BACK_MS, monthOf, monthGrid, eventsByDay, dayHeading, choresAhead, stockRows, todayShopping, tabCounts, jobPicture, starCheer, morningLine, jobsDone, choresWeek, mealWeek } from './display-pages-logic.js';
import { REASONS } from './helpers-logic.js';
import { ymd, upWhen, isNight, DISPLAY_THEMES, THEME_IDS } from './display-logic.js';
import { getToken, forgetToken, showPairing } from './display-pair.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICONS = {
  meal: '<path d="M7 3v8a2 2 0 0 0 4 0V3M9 11v10M17 3c-2 0-3 2-3 5s1 4 3 4v9"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  bin: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  cart: '<path d="M3 4h2l2.5 11h10L20 8H7"/><circle cx="9.5" cy="19.5" r="1.5"/><circle cx="16.5" cy="19.5" r="1.5"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/>',
  cloud: '<path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  shrink: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  back: '<path d="M10 6l-6 6 6 6M4 12h16"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  home: '<path d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>',
  minus: '<path d="M5 12h14"/>',
};
const icon = (n, cls = 'ic') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;

const params = new URLSearchParams(location.search);
const fixedAt = params.get('at');
const now = () => (fixedAt ? atTime(fixedAt) : new Date());
let data = fakeData(now());
let conn = null;                 // { kind: 'account', client, user } signed in here, or { kind: 'token', token } a paired display
let status = { kind: 'sample' }; // sample | live | stale | saving-failed
let lastOk = null;               // when real data last arrived
const undo = new Map();          // chore id -> the chore as it was before a tick on this screen (so a second tap can undo it)
/* 0.104.0 pages: Today · Calendar · Chores & stars · Shopping & kitchen (tabs along the bottom). ?page=cal opens one (tests). */
let page = PAGE_IDS.includes(params.get('page')) ? params.get('page') : 'today';
let calOffset = 0;               // months from this month on the Calendar page
let calSel = '';                 // the day picked on the Calendar page ('' = today)
let stockAsk = '';               // a stock item that just ran out: "Add it to the shopping list?"
let kidSel = '';                 // 0.106.0: the child shown on the Kids page ('' = the first)
let lastTouch = Date.now();      // for going back to Today after 2 minutes untouched

/* ---------- look ---------- */
const LOOK_KEY = 'hivora:display-look';   // the theme chosen on this display (footer › Theme)
const SIZE_KEY = 'hivora:display-size';   // text size chosen on this display: xs | s | m | l
const SIZES = [['xs', 'Compact', 'Small screens and laptops'], ['s', 'Smaller', 'Fits more on'], ['m', 'Normal', ''], ['l', 'Bigger', 'Easier from across the room']];
const SIZE_IDS = ['xs', 's', 'l'];
const savedSize = () => { try { const v = localStorage.getItem(SIZE_KEY); return SIZE_IDS.includes(v) ? v : 'm'; } catch (_) { return SIZE_IDS.includes(window.__kdSize) ? window.__kdSize : 'm'; } };
function applySize() { const v = params.get('size') || savedSize(); if (SIZE_IDS.includes(v)) document.documentElement.dataset.kdSize = v; else delete document.documentElement.dataset.kdSize; fitSoon(); }
function setSize(v) { try { if (v === 'm') localStorage.removeItem(SIZE_KEY); else localStorage.setItem(SIZE_KEY, v); } catch (_) { window.__kdSize = v; } applySize(); }

/* ---------- fit to the screen ----------
   Whatever size is picked, if this screen can't show it all (cards cut off, the page scrolling, a list squeezed to a sliver),
   shrink everything in 5% steps, down to 60%. Re-checked after every redraw and when the window changes size. */
const ONE_COL = '(max-width: 999.98px), (max-aspect-ratio: 1/1)';   // narrow screens scroll on purpose (display.css)
const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 12;
function crowded() {
  if (document.documentElement.scrollHeight > window.innerHeight + 2) return 'page';
  for (const c of document.querySelectorAll('#kdGrid .kd-card')) {
    if (!c.querySelector('.kd-scroll') && c.scrollHeight > c.clientHeight + 2) return c.className;
  }
  for (const s of document.querySelectorAll('#kdGrid .kd-scroll')) {   // a scrolling list must still show about three rows
    if (s.scrollHeight > s.clientHeight + 2 && s.clientHeight < Math.min(s.scrollHeight, rem() * 9.5)) return 'list';
  }
  return '';
}
function fitToScreen() {
  const root = document.documentElement;
  root.style.setProperty('--kd-fit', '1');
  if (window.matchMedia && matchMedia(ONE_COL).matches) return;
  let f = 1;
  while (f > 0.6 && crowded()) { f = Math.round((f - 0.05) * 100) / 100; root.style.setProperty('--kd-fit', String(f)); }
  root.dataset.kdFit = String(f);
}
let fitTimer = 0;
function fitSoon() { clearTimeout(fitTimer); fitTimer = setTimeout(fitToScreen, 60); }
window.addEventListener('resize', fitSoon);
const savedLook = () => { try { const l = localStorage.getItem(LOOK_KEY); return THEME_IDS.includes(l) ? l : 'auto'; } catch (_) { return 'auto'; } };
function applyTheme() {
  let saved = null; try { saved = localStorage.getItem('daymate:theme'); } catch (_) { /* private mode */ }
  const prefersLight = window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches;
  const theme = resolveTheme(params.get('theme'), saved, prefersLight, savedLook());
  document.documentElement.dataset.kd = theme;
  const t = DISPLAY_THEMES.find((x) => x.id === theme);
  const meta = document.querySelector('meta[name="theme-color"]'); if (meta && t) meta.content = t.meta || '#0c0e14';
}
function setLook(id) {
  try { if (id === 'auto') localStorage.removeItem(LOOK_KEY); else localStorage.setItem(LOOK_KEY, id); } catch (_) { /* private mode: this visit only */ }
  window.__kdLook = id; applyTheme();
}

/* ---------- pieces ---------- */
function clockHtml(d) {
  const c = clockParts(d);
  return `<span class="kd-clock__hm">${c.hm}</span><span class="kd-clock__ampm">${c.ampm}</span>`;
}
function headerHtml(d) {
  const w = data.weather; const bin = binMessage(data.bin, d);
  const morning = page === 'today' ? morningLine({ upcoming: data.upcoming, bin: data.bin, weather: data.weather }, d) : '';
  return `<div class="kd-when">
      <div class="kd-clock" id="kdClock" role="timer" aria-live="off">${clockHtml(d)}</div>
      <div class="kd-date"><span id="kdDate">${esc(longDate(d))}</span>${w ? `<span class="kd-weather">${icon(w.icon || 'cloud')}${esc(`${Math.round(w.temp)}° · ${w.text}`)}</span>` : ''}</div>
      ${morning ? `<p class="kd-morning"><span aria-hidden="true">☀️</span> <b>Today:</b> ${esc(morning)}</p>` : ''}
    </div>
    <div class="kd-head__side">
    ${data.message ? `<div class="kd-msg" role="note"><span class="kd-msg__ic" aria-hidden="true">💬</span><span class="kd-msg__t">${esc(data.message)}</span></div>` : ''}
    ${bin ? `<div class="kd-bin" role="status">${icon('bin', 'ic kd-bin__ic')}<span><strong>${esc(bin.title)}</strong>${bin.sub ? `<small>${esc(bin.sub)}</small>` : ''}</span></div>` : ''}
    </div>`;
}
function card(id, ic, title, inner, side = '', add = '') {
  const btn = add ? `<button type="button" class="kd-add" data-add="${add}" aria-label="Add to ${add === 'shop' ? 'the shopping list' : add === 'stock' ? 'the kitchen' : 'the calendar'}">${icon('plus')}Add</button>` : '';
  return `<section class="kd-card kd-card--${id}" aria-labelledby="kd-${id}-h"><h2 id="kd-${id}-h">${icon(ic)}<span>${esc(title)}</span>${side ? `<small>${side}</small>` : ''}${btn}</h2>${inner}</section>`;
}
function mealsHtml(d) {
  const focus = mealFocus(d); const meals = data.meals || {};
  if (!data.meals) {   // no meal planner yet: one small tile, so the space goes to the things you use
    const name = (MEALS.find(([k]) => k === focus) || [, 'Dinner'])[1];
    return card('meals', 'meal', 'Today’s meals', `<div class="kd-meals kd-meals--soon"><div class="kd-meal is-focus is-soon"><span class="kd-meal__when">${focus === 'dinner' ? 'Tonight · ' : 'Now · '}${name}</span><strong class="kd-meal__dish">Meal plans are coming to Hivora</strong></div></div>`, '<span class="kd-soon">Coming soon</span>');
  }
  const order0 = MEALS.map(([k]) => k);
  const tiles = MEALS.map(([k, name]) => {
    const m = meals[k]; const big = k === focus; const past = order0.indexOf(k) < order0.indexOf(focus);
    const dish = m && m.title ? esc(m.title) : 'Nothing planned';
    const note = m && m.note ? esc(m.note) : (m || past ? '' : 'Add it on your phone');
    return `<div class="kd-meal${big ? ' is-focus' : ''}${m ? '' : ' is-empty'}${past ? ' is-past' : ''}">
      <span class="kd-meal__when">${big ? (focus === 'dinner' ? 'Tonight · ' : 'Now · ') : ''}${name}</span>
      <strong class="kd-meal__dish">${dish}</strong>${note ? `<span class="kd-meal__note">${note}</span>` : ''}</div>`;
  });
  // the focus tile goes first so it is always the big one at the top
  const order = MEALS.map(([k]) => k); const fi = order.indexOf(focus);
  const sorted = [tiles[fi], ...tiles.filter((_, i) => i !== fi)];
  const tm = data.tomorrow;
  const tomorrow = tm ? `<p class="kd-tomorrow"><span class="kd-tomorrow__tag">Tomorrow</span><span class="kd-tomorrow__t">${esc(tm.title)}${tm.note ? `<small>${esc(tm.note)}</small>` : ''}</span></p>` : '';
  return card('meals', 'meal', 'Today’s meals', `<div class="kd-meals kd-meals--live">${sorted.join('')}</div>${tomorrow}`);
}
function choresHtml() {
  const shown = data.chores || [], more = 0;
  const rows = shown.map((c) => `<li><button type="button" class="kd-chore${c.done ? ' is-done' : ''}" data-chore="${esc(c.id)}" aria-pressed="${c.done}">
      <span class="kd-tick" aria-hidden="true">${c.done ? icon('check', 'ic kd-tick__ic') : ''}</span><span class="kd-chore__t">${esc(c.title)}</span>${c.who ? `<span class="kd-who">${esc(c.who)}</span>` : ''}</button></li>`).join('');
  const body = shown.length ? `<div class="kd-scroll kd-scroll--chores"><ul class="kd-list kd-chores">${rows}</ul></div>` : '<p class="kd-empty">No chores today.</p>';
  return card('chores', 'check', 'Chores today', body, esc(choresSummary(data.chores)));
}
function upcomingHtml() {
  const { shown } = capList(data.upcoming, 5);
  const body = shown.length ? `<div class="kd-scroll kd-scroll--up"><ul class="kd-list kd-up">${shown.map((u) => `<li><span class="kd-up__t">${esc(upWhen(u))}</span><span class="kd-up__l">${esc(u.label)}</span></li>`).join('')}</ul></div>`
    : '<p class="kd-empty">Nothing else today.</p>';
  return card('up', 'cal', 'Coming up', body, '', 'event');
}
/* The whole shopping list. Tap an item: got it (ticked, moves down) / need it again. × removes it (asks first).
   "Clear all" removes everything already got. The list scrolls if it's long. */
let shopConfirm = '';   // the item id being removed, or 'got' for Clear all
function shoppingHtml(full = false) {
  const items = data.shopping || []; const left = items.filter((i) => !i.got).length;
  // 0.104.0: on Today only the first few "got" items show, then "+N more" (the Shopping & kitchen page has them all)
  const ts = todayShopping(items, full ? Infinity : 3); const need = ts.need, got = ts.got;
  const row = (i) => shopConfirm === i.id
    ? `<li class="kd-ask"><span class="kd-ask__t">Remove ${esc(i.name)}?</span><button type="button" class="kd-ask__yes" data-shop-remove-yes="${esc(i.id)}">Remove</button><button type="button" class="kd-ask__no" data-shop-keep>Keep</button></li>`
    : `<li class="kd-row"><button type="button" class="kd-item${i.got ? ' is-got' : ''}" data-shop="${esc(i.id)}" aria-pressed="${i.got}" aria-label="${esc(i.name)}: ${i.got ? 'got it. Tap if you need it again' : 'need it. Tap when you’ve got it'}"><span class="kd-box" aria-hidden="true">${i.got ? icon('check', 'ic kd-box__ic') : ''}</span><span class="kd-item__t">${esc(i.name)}</span></button><button type="button" class="kd-x" data-shop-remove="${esc(i.id)}" aria-label="Remove ${esc(i.name)} from the list">${icon('x')}</button></li>`;
  const gotHead = shopConfirm === 'got'
    ? `<div class="kd-ask kd-ask--head"><span class="kd-ask__t">Remove all ${got.length} got ${got.length === 1 ? 'item' : 'items'}?</span><button type="button" class="kd-ask__yes" data-shop-clear-yes>Remove</button><button type="button" class="kd-ask__no" data-shop-keep>Keep</button></div>`
    : `<div class="kd-subrow"><p class="kd-sub">Got (${ts.gotCount}) · tap to need again</p><button type="button" class="kd-clear" data-shop-clear>Clear all</button></div>`;
  const more = ts.moreGot ? `<button type="button" class="kd-more" data-page="shop">+ ${ts.moreGot} more · see the whole list</button>` : '';
  const body = items.length ? `<div class="kd-scroll" tabindex="-1">
      ${need.length ? `<ul class="kd-list kd-shop">${need.map(row).join('')}</ul>` : '<p class="kd-empty">Nothing to buy. Nice.</p>'}
      ${got.length ? `${gotHead}<ul class="kd-list kd-shop kd-shop--got">${got.map(row).join('')}</ul>${more}` : ''}
    </div>` : '<p class="kd-empty">The list is empty. Tap Add to start it.</p>';
  return card('shop', 'cart', 'Shopping list', body, left ? `${left} to get` : (items.length ? 'All got' : ''), 'shop');
}
function helpersHtml() {
  const h = data.helpers;
  if (!h) return card('kids', 'star', 'Little Helpers', '<p class="kd-empty">A star chart for the kids: ticked jobs earn stars.</p>', '<span class="kd-soon">Coming soon</span>');
  if (!h.kids.length) return card('kids', 'star', 'Little Helpers', '<p class="kd-empty">Add the kids in Hivora on your phone: Household › Helpers.</p>');
  const kid = (k) => {
    const n = Math.min(k.stars, k.goal), many = k.goal > 10;
    const stars = many
      ? `<span class="kd-lh__bar" role="img" aria-label="${k.stars} of ${k.goal} stars"><span style="width:${Math.round((n / k.goal) * 100)}%"></span></span><span class="kd-lh__count">${icon('star', 'ic kd-star is-on')}${k.stars}/${k.goal}</span>`
      : `<span class="kd-stars" role="img" aria-label="${k.stars} of ${k.goal} stars">${Array.from({ length: k.goal }, (_, i) => icon('star', `ic kd-star${i < k.stars ? ' is-on' : ''}`)).join('')}</span>`;
    const left = Math.max(0, k.goal - k.stars);
    const goal = left ? `${left} more${k.prize ? ` for ${esc(k.prize)}` : ' to the goal'}` : `Goal reached${k.prize ? `: ${esc(k.prize)}` : '!'}`;
    // 0.62.0: today's jobs on the display. Tap one to tick it (parent PIN), tap a ticked one to untick it.
    const done = new Set((k.jobsDone || []).map((j) => j.toLowerCase()));
    const jobs = (k.jobs || []).length ? `<div class="kd-lh__jobs" role="group" aria-label="${esc(k.name)}’s jobs today">${k.jobs.map((j) => { const on = done.has(j.toLowerCase());
      return `<button type="button" class="kd-lh__job${on ? ' is-done' : ''}" data-star-job="${esc(k.id)}" data-job="${esc(j)}" aria-pressed="${on}"><span class="kd-tick" aria-hidden="true">${on ? icon('check', 'ic kd-tick__ic') : ''}</span><span class="kd-pic" aria-hidden="true">${jobPicture(j)}</span><span class="kd-lh__jt">${esc(j)}</span></button>`; }).join('')}</div>` : '';
    return `<li class="kd-lh${left ? '' : ' is-done'}${jobs ? ' has-jobs' : ''}" data-colour="${esc(k.colour)}">
      <div class="kd-lh__top"><span class="kd-lh__av" aria-hidden="true">${esc(k.emoji || k.name.slice(0, 1).toUpperCase())}</span>
      <span class="kd-lh__main"><strong class="kd-lh__name">${esc(k.name)}</strong>${stars}<small class="kd-lh__goal">${goal}</small></span>
      <button type="button" class="kd-lh__give" data-star="${esc(k.id)}" aria-label="Give ${esc(k.name)} a star">${icon('star')}Star</button></div>${jobs}</li>`;
  };
  const jobsLeft = h.kids.reduce((n, k) => n + (k.jobs || []).filter((j) => !(k.jobsDone || []).some((d) => d.toLowerCase() === j.toLowerCase())).length, 0);
  const side = h.kids.some((k) => (k.jobs || []).length) ? (jobsLeft ? `${jobsLeft} ${jobsLeft === 1 ? 'job' : 'jobs'} to do` : 'All jobs done!') : 'This week';
  return card('kids', 'star', 'Little Helpers', `<div class="kd-scroll kd-scroll--kids"><ul class="kd-list kd-kids kd-kids--live">${h.kids.map(kid).join('')}</ul></div>`, side);
}

/* ---------- 0.104.0 pages ---------- */
function tabsHtml() {
  const n = tabCounts(data); const count = { chores: n.chores, kids: n.kids, shop: n.shop };   // 0.107.1 kids' jobs count on the Kids tab
  const kids = (data.helpers && data.helpers.kids) || [];
  return PAGES.filter(([k]) => k !== 'kids' || kids.length).map(([k, n]) => [k, k === 'kids' && kids.length === 1 ? kids[0].name : n]).map(([k, name]) => `<button type="button" class="kd-tab${k === page ? ' is-on' : ''}" data-page="${k}" aria-pressed="${k === page}">${k === 'today' ? icon('home') : ''}<span class="kd-tab__l">${esc(name)}</span><span class="kd-tab__s" aria-hidden="true">${esc(name.split(' ')[0])}</span>${count[k] ? `<span class="kd-tab__n" aria-label="${count[k]} to do">${count[k]}</span>` : ''}</button>`).join('');
}
function calHtml(d) {
  const today = ymd(d); const mo = monthOf(today, calOffset); const grid = monthGrid(mo.y, mo.m);
  const from = grid[0][0].date, to = grid[grid.length - 1][6].date;
  const sel = calSel || today;
  const ev = eventsByDay({ reminders: data.events || [], meals: data.mealPlan || [] }, from < sel ? from : sel, to > sel ? to : sel);
  const chip = (e) => `<span class="kd-ev kd-ev--${e.kind}">${e.kind === 'meal' ? 'Tea: ' : ''}${esc(e.title)}</span>`;   // times are in the day panel
  const cells = grid.map((w) => w.map((c) => {
    const list = ev[c.date] || []; const shown = list.slice(0, 2), more = list.length - shown.length;
    return `<button type="button" class="kd-day${c.inMonth ? '' : ' is-out'}${c.date === today ? ' is-today' : ''}${c.date === sel ? ' is-sel' : ''}" data-cal-day="${c.date}" aria-pressed="${c.date === sel}" aria-label="${esc(dayHeading(c.date, today).title)}${list.length ? `, ${list.length} ${list.length === 1 ? 'thing' : 'things'}` : ''}">
      <span class="kd-day__n">${c.day}</span>${shown.map(chip).join('')}${more > 0 ? `<span class="kd-ev kd-ev--more">+${more} more</span>` : ''}</button>`;
  }).join('')).join('');
  const h = dayHeading(sel, today); const list = ev[sel] || [];
  const rows = list.map((e) => `<li class="kd-dayp__it"><span class="kd-dayp__tm">${e.kind === 'meal' ? 'Tea' : e.time ? esc(shortTime(e.time)) : 'All day'}</span><span class="kd-dayp__t">${esc(e.title)}</span>${e.repeat ? '<span class="kd-dayp__tag">Repeats</span>' : ''}</li>`).join('');
  return `<section class="kd-card kd-card--cal" aria-labelledby="kd-cal-h">
      <div class="kd-cal__head"><button type="button" class="kd-arrow" data-cal-move="-1" aria-label="Previous month">${icon('left')}</button>
        <h2 id="kd-cal-h" class="kd-cal__month">${esc(mo.label)}</h2>
        <button type="button" class="kd-arrow" data-cal-move="1" aria-label="Next month">${icon('right')}</button>
        ${calOffset || calSel ? '<button type="button" class="kd-btn kd-cal__today" data-cal-today>Today</button>' : ''}</div>
      <div class="kd-cal__dow" aria-hidden="true">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((x) => `<span>${x}</span>`).join('')}</div>
      <div class="kd-cal__grid" style="--kd-weeks:${grid.length}">${cells}</div>
    </section>
    <section class="kd-card kd-card--dayp" aria-labelledby="kd-dayp-h">
      <h2 id="kd-dayp-h">${icon('cal')}<span>${esc(h.title)}</span>${h.rel ? `<small>${esc(h.rel)}</small>` : ''}</h2>
      <p class="kd-dayp__big">${list.length ? `${list.length} ${list.length === 1 ? 'thing' : 'things'}` : 'Nothing on'}</p>
      <div class="kd-scroll">${list.length ? `<ul class="kd-list kd-dayp">${rows}</ul>` : '<p class="kd-empty">Tap a date to see that day.</p>'}</div>
      ${sel >= today ? `<button type="button" class="kd-go kd-dayp__add" data-add="event" data-date="${sel}">${icon('plus')}Add to this day</button>` : ''}
    </section>`;
}
/* 0.107.1: the Chores page is about the house (the kids' star charts have their own page): today's chores to tick, and the
   week ahead, day by day, with a picture for each. */
function choresPageHtml(d) {
  const today = ymd(d);
  const week = choresWeek([...(data.household || []), ...(data.weekChores || [])], today);
  const rows = (data.chores || []).map((c) => `<li><button type="button" class="kd-chore${c.done ? ' is-done' : ''}${c.overdue ? ' is-late' : ''}" data-chore="${esc(c.id)}" aria-pressed="${c.done}">
      <span class="kd-tick" aria-hidden="true">${c.done ? icon('check', 'ic kd-tick__ic') : ''}</span><span class="kd-pic" aria-hidden="true">${jobPicture(c.title)}</span><span class="kd-chore__t">${esc(c.title)}</span>${c.overdue ? '<span class="kd-late">Overdue</span>' : ''}${c.who ? `<span class="kd-who">${esc(c.who)}</span>` : ''}</button></li>`).join('');
  const left = card('chores', 'check', 'Today', `<div class="kd-scroll">${rows ? `<ul class="kd-list kd-chores">${rows}</ul>` : '<p class="kd-empty">No chores today. 🎉</p>'}</div>`, esc(choresSummary(data.chores)));
  const total = week.reduce((n, x) => n + x.items.length, 0);
  const cols = week.map((x) => `<div class="kd-wk__day"><p class="kd-wk__h"><b>${esc(x.day)}</b><span>${x.num}</span></p>
      ${x.items.length ? `<ul class="kd-wk__list">${x.items.map((c) => `<li><span class="kd-pic" aria-hidden="true">${jobPicture(c.title)}</span>${esc(c.title)}</li>`).join('')}</ul>` : '<p class="kd-wk__none">Nothing</p>'}</div>`).join('');
  const right = card('week', 'cal', 'The week ahead', week.length ? `<div class="kd-wk">${cols}</div>` : '<p class="kd-empty">Add chores with a day on your phone (Household › Chores) and they show here.</p>', total ? `${total} ${total === 1 ? 'chore' : 'chores'}` : '');
  return `<div class="kd-col">${left}</div><div class="kd-col">${right}</div>`;
}
/* 0.107.1: the Meals page: this week's meal plan, today first, breakfast / lunch / tea. Planned on the phone. */
function mealsPageHtml(d) {
  const rows = mealWeek(data.mealPlan || [], ymd(d));
  const slot = (m) => (m ? `<span class="kd-mw__t">${esc(m.title)}</span>${m.note ? `<small>${esc(m.note)}</small>` : ''}` : `<span class="kd-mw__none">${icon('plus', 'ic kd-mw__plus')}</span>`);
  const planned = rows.reduce((n, r) => n + ['breakfast', 'lunch', 'dinner'].filter((k) => r[k]).length, 0);
  const grid = `<div class="kd-mw" role="table" aria-label="This week’s meals">
      <div class="kd-mw__row kd-mw__row--head" role="row"><span role="columnheader"></span>${rows.map((r) => `<span class="kd-mw__day${r.today ? ' is-today' : ''}" role="columnheader"><b>${esc(r.day)}</b><span>${r.num}</span></span>`).join('')}</div>
      ${[['breakfast', 'Breakfast', '🥣'], ['lunch', 'Lunch', '🥪'], ['dinner', 'Tea', '🍽️']].map(([k, n, pic]) => `<div class="kd-mw__row" role="row"><span class="kd-mw__slot" role="rowheader"><span aria-hidden="true">${pic}</span>${n}</span>${rows.map((r) => `<span role="cell" class="kd-mw__td"><button type="button" class="kd-mw__cell${r.today ? ' is-today' : ''}${r[k] ? '' : ' is-empty'}" data-meal-day="${r.date}" data-meal-slot="${k}" aria-label="${esc(`${n}, ${r.day} ${r.num}: ${r[k] ? r[k].title : 'nothing planned'}. Tap to ${r[k] ? 'change' : 'plan'}`)}">${slot(r[k])}</button></span>`).join('')}</div>`).join('')}
    </div>`;
  const inner = planned ? grid : `${grid}<p class="kd-empty">Nothing planned yet. Tap a box to plan a meal.</p>`;
  return `<div class="kd-col">${card('mealwk', 'meal', 'This week’s meals', inner, planned ? `${planned} planned` : '')}</div>`;
}
/* 0.106.0: the Kids page. One child at a time, big enough for a five-year-old: their star chart, their prize, and their
   jobs as huge picture buttons (tap = done, with the star party). Grown-ups' stuff stays on the other pages. */
function kidsPageHtml() {
  const kids = (data.helpers && data.helpers.kids) || []; if (!kids.length) return '';
  const k = kids.find((x) => x.id === kidSel) || kids[0];
  const pick = kids.length > 1 ? `<div class="kd-kidpick" role="group" aria-label="Whose page">${kids.map((x) => `<button type="button" class="kd-kidpick__b${x.id === k.id ? ' is-on' : ''}" data-kid-sel="${esc(x.id)}" aria-pressed="${x.id === k.id}"><span aria-hidden="true">${esc(x.emoji || x.name.slice(0, 1))}</span>${esc(x.name)}</button>`).join('')}</div>` : '';
  const n = Math.min(k.stars, k.goal), left = Math.max(0, k.goal - k.stars);
  const stars = k.goal <= 12 ? `<div class="kd-kid__stars" role="img" aria-label="${k.stars} of ${k.goal} stars">${Array.from({ length: k.goal }, (_, i) => icon('star', `ic kd-star${i < k.stars ? ' is-on' : ''}`)).join('')}</div>`
    : `<div class="kd-kid__stars" role="img" aria-label="${k.stars} of ${k.goal} stars">${icon('star', 'ic kd-star is-on')}<b>${k.stars}</b><span>of ${k.goal}</span></div>`;
  const prize = `<div class="kd-kid__prize"><div class="kd-kid__bar"><span style="width:${Math.round((n / k.goal) * 100)}%"></span></div><p>${left ? `<b>${left}</b> more ${left === 1 ? 'star' : 'stars'}${k.prize ? ` for <b>${esc(k.prize)}</b>` : ''}` : `🎉 <b>${k.prize ? `${esc(k.prize)} time!` : 'Goal reached!'}</b>`}</p></div>`;
  const doneSet = new Set((k.jobsDone || []).map((j) => j.toLowerCase())); const jd = jobsDone(k);
  const jobs = (k.jobs || []).length ? `<div class="kd-kid__jobs">${k.jobs.map((j) => { const on = doneSet.has(j.toLowerCase());
    return `<button type="button" class="kd-kjob${on ? ' is-done' : ''}" data-star-job="${esc(k.id)}" data-job="${esc(j)}" aria-pressed="${on}"><span class="kd-kjob__pic" aria-hidden="true">${jobPicture(j)}</span><span class="kd-kjob__t">${esc(j)}</span><span class="kd-kjob__tick" aria-hidden="true">${on ? icon('check') : '+1 ⭐'}</span></button>`; }).join('')}</div>`
    : '<p class="kd-empty">No jobs yet. Add some on your phone: Household › Helpers.</p>';
  return `<section class="kd-card kd-card--kid" data-colour="${esc(k.colour)}" aria-label="${esc(k.name)}’s page">${pick}
      <div class="kd-kid__top"><span class="kd-kid__av" aria-hidden="true">${esc(k.emoji || k.name.slice(0, 1).toUpperCase())}</span>
        <div class="kd-kid__main"><h2 class="kd-kid__name">${esc(k.name)}</h2>${stars}${prize}</div>
        <button type="button" class="kd-kid__give" data-star="${esc(k.id)}">${icon('star')}Star for…</button></div>
      ${jd.total ? `<p class="kd-kid__today">Jobs today: <b>${jd.done} of ${jd.total}</b>${jd.done === jd.total ? ' · All done! 🎉' : ''}</p>` : ''}
      ${jobs}
    </section>`;
}
function stockHtml() {
  if (data.stock === null || data.stock === undefined) return card('stock', 'home', 'In the kitchen', '<p class="kd-empty">Kitchen stock isn’t on this display yet. It comes with the next Hivora update.</p>');
  const rows = stockRows(data.stock);
  if (!rows.length) return card('stock', 'home', 'In the kitchen', '<p class="kd-empty">Nothing here yet. Tap Add, or tick things off the shopping list on your phone and they land here.</p>', '', 'stock');
  const low = rows.filter((r) => r.flag).length;
  const row = (r) => stockAsk === r.id
    ? `<li class="kd-ask"><span class="kd-ask__t">${esc(r.title)} has run out. Add it to the shopping list?</span><button type="button" class="kd-ask__yes" data-stock-shop="${esc(r.id)}">Add</button><button type="button" class="kd-ask__no" data-stock-no>No</button></li>`
    : `<li class="kd-stock${r.flag ? ` is-${r.flag}` : ''}"><span class="kd-stock__name"><small>${esc(r.aisle)}</small>${esc(r.title)}${r.flag ? `<span class="kd-flag kd-flag--${r.flag}">${r.flag === 'out' ? 'Out' : 'Last one'}</span>` : ''}</span>
      <span class="kd-stock__pm"><button type="button" class="kd-pm" data-stock="${esc(r.id)}" data-step="-1" aria-label="One less ${esc(r.title)}"${r.count ? '' : ' disabled'}>${icon('minus')}</button><strong aria-live="polite">${r.count}</strong><button type="button" class="kd-pm" data-stock="${esc(r.id)}" data-step="1" aria-label="One more ${esc(r.title)}">${icon('plus')}</button></span></li>`;
  return card('stock', 'home', 'In the kitchen', `<div class="kd-scroll"><ul class="kd-list kd-stocks">${rows.map(row).join('')}</ul></div>`, `${rows.length} ${rows.length === 1 ? 'item' : 'items'}${low ? ` · ${low} low` : ''}`, 'stock');
}
function shopPageHtml() { return `<div class="kd-col kd-col--shop">${shoppingHtml(true)}</div><div class="kd-col">${stockHtml()}</div>`; }
function goPage(p) { if (!PAGE_IDS.includes(p)) return; page = p; calOffset = 0; calSel = ''; stockAsk = ''; render(); const b = document.querySelector(`[data-page="${p}"].kd-tab`); if (b) b.focus({ preventScroll: true }); }

/* ---------- render ---------- */
function render() {
  const d = now();
  $('#kdHead').innerHTML = headerHtml(d);
  const scrolls = [...document.querySelectorAll('.kd-scroll')].map((x) => x.scrollTop);   // keep the lists where they were
  if (page === 'kids' && !((data.helpers && data.helpers.kids) || []).length) page = 'today';
  document.documentElement.dataset.kdPage = page;
  $('#kdGrid').className = `kd-grid kd-grid--${page}`;
  $('#kdGrid').innerHTML = page === 'cal' ? calHtml(d) : page === 'chores' ? choresPageHtml(d) : page === 'meals' ? mealsPageHtml(d) : page === 'kids' ? kidsPageHtml() : page === 'shop' ? shopPageHtml()
    : `<div class="kd-col kd-col--a">${mealsHtml(d)}${upcomingHtml()}</div>
    <div class="kd-col kd-col--b${data.helpers && data.helpers.kids && data.helpers.kids.length ? ' kd-col--kids' : ''}">${choresHtml()}${helpersHtml()}</div>
    <div class="kd-col kd-col--shop">${shoppingHtml()}</div>`;
  const tabs = $('#kdTabs'); if (tabs) tabs.innerHTML = tabsHtml();
  document.querySelectorAll('.kd-scroll').forEach((x, i) => { if (scrolls[i]) x.scrollTop = scrolls[i]; });
  nightCheck(d);
  $('#kdPlace').textContent = (data.device && data.device.name) || data.place || 'Our kitchen';
  $('#kdStatus').innerHTML = statusHtml();
  fitSoon();
}
function statusHtml() {
  const t = lastOk ? clockParts(lastOk) : null; const at = t ? `${t.hm}${t.ampm}` : '';
  if (status.kind === 'live') return '<span class="kd-live" aria-hidden="true"></span>Live · updated just now';
  if (status.kind === 'stale') return lastOk ? `<span class="kd-live is-off" aria-hidden="true"></span>Can’t reach Hivora · showing ${at}, trying again` : '<span class="kd-live is-off" aria-hidden="true"></span>Connecting to Hivora…';
  if (status.kind === 'save') return '<span class="kd-live is-warn" aria-hidden="true"></span>Couldn’t save that. Try again.';
  if (status.kind === 'cached') return `<span class="kd-live is-off" aria-hidden="true"></span>Showing ${at} · connecting…`;
  if (status.kind === 'pairing') return '';
  return '<span class="kd-live is-off" aria-hidden="true"></span>Sample data';
}

/* ---------- real data ---------- */
let loading = false;
async function refresh() {
  if (!conn || loading) return; loading = true;
  try {
    const real = await loadAll(conn, now());
    data = { ...data, ...real, place: data.place, weather: data.weather };
    lastOk = new Date(); status = { kind: 'live' }; paused(false); saveCache(); checkMoney();
  } catch (e) {
    if (e && e.message === 'not_paired' && conn.kind === 'token') { loading = false; unpaired(); return; }
    if (e && e.message === 'not_premium') { loading = false; paused(true, e.device); return; }
    status = { kind: 'stale' };
  } finally { loading = false; }
  render();
}

/* ---------- Stage 4: a quick change check (every 10 s on a paired display), an offline copy, keeping the screen on ---------- */
let version = '', versionless = false;
let lastPoll = 0;
async function poll() {
  if (!conn || document.hidden) return;
  if (nightOn() && Date.now() - lastPoll < 60 * 1000) return;   // clock showing: check once a minute
  lastPoll = Date.now();
  if (conn.kind !== 'token' || versionless) { if (Date.now() - (lastOk ? lastOk.getTime() : 0) > 30000) refresh(); return; }
  try { const r = await checkVersion(conn, version); if (r.changed) { version = r.v; refresh(); } else if (status.kind !== 'live' && status.kind !== 'save') { status = { kind: 'live' }; lastOk = new Date(); render(); } }
  catch (e) {
    if (e.message === 'unavailable') { versionless = true; return; }          // database without 027 yet: full refresh every 30 s
    if (e.message === 'not_paired' || e.message === 'not_premium') { refresh(); return; }
    if (status.kind === 'live') { status = { kind: 'stale' }; render(); }
  }
}
const CACHE_KEY = 'hivora:display-cache';
function saveCache() {
  try { const { chores, upcoming, shopping, bin, household, device, home, weather } = data; localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), kind: conn && conn.kind, data: { chores, upcoming, shopping, bin, household, device, home, weather } })); } catch (_) { /* full or private: fine */ }
}
function loadCache(kind) {
  try { const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); if (c && c.kind === kind && c.data && Date.now() - c.at < 7 * 864e5) return c; } catch (_) { /* none */ }
  return null;
}
let wake = null;
async function keepAwake() {
  if (!('wakeLock' in navigator) || document.hidden || wake) return;
  try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch (_) { /* not allowed (battery saver, iframe): the device's own setting decides */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) keepAwake(); });

/* ---------- paused: the owner no longer has Premium (nothing is deleted; it comes back by itself) ---------- */
function paused(on, device) {
  const host = $('#kdPair');
  if (!on) { if (host.dataset.paused) { host.hidden = true; host.innerHTML = ''; delete host.dataset.paused; } return; }
  data = { ...data, chores: [], upcoming: [], shopping: [], bin: null, household: [] }; status = { kind: 'pairing' }; render();
  host.dataset.paused = '1'; host.hidden = false; version = '';   // fetch everything again when it comes back
  host.innerHTML = `<div class="kd-pair__box"><img class="kd-pair__logo" src="../assets/logo-mark.svg" alt="" width="56" height="56">
    <h1>${esc((device && device.name) || 'Kitchen display')} is paused</h1>
    <p class="kd-pair__msg">The kitchen display is part of Hivora Premium. It comes back by itself when Premium is on again.</p>
    <p class="kd-pair__fine">Nothing has been deleted. Open Hivora on your phone to see your plan.</p></div>`;
  try { localStorage.removeItem(CACHE_KEY); } catch (_) { /* fine */ }
}

/* ---------- night clock: between the display's night hours (set on the phone; 10pm–6am to start), a dim clock. Tap to peek.
   The footer's Clock button turns it on any time (0.49.0) to save power: a dim clock on black, checking for changes once a
   minute instead of every 10 s. It stays on (even after a reload) until someone taps it. ---------- */
let peekUntil = 0;
const SLEEP_KEY = 'hivora:display-sleep';
let asleep = (() => { try { return sessionStorage.getItem(SLEEP_KEY) === '1'; } catch (_) { return false; } })();
function setAsleep(v) { asleep = v; try { if (v) sessionStorage.setItem(SLEEP_KEY, '1'); else sessionStorage.removeItem(SLEEP_KEY); } catch (_) { /* fine */ } }
const nightOn = () => !$('#kdNight').hidden;
function nightCheck(d = now()) {
  const host = $('#kdNight'); if (!host) return;
  const dev = data.device || {};
  const scheduled = !params.has('day') && (params.has('night') || isNight(d, dev.night_start ?? 1320, dev.night_end ?? 360)) && Date.now() > peekUntil;
  const on = (asleep || scheduled) && status.kind !== 'pairing';
  document.documentElement.classList.toggle('kd-is-night', on);
  if (!on) { host.hidden = true; return; }
  const c = clockParts(d); const next = (data.upcoming || [])[0];
  const wasHidden = host.hidden;
  host.hidden = false;
  host.classList.toggle('is-asleep', asleep);
  host.setAttribute('aria-label', asleep ? 'Clock. Tap to wake the display' : 'Night clock. Tap to see everything');
  // nudge the clock a little each minute so nothing burns into the screen
  const m = d.getMinutes(); host.style.setProperty('--kd-nx', `${((m * 37) % 9) - 4}rem`); host.style.setProperty('--kd-ny', `${((m * 23) % 7) - 3}rem`);
  host.innerHTML = `<div class="kd-night__clock"><span>${c.hm}</span><small>${c.ampm}</small></div><p class="kd-night__date">${esc(longDate(d))}</p>${next ? `<p class="kd-night__next">${esc(upWhen(next))} · ${esc(next.label)}</p>` : ''}<p class="kd-night__hint">${asleep ? 'Tap to wake' : 'Tap to see everything'}</p>`;
  if (wasHidden && asleep) host.focus({ preventScroll: true });
}
function wakeUp() { setAsleep(false); peekUntil = Date.now() + 2 * 60 * 1000; nightCheck(); const b = $('#kdSleep'); if (b) b.focus({ preventScroll: true }); if (conn) refresh(); }
document.addEventListener('click', (e) => {
  if (!e.target.closest) return;
  if (e.target.closest('#kdNight')) { if (asleep) wakeUp(); else { peekUntil = Date.now() + 2 * 60 * 1000; nightCheck(); } return; }
  if (e.target.closest('#kdSleep')) { if (!$('#kdSheet').hidden) closeSheet(); setAsleep(true); peekUntil = 0; nightCheck(); }
});
document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.id === 'kdNight') { e.preventDefault(); e.target.click(); } });
/* Removed in Settings › Paired displays (or never finished pairing): forget the secret and show the pairing screen again. */
function unpaired() {
  forgetToken(); conn = null; started = false; timers.forEach(clearInterval); timers = [];
  data = { ...fakeData(now()), chores: [], upcoming: [], shopping: [], bin: null, weather: null, device: null };
  status = { kind: 'pairing' }; render();
  showPairing($('#kdPair'), (t) => start({ kind: 'token', token: t }));
}
async function refreshWeather() {
  if (!conn) return;
  try { const w = await loadWeather(data.home); if (w) { data.weather = w; render(); } } catch (_) { /* keep the last one */ }
}

/* the clock ticks every second but only repaints when the minute (or the day) changes */
let lastMin = '', lastDay = '', lastFocus = '';
function tick() {
  const d = now(); const key = `${d.getHours()}:${d.getMinutes()}`;
  if (key !== lastMin) {
    lastMin = key; const c = $('#kdClock'); if (c) c.innerHTML = clockHtml(d); nightCheck(d);
    const day = d.toDateString(); const f = mealFocus(d);
    if (day !== lastDay || f !== lastFocus) { lastDay = day; lastFocus = f; if (status.kind === 'sample' && !fixedAt) data = fakeData(d); render(); }
  }
}

/* ---------- chores: tap to tick. Live: saved like the app (the screen updates first, and goes back if it can't save). ---------- */
const refocus = (id) => { const again = document.querySelector(`[data-chore="${CSS.escape(id)}"]`); if (again) again.focus({ preventScroll: true }); };
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-chore]'); if (!b) return;
  const c = (data.chores || []).find((x) => x.id === b.dataset.chore); if (!c) return;
  const want = !c.done;
  c.done = want; render(); refocus(c.id);
  if (!conn) return;                                         // sample data: this screen only
  if (status.kind === 'pairing') return;
  const item = (data.household || []).find((x) => x.id === c.id); if (!item) return;
  try {
    const prev = undo.get(c.id);
    const saved = await setChoreDone(conn, item, want, ymd(now()), prev);
    if (want) undo.set(c.id, item); else undo.delete(c.id);
    data.household = data.household.map((x) => (x.id === saved.id ? saved : x));
    if (status.kind === 'save') status = { kind: 'live' };
  } catch (_) {
    c.done = !want; status = { kind: 'save' };
  }
  render(); refocus(c.id);
});

/* ---------- shopping: tap = got it / need it again (saved like ticking it on a phone) ---------- */
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-shop]'); if (!b) return;
  const it = (data.shopping || []).find((x) => x.id === b.dataset.shop); if (!it) return;
  const want = !it.got; it.got = want; render();
  const again = document.querySelector(`[data-shop="${CSS.escape(it.id)}"]`); if (again) again.focus({ preventScroll: true });
  if (!conn || status.kind === 'pairing') return;               // sample data: this screen only
  try { await setShoppingGot(conn, it, want); if (status.kind === 'save') status = { kind: 'live' }; }
  catch (_) { it.got = !want; status = { kind: 'save' }; }
  render();
});

/* ---------- shopping: remove one (×, then Remove) or clear everything already got ---------- */
let confirmTimer = 0;
const askShop = (v) => { shopConfirm = v; clearTimeout(confirmTimer); if (v) confirmTimer = setTimeout(() => { shopConfirm = ''; render(); }, 8000); render(); };
document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-shop-remove],[data-shop-remove-yes],[data-shop-clear],[data-shop-clear-yes],[data-shop-keep]'); if (!t) return;
  if (t.hasAttribute('data-shop-keep')) { askShop(''); return; }
  if (t.hasAttribute('data-shop-remove')) { askShop(t.dataset.shopRemove); const y = document.querySelector('[data-shop-remove-yes]'); if (y) y.focus(); return; }
  if (t.hasAttribute('data-shop-clear')) { askShop('got'); const y = document.querySelector('[data-shop-clear-yes]'); if (y) y.focus(); return; }
  const before = data.shopping || [];
  let gone;
  if (t.hasAttribute('data-shop-remove-yes')) gone = before.filter((i) => i.id === t.dataset.shopRemoveYes);
  else gone = before.filter((i) => i.got);
  if (!gone.length) { askShop(''); return; }
  shopConfirm = ''; data.shopping = before.filter((i) => !gone.includes(i)); render();    // the screen first; put back if it can't save
  if (!conn || status.kind === 'pairing') return;
  try { if (t.hasAttribute('data-shop-clear-yes')) await clearGot(conn, gone); else await removeShopping(conn, gone[0]); if (status.kind === 'save') status = { kind: 'live' }; refresh(); }
  catch (_) { data.shopping = before; status = { kind: 'save' }; render(); }
});

/* ---------- full screen ---------- */
const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
const canFs = () => !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
function syncFs() {
  const b = $('#kdFull'); if (!b) return;
  const standalone = window.matchMedia && (matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches);
  b.hidden = !canFs() || (standalone && !fsEl());   // installed apps are already full screen; iPhone/iPad Safari has no API
  b.innerHTML = fsEl() ? `${icon('shrink')}Exit full screen` : `${icon('full')}Go full screen`;
}
$('#kdFull').addEventListener('click', async () => {
  try {
    if (fsEl()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else { const el = document.documentElement; await (el.requestFullscreen || el.webkitRequestFullscreen).call(el, { navigationUI: 'hide' }); }
  } catch (_) { /* the browser said no (e.g. not from a tap); F11 still works */ }
});
document.addEventListener('fullscreenchange', syncFs); document.addEventListener('webkitfullscreenchange', syncFs);

/* ---------- offline + updates: the display uses the app's own service worker, and updates itself (no one taps "Update") ---------- */
const inAndroidApp = (() => { try { const C = window.Capacitor; return !!(C && typeof C.isNativePlatform === 'function' && C.isNativePlatform()); } catch (_) { return false; } })();   // 0.106.1: the APK has no service worker
if (!inAndroidApp && 'serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname))) {
  navigator.serviceWorker.register('../service-worker.js', { scope: '../' }).then((reg) => {
    const take = (w) => w && w.postMessage({ type: 'SKIP_WAITING' });
    if (reg.waiting) take(reg.waiting);
    reg.addEventListener('updatefound', () => { const w = reg.installing; if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) take(w); }); });
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);   // check hourly
  }).catch(() => {});
  // Reload only when a newer version takes over from an older one, not when the very first copy installs.
  let reloaded = false; const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
}

/* 0.106.1: opened from the app on this tablet (Household › Kitchen display › Open the kitchen display here): a way back */
if (params.get('from') === 'app') { const x = $('#kdExit'); if (x) { x.hidden = false; x.innerHTML = `${icon('back')}Back to Hivora`; } }
applyTheme(); applySize();
if (window.matchMedia) matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', applyTheme);
render(); syncFs(); tick(); setInterval(tick, 1000);
let started = false; let timers = [];
function start(c) {
  if (started || !c) return; started = true; conn = { kind: 'account', ...c };
  if (status.kind === 'pairing') { data = { ...data, chores: [], upcoming: [], shopping: [], bin: null, weather: null }; status = { kind: 'stale' }; render(); }
  const cached = loadCache(conn.kind);                       // show the last copy straight away (and when offline)
  if (cached && !lastOk) { data = { ...data, ...cached.data }; lastOk = new Date(cached.at); status = { kind: 'cached' }; render(); }
  version = ''; refresh().then(refreshWeather); keepAwake();
  timers.push(setInterval(poll, window.__kdPollMs || 10 * 1000));
  timers.push(setInterval(refreshWeather, 30 * 60 * 1000));
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && conn) refresh(); });
window.addEventListener('online', () => { if (conn) refresh(); });
if (!params.has('sample')) {
  // 1. A paired display (its secret is kept on this device).  2. Signed in to Hivora on this device.  3. Neither: pair it.
  let signedIn = false; try { signedIn = !!localStorage.getItem('daymate:auth'); } catch (_) { /* private mode */ }
  const token = getToken();
  const tryConnect = () => (window.__hivoraDisplayConn ? Promise.resolve(window.__hivoraDisplayConn) : connect()).then(start);
  data = { ...data, chores: [], upcoming: [], shopping: [], bin: null, weather: null };     // never mix sample items with real ones
  if (token) { status = { kind: 'stale' }; render(); start({ kind: 'token', token }); }
  else if (signedIn || window.__hivoraDisplayConn) {
    status = { kind: 'stale' }; render();
    tryConnect().then(() => { if (!started) { const t = setInterval(() => { if (started) clearInterval(t); else tryConnect(); }, 60 * 1000); window.addEventListener('online', tryConnect); } });
  } else { status = { kind: 'pairing' }; render(); showPairing($('#kdPair'), (t) => start({ kind: 'token', token: t })); }
}
/* ---------- quick add: "+ Add" on the shopping list and on Coming up ---------- */
const SHOP_QUICK = ['Milk', 'Bread', 'Eggs', 'Butter', 'Bananas', 'Toilet roll'];
const sheet = { kind: '', added: [], msg: '', day: 0, date: '', busy: false, opener: null };

/* ---------- 0.56.0: Money, behind the owner's 4-digit PIN. The button only shows once it's turned on in the app.
   The figures stay in memory while they're on screen and are dropped when the sheet closes (after a minute at most). ---------- */
const money = { on: false, pin: '', state: 'pin', msg: '', figures: null, updatedAt: '', timer: 0, checked: 0 };
async function checkMoney(force = false) {
  if (!conn || (!force && Date.now() - money.checked < 5 * 60 * 1000)) return;
  money.checked = Date.now();
  try { money.on = (await moneyCall(conn)).on; } catch (e) { if (e.message === 'unavailable') money.on = false; }
  const b = $('#kdMoneyBtn'); if (b) { b.hidden = !money.on; if (!b.dataset.ic) { b.dataset.ic = '1'; b.innerHTML = `${icon('lock')}Money`; } }
  if (!money.on && sheet.kind === 'money') closeSheet();
}
function moneyReset() { clearTimeout(money.timer); Object.assign(money, { pin: '', state: 'pin', msg: '', figures: null, updatedAt: '' }); }
const moneyFmt = (p) => `£${(Math.abs(Number(p) || 0) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
const shortD = (s) => { const [y, m, d] = String(s || '').split('-').map(Number); return y ? new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : ''; };
function agoLabel(iso) { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); if (!(m >= 0)) return ''; if (m < 2) return 'Updated just now'; if (m < 60) return `Updated ${m} min ago`; if (m < 48 * 60) return `Updated ${Math.round(m / 60)} h ago`; return `Updated ${Math.round(m / 1440)} days ago`; }
/* 0.59.0: how Spare compares with the plan (pay minus the whole budget) */
function planLine(diff, planned) {
  const sgn = (n) => `${n < 0 ? '-' : ''}${moneyFmt(n)}`;
  if (diff < 0) return `<p class="kd-mn__plan is-below"><b>${moneyFmt(diff)} below</b> your plan of ${sgn(planned)}</p>`;
  if (diff > 0) return `<p class="kd-mn__plan is-above"><b>${moneyFmt(diff)} above</b> your plan of ${sgn(planned)}</p>`;
  return `<p class="kd-mn__plan">Right on your plan of ${sgn(planned)}</p>`;
}
function moneySheetHtml() {
  if (money.state === 'show') {
    const f = money.figures || {};
    if (!('in' in f)) return `<h2 id="kdSheetH">${icon('lock')} Money</h2><p class="kd-sub">No figures yet. Open Hivora on your phone and they’ll appear here.</p><div class="kd-sheet__foot"><button type="button" class="kd-btn" data-sheet-close>Lock</button></div>`;
    const row = (label, val, cls = '', sub = '') => `<li class="kd-mn__row ${cls}"><span>${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ''}</span><strong>${val}</strong></li>`;
    const sgn = (n) => `${n < 0 ? '-' : ''}${moneyFmt(n)}`, hasSpare = 'spare' in f;
    // 0.69.0: the big number is the money you actually have now: pay that arrived − bills paid − spending (the phone sends
    // exactly those). Expected pay and the projection sit beside it (once migration 034 lets the database keep them);
    // Spare after budget follows as the month's plan.
    const have = 'have' in f ? f.have : f.left;
    // 0.72.0: with a bank balance typed on the phone, in / bills / spending are what changed since it, so the balance is the
    // difference (0 when there's no balance, as before)
    const bank = 'have' in f ? Math.round(have - (f.in - f.bills - f.spending)) : 0, hasExp = 'expected' in f && 'projected' in f;
    const head = `<div class="kd-mn__hero ${have < 0 ? 'is-neg' : 'is-pos'}"><small>You have now</small><strong>${sgn(have)}</strong>
        ${hasExp ? `<p class="kd-mn__exp">Coming in <b>+${moneyFmt(f.expected)}</b> · By payday <b>${sgn(f.projected)}</b></p>` : ''}</div>`;
    const plan = hasSpare ? `<div class="kd-mn__plan-box"><p class="kd-mn__plan-h">${f.spare < 0 ? 'Short after your budgets' : 'After your budgets'} <b>${sgn(f.spare)}</b></p>
        ${'budget' in f ? planLine(f.spare - (f.in - f.budget), f.in - f.budget) : ''}
        ${!f.spending && f.toCome > 0 ? `<p class="kd-mn__warn">No spending logged this month, so all ${moneyFmt(f.toCome)} of the budget still counts as to spend. Log shops in Hivora to make this accurate.</p>` : ''}</div>` : '';
    return `<h2 id="kdSheetH">${icon('lock')} Money${f.from ? ` <small class="kd-mn__when">${esc(shortD(f.from))} – ${esc(shortD(f.to))}</small>` : ''}</h2>
      ${head}
      <ul class="kd-mn kd-mn--small">
        ${bank !== 0 ? row('Bank balance', sgn(bank), '', 'typed on the phone') : ''}
        ${row(bank !== 0 ? 'Pay arrived since' : 'Pay that arrived', `+${moneyFmt(f.in)}`, 'is-in')}
        ${row(bank !== 0 ? 'Bills paid since' : 'Bills paid', `-${moneyFmt(f.bills)}`)}
        ${row(bank !== 0 ? 'Spending since' : 'Spending', `-${moneyFmt(f.spending)}`)}
        ${row('You have now', sgn(have), 'is-total')}
      </ul>
      ${plan}
      <p class="kd-sheet__msg" role="status">${esc(agoLabel(money.updatedAt))}. Locks itself in a minute.</p>
      <div class="kd-sheet__foot"><button type="button" class="kd-btn" data-sheet-close>${icon('lock')}Lock now</button></div>`;
  }
  const dots = Array.from({ length: 4 }, (_, i) => `<span class="kd-pin__dot${i < money.pin.length ? ' is-on' : ''}"></span>`).join('');
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k) => (k === '' ? '<span></span>'
    : k === 'del' ? `<button type="button" class="kd-pin__key kd-pin__key--del" data-pin-del aria-label="Delete">${icon('back')}</button>`
    : `<button type="button" class="kd-pin__key" data-pin="${k}">${k}</button>`)).join('');
  return `<h2 id="kdSheetH">${icon('lock')} Money</h2>
    <p class="kd-sub">Enter the 4-number PIN</p>
    <div class="kd-pin__dots${money.state === 'wrong' ? ' is-wrong' : ''}" aria-label="${money.pin.length} of 4 numbers entered" role="img">${dots}</div>
    <div class="kd-pin" role="group" aria-label="Number pad"${money.state === 'busy' || money.state === 'locked' ? ' aria-disabled="true"' : ''}>${keys}</div>
    <p class="kd-sheet__msg${money.msg && money.state !== 'busy' ? ' is-err' : ''}" role="status">${esc(money.msg)}</p>
    <div class="kd-sheet__foot"><button type="button" class="kd-btn" data-sheet-close>Cancel</button></div>`;
}
function moneyDraw() { const box = document.querySelector('#kdSheet .kd-sheet__box'); if (box && sheet.kind === 'money') box.innerHTML = moneySheetHtml(); }
function moneyIdle(ms) { clearTimeout(money.timer); money.timer = setTimeout(() => { if (sheet.kind === 'money') closeSheet(); }, ms); }
async function moneyKey(k) {
  if (sheet.kind !== 'money' || money.state === 'busy' || money.state === 'locked' || money.state === 'show') return;
  if (k === 'del') money.pin = money.pin.slice(0, -1); else if (money.pin.length < 4) money.pin += k;
  if (money.state === 'wrong') { money.state = 'pin'; money.msg = ''; }
  moneyIdle(30 * 1000); moneyDraw();
  if (money.pin.length < 4) return;
  money.state = 'busy'; money.msg = 'Checking…'; moneyDraw();
  let r; try { r = await moneyCall(conn, money.pin); } catch (_) { r = { ok: false, error: 'offline' }; }
  money.pin = '';
  if (r.ok) { Object.assign(money, { state: 'show', msg: '', figures: r.figures, updatedAt: r.updatedAt }); moneyIdle(60 * 1000); }
  else if (r.error === 'wrong') { money.state = 'wrong'; money.msg = r.left > 0 ? `Wrong PIN. ${r.left} ${r.left === 1 ? 'try' : 'tries'} left.` : 'Wrong PIN. Locked for 15 minutes.'; if (!r.left) money.state = 'locked'; }
  else if (r.error === 'locked') { money.state = 'locked'; money.msg = `Too many wrong PINs. Try again in ${Math.max(1, Math.ceil((r.wait || 60) / 60))} min.`; }
  else if (r.error === 'off' || r.error === 'not_premium') { money.on = false; closeSheet(); checkMoney(true); return; }
  else { money.state = 'pin'; money.msg = 'Can’t reach Hivora. Check the connection and try again.'; }
  moneyDraw();
}
document.addEventListener('click', (e) => {
  if (sheet.kind !== 'money' || !e.target.closest) return;
  const k = e.target.closest('[data-pin]'); if (k) { moneyKey(k.dataset.pin); return; }
  if (e.target.closest('[data-pin-del]')) moneyKey('del');
});
document.addEventListener('keydown', (e) => {
  if (sheet.kind !== 'money') return;
  if (/^[0-9]$/.test(e.key)) { e.preventDefault(); moneyKey(e.key); } else if (e.key === 'Backspace') { e.preventDefault(); moneyKey('del'); }
});
/* ---------- 0.60.0: Little Helpers. Give a star with the parent PIN (the same PIN as the Money button).
   The PIN is kept only while this sheet is open, so a parent can give a few stars in a row; closing it forgets the PIN.
   Stars are never taken away here: the only undo is unticking a job ticked today. ---------- */
const star = { kid: null, step: 'pick', choice: null, pin: '', okPin: '', msg: '', err: false, busy: false, timer: 0, opener: null };
const kidById = (id) => ((data.helpers && data.helpers.kids) || []).find((k) => k.id === id) || null;
function starReset() { clearTimeout(star.timer); Object.assign(star, { kid: null, step: 'pick', choice: null, pin: '', okPin: '', msg: '', err: false, busy: false, fromJob: false }); }
function starIdle(ms = 60 * 1000) { clearTimeout(star.timer); star.timer = setTimeout(() => { if (sheet.kind === 'star') closeSheet(); }, ms); }
function starPad() {
  const dots = Array.from({ length: 4 }, (_, i) => `<span class="kd-pin__dot${i < star.pin.length ? ' is-on' : ''}"></span>`).join('');
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k) => (k === '' ? '<span></span>'
    : k === 'del' ? `<button type="button" class="kd-pin__key kd-pin__key--del" data-spin-del aria-label="Delete">${icon('back')}</button>`
    : `<button type="button" class="kd-pin__key" data-spin="${k}">${k}</button>`)).join('');
  return `<div class="kd-pin__dots${star.err ? ' is-wrong' : ''}" aria-label="${star.pin.length} of 4 numbers entered" role="img">${dots}</div>
    <div class="kd-pin" role="group" aria-label="Number pad"${star.busy ? ' aria-disabled="true"' : ''}>${keys}</div>`;
}
function starSheetHtml() {
  const k = star.kid; if (!k) return '';
  const who = `<span class="kd-lh__av kd-lh__av--sm" data-colour="${esc(k.colour)}" aria-hidden="true">${esc(k.emoji || k.name.slice(0, 1).toUpperCase())}</span>`;
  const msg = `<p class="kd-sheet__msg${star.err ? ' is-err' : ''}" role="status">${esc(star.msg)}</p>`;
  if (star.step === 'done') {
    const left = Math.max(0, k.goal - k.stars);
    return `<h2 id="kdSheetH">${who} ${esc(star.msg)}</h2>
      <p class="kd-lh__big" aria-hidden="true">${icon('star', 'ic kd-star is-on')}</p>
      <p class="kd-lh__tally">${k.stars} ${k.stars === 1 ? 'star' : 'stars'} this week. ${left ? `${left} more${k.prize ? ` for ${esc(k.prize)}` : ' to the goal'}.` : `Goal reached${k.prize ? `: ${esc(k.prize)}` : ''}!`}</p>
      <div class="kd-sheet__foot"><button type="button" class="kd-btn" data-star-again>Another star</button><button type="button" class="kd-btn kd-btn--main" data-sheet-close>Done</button></div>`;
  }
  if (star.step === 'pin') {
    return `<h2 id="kdSheetH">${who} ${esc(star.choice.source === 'job' && (k.jobsDone || []).some((j) => j.toLowerCase() === star.choice.name.toLowerCase()) ? `Untick ${star.choice.name}` : `A star for ${k.name}`)}</h2>
      <p class="kd-sub">Grown-ups: enter the 4-number PIN</p>${starPad()}${msg}
      <div class="kd-sheet__foot"><button type="button" class="kd-btn" data-star-back>Back</button></div>`;
  }
  const done = new Set((k.jobsDone || []).map((j) => j.toLowerCase()));
  const jobs = k.jobs.length ? `<p class="kd-sub">Jobs today</p><div class="kd-chips">${k.jobs.map((j) => { const on = done.has(j.toLowerCase());
    return `<button type="button" class="kd-chip kd-chip--job${on ? ' is-on' : ''}" data-star-pick="${esc(j)}" data-source="job" aria-pressed="${on}">${on ? icon('check') : `<span class="kd-pic" aria-hidden="true">${jobPicture(j)}</span>`}${esc(j)}</button>`; }).join('')}</div>` : '';
  const noPin = data.helpers && !data.helpers.pin && data.helpers.starPin !== false ? '<p class="kd-sheet__msg is-err">Set a parent PIN first: on your phone, Settings › Paired displays › Money on the display. The same PIN works here.</p>' : '';
  return `<h2 id="kdSheetH">${who} A star for ${esc(k.name)}</h2>${noPin}
    ${jobs}<p class="kd-sub">What for?</p>
    <div class="kd-chips">${REASONS.slice(0, 8).map((r) => `<button type="button" class="kd-chip" data-star-pick="${esc(r)}" data-source=""><span class="kd-pic" aria-hidden="true">${jobPicture(r)}</span>${esc(r)}</button>`).join('')}</div>${noPin ? '' : msg}
    <div class="kd-sheet__foot"><button type="button" class="kd-btn" data-sheet-close>Cancel</button></div>`;
}
function starDraw() { const box = document.querySelector('#kdSheet .kd-sheet__box'); if (box && sheet.kind === 'star') { box.innerHTML = starSheetHtml(); const f = box.querySelector('[data-spin], [data-star-pick], [data-star-again]'); if (f) f.focus({ preventScroll: true }); } }
async function starSend(pin) {
  const k = star.kid; const c = star.choice; if (!k || !c || star.busy) return;
  star.busy = true; star.err = false; star.msg = 'Saving…'; starDraw();
  let r;
  const noPinNeeded = data.helpers && data.helpers.starPin === false;
  try { r = conn ? await giveStar(conn, pin, k.id, c.name, c.source) : (pin === '1234' || noPinNeeded ? { ok: true, removed: c.source === 'job' && (k.jobsDone || []).some((j) => j.toLowerCase() === c.name.toLowerCase()) } : { ok: false, error: 'wrong', left: 4 }); }
  catch (_) { r = { ok: false, error: 'offline' }; }
  star.busy = false; star.pin = '';
  if (r.ok) {
    star.okPin = pin;
    const jd = (k.jobsDone || []).filter((j) => j.toLowerCase() !== c.name.toLowerCase());
    if (r.removed) { Object.assign(k, { stars: Math.max(0, k.stars - 1), today: Math.max(0, k.today - 1), jobsDone: jd }); star.step = 'pick'; star.err = false; star.msg = `Unticked ${c.name}.`; }
    else { Object.assign(k, { stars: k.stars + 1, today: k.today + 1, jobsDone: c.source === 'job' ? [...jd, c.name] : k.jobsDone }); star.step = 'done'; star.msg = `Star for ${k.name}!`; starParty(k, c.name); }
    render(); if (conn) refresh();
    if (noPinNeeded && star.fromJob) { closeSheet(); return; }   // 0.105.0: a job tapped on the board just ticks (the party says so)
  } else if (r.error === 'wrong') { star.okPin = ''; star.step = 'pin'; star.err = true; star.msg = r.left > 0 ? `Wrong PIN. ${r.left} ${r.left === 1 ? 'try' : 'tries'} left.` : 'Wrong PIN. Locked for 15 minutes.'; }
  else if (r.error === 'locked') { star.okPin = ''; star.step = 'pin'; star.err = true; star.msg = `Too many wrong PINs. Try again in ${Math.max(1, Math.ceil((r.wait || 60) / 60))} min.`; }
  else if (r.error === 'no_pin') { star.okPin = ''; star.step = 'pick'; star.err = true; star.msg = 'No parent PIN yet. On your phone: Settings › Paired displays › Money on the display.'; if (data.helpers) data.helpers.pin = false; }
  else if (r.error === 'no_child' || r.error === 'not_premium') { closeSheet(); if (conn) refresh(); return; }
  else { star.step = star.okPin ? 'pick' : 'pin'; star.err = true; star.msg = 'Can’t reach Hivora. Check the connection and try again.'; }
  starIdle(); starDraw();
}
/* 0.105.0: the star party. A big spinning star, the child's picture bouncing, a cheer and confetti, for about 4 seconds
   (tap anywhere to skip). Reaching the goal gets a bigger one. Calm (no movement) when the device asks for less motion. */
const CONFETTI = ['⭐', '🌟', '✨', '🎉', '🎊', '💛', '🥳', '🍭'];
function starParty(k, what) {
  const old = document.getElementById('kdParty'); if (old) old.remove();
  const cheer = starCheer(k);
  const bits = Array.from({ length: cheer.goal ? 46 : 30 }, (_, i) => `<span class="kd-party__bit" style="--x:${(i * 37) % 100}vw;--d:${((i * 53) % 90) / 100}s;--r:${(i * 71) % 360}deg;--s:${0.8 + ((i * 29) % 10) / 10}">${CONFETTI[i % CONFETTI.length]}</span>`).join('');
  const el = document.createElement('div'); el.id = 'kdParty'; el.className = `kd-party${cheer.goal ? ' is-goal' : ''}`; el.setAttribute('role', 'status');
  el.innerHTML = `${bits}<div class="kd-party__mid"><div class="kd-party__star">${icon('star', 'ic kd-star is-on')}</div>
    <div class="kd-party__kid" aria-hidden="true">${esc(k.emoji || k.name.slice(0, 1).toUpperCase())}</div>
    <p class="kd-party__big">${esc(cheer.big)}</p><p class="kd-party__small">${what ? `${jobPicture(what)} ${esc(what)} · ` : ''}${esc(cheer.small)}</p></div>`;
  document.body.appendChild(el);
  const done = () => { el.remove(); };
  el.addEventListener('click', done);
  setTimeout(done, cheer.goal ? 5500 : 4000);
}
function starPick(name, source) {
  star.choice = { name, source }; star.err = false; star.msg = '';
  if (star.okPin) { starSend(star.okPin); return; }
  if (data.helpers && data.helpers.starPin === false) { starSend(''); return; }   // 0.105.0: no PIN for stars (migration 044)
  star.step = 'pin'; star.pin = ''; starIdle(30 * 1000); starDraw();
}
function starKey(k) {
  if (sheet.kind !== 'star' || star.step !== 'pin' || star.busy) return;
  if (k === 'del') star.pin = star.pin.slice(0, -1); else if (star.pin.length < 4) star.pin += k;
  if (star.err) { star.err = false; star.msg = ''; }
  starIdle(30 * 1000);
  if (star.pin.length === 4) starSend(star.pin); else starDraw();
}
document.addEventListener('click', (e) => {
  if (!e.target.closest) return;
  const job = e.target.closest('[data-star-job]');
  if (job) { const k = kidById(job.dataset.starJob); if (!k) return; starReset(); star.kid = k; star.opener = k.id; star.fromJob = true; openSheet('star'); starIdle(); starPick(job.dataset.job, 'job'); return; }
  const give = e.target.closest('[data-star]');
  if (give) { const k = kidById(give.dataset.star); if (!k) return; starReset(); star.kid = k; star.opener = give.dataset.star; openSheet('star'); starIdle(); return; }
  if (sheet.kind !== 'star') return;
  const p = e.target.closest('[data-star-pick]'); if (p) { starPick(p.dataset.starPick, p.dataset.source === 'job' ? 'job' : ''); return; }
  const key = e.target.closest('[data-spin]'); if (key) { starKey(key.dataset.spin); return; }
  if (e.target.closest('[data-spin-del]')) { starKey('del'); return; }
  if (e.target.closest('[data-star-back]')) { star.step = 'pick'; star.pin = ''; star.err = false; star.msg = ''; starDraw(); return; }
  if (e.target.closest('[data-star-again]')) { star.step = 'pick'; star.msg = ''; star.err = false; starIdle(); starDraw(); }
});
document.addEventListener('keydown', (e) => {
  if (sheet.kind !== 'star' || star.step !== 'pin') return;
  if (/^[0-9]$/.test(e.key)) { e.preventDefault(); starKey(e.key); } else if (e.key === 'Backspace') { e.preventDefault(); starKey('del'); }
});
const dayChoices = () => Array.from({ length: 7 }, (_, i) => { const d = new Date(now()); d.setDate(d.getDate() + i); return { i, date: ymd(d), label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' }) }; });
function sheetHtml() {
  if (sheet.kind === 'money') return moneySheetHtml();
  if (sheet.kind === 'star') return starSheetHtml();
  if (sheet.kind === 'theme') {
    const cur = (() => { try { return localStorage.getItem(LOOK_KEY) || window.__kdLook || 'auto'; } catch (_) { return window.__kdLook || 'auto'; } })();
    const size = savedSize();
    return `<h2 id="kdSheetH">Theme and size for this display</h2>
      <p class="kd-sub">Text size</p>
      <div class="kd-sizes" role="radiogroup" aria-label="Text size">${SIZES.map(([k, n, sub]) => `<button type="button" class="kd-chip${k === size ? ' is-on' : ''}" role="radio" aria-checked="${k === size}" data-size="${k}" title="${esc(sub)}">${esc(n)}</button>`).join('')}</div>
      <p class="kd-sub">Theme</p>
      <div class="kd-themes" role="radiogroup" aria-label="Theme">${DISPLAY_THEMES.map((t) => `<button type="button" class="kd-theme" role="radio" aria-checked="${t.id === cur}" data-look="${t.id}">
        <span class="kd-theme__sw" style="background:${t.bg}" aria-hidden="true"><span class="kd-theme__card" style="background:${t.card}"></span><span class="kd-theme__dot" style="background:${t.accent}"></span></span>
        <strong>${esc(t.name)}</strong><small>${esc(t.sub)}</small></button>`).join('')}</div>
      <p class="kd-sheet__msg" role="status">Saved on this display. The night clock still comes on at night.</p>
      <div class="kd-sheet__foot"><button type="button" class="kd-btn" data-sheet-close>Done</button></div>`;
  }
  if (sheet.kind === 'stock') {   // 0.107.0: add to kitchen stock (the aisle is guessed from the name until you pick one)
    return `<h2 id="kdSheetH">Add to the kitchen</h2>
      <form class="kd-form kd-form--stock" data-form="stock">
        <input class="kd-input" id="kdStockName" maxlength="80" autocomplete="off" enterkeyhint="done" placeholder="What have you got? e.g. Baked beans" aria-label="Item">
        <div class="kd-chips kd-chips--aisle" role="radiogroup" aria-label="Aisle">${SHOP_CATEGORIES.map((c) => `<button type="button" class="kd-chip${c.key === sheet.cat ? ' is-on' : ''}" role="radio" aria-checked="${c.key === sheet.cat}" data-stock-cat="${c.key}">${esc(c.label)}</button>`).join('')}</div>
        <div class="kd-stockadd__row"><span class="kd-sub">How many</span>
          <span class="kd-stock__pm"><button type="button" class="kd-pm" data-stock-n="-1" aria-label="One fewer"${sheet.count > 1 ? '' : ' disabled'}>${icon('minus')}</button><strong id="kdStockCount" aria-live="polite">${sheet.count}</strong><button type="button" class="kd-pm" data-stock-n="1" aria-label="One more">${icon('plus')}</button></span>
          <button class="kd-go" type="submit">Add</button></div>
      </form>
      <p class="kd-sheet__msg" role="status">${esc(sheet.msg)}</p>
      <div class="kd-sheet__foot"><button type="button" class="kd-btn" data-sheet-close>Done</button></div>`;
  }
  if (sheet.kind === 'shop') {
    return `<h2 id="kdSheetH">Add to the shopping list</h2>
      <form class="kd-form" data-form="shop"><input class="kd-input" id="kdAddName" maxlength="80" autocomplete="off" enterkeyhint="done" placeholder="What do you need?" aria-label="Item"><button class="kd-go" type="submit">Add</button></form>
      <div class="kd-chips" aria-label="Quick add">${SHOP_QUICK.map((q) => `<button type="button" class="kd-chip" data-quick="${esc(q)}">${esc(q)}</button>`).join('')}</div>
      <p class="kd-sheet__msg" role="status">${esc(sheet.msg)}</p>
      <div class="kd-sheet__foot"><button type="button" class="kd-btn" data-sheet-close>Done</button></div>`;
  }
  if (sheet.kind === 'meal') return mealSheetHtml();
  const days = dayChoices();
  return `<h2 id="kdSheetH">Add to the calendar</h2>
    <form class="kd-form kd-form--event" data-form="event">
      <input class="kd-input" id="kdAddTitle" maxlength="120" autocomplete="off" enterkeyhint="done" placeholder="What’s happening?" aria-label="What’s happening">
      ${sheet.date ? `<p class="kd-sub kd-sheet__on">On ${esc(dayHeading(sheet.date, ymd(now())).title)}</p>` : `<div class="kd-chips" role="radiogroup" aria-label="Day">${days.map((d) => `<button type="button" class="kd-chip${d.i === sheet.day ? ' is-on' : ''}" role="radio" aria-checked="${d.i === sheet.day}" data-day="${d.i}">${esc(d.label)}</button>`).join('')}</div>`}
      <label class="kd-time"><span>Time</span><input class="kd-input kd-input--time" id="kdAddTime" type="time" aria-label="Time (leave empty for all day)"><small>Leave empty for all day</small></label>
      <button class="kd-go" type="submit">Add</button>
    </form>
    <p class="kd-sheet__msg" role="status">${esc(sheet.msg)}</p>
    <div class="kd-sheet__foot"><button type="button" class="kd-btn" data-sheet-close>Cancel</button></div>`;
}
/* 0.110.0: plan a meal from the Meals page: tap a box, type it or tap an idea, Save. Clear takes it off. */
const MEAL_IDEAS = {
  breakfast: ['Cereal', 'Toast', 'Porridge', 'Eggs on toast', 'Pancakes', 'Fry-up', 'Yoghurt & fruit', 'Bacon sandwiches'],
  lunch: ['Sandwiches', 'Soup', 'Beans on toast', 'Wraps', 'Jacket potatoes', 'Leftovers', 'Cheese toasties', 'Pasta salad'],
  dinner: ['Spag bol', 'Chilli', 'Roast dinner', 'Curry', 'Pizza', 'Fish & chips', 'Sausage & mash', 'Stir fry', 'Pasta bake', 'Shepherd’s pie'],
};
const SLOT_NAME = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Tea' };
function mealAt(day, slot) { const m = (data.mealPlan || []).find((x) => x && x.kind === 'plan' && (x.date || x.day) === day && x.slot === slot && x.title); return m ? { title: m.title, note: m.note || '' } : null; }
function mealIdeas(slot, cur) {
  const recent = (data.mealPlan || []).filter((m) => m && m.kind === 'plan' && m.slot === slot && m.title).map((m) => m.title);
  const seen = new Set(); const out = [];
  for (const t of [...recent, ...(MEAL_IDEAS[slot] || [])]) { const k = t.toLowerCase(); if (seen.has(k) || (cur && k === cur.title.toLowerCase())) continue; seen.add(k); out.push(t); if (out.length >= 10) break; }
  return out;
}
function mealSheetHtml() {
  const h = dayHeading(sheet.mday, ymd(now())).title; const cur = sheet.mcur; const nm = SLOT_NAME[sheet.mslot];
  return `<h2 id="kdSheetH">${esc(nm)} · ${esc(h)}</h2>
    <form class="kd-form" data-form="meal"><input class="kd-input" id="kdMealName" maxlength="80" autocomplete="off" enterkeyhint="done" value="${esc(cur ? cur.title : '')}" placeholder="What’s for ${esc(nm.toLowerCase())}?" aria-label="Meal"><button class="kd-go" type="submit">Save</button></form>
    <p class="kd-sub">Ideas</p>
    <div class="kd-chips" aria-label="Meal ideas">${mealIdeas(sheet.mslot, cur).map((t) => `<button type="button" class="kd-chip" data-meal-idea="${esc(t)}">${esc(t)}</button>`).join('')}</div>
    <p class="kd-sheet__msg" role="status">${esc(sheet.msg)}</p>
    <div class="kd-sheet__foot">${cur ? '<button type="button" class="kd-btn kd-btn--clear" data-meal-clear>Clear this meal</button>' : ''}<button type="button" class="kd-btn" data-sheet-close>Cancel</button></div>`;
}
async function saveMeal(title) {
  if (sheet.busy || sheet.kind !== 'meal') return; sheet.busy = true;
  const { mday: day, mslot: slot, mcur: cur } = sheet; const t = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const note = cur && t && cur.title.toLowerCase() === t.toLowerCase() ? cur.note : '';
  const local = () => {
    const rest = (data.mealPlan || []).filter((m) => !(m && m.kind === 'plan' && (m.date || m.day) === day && m.slot === slot));
    data.mealPlan = t ? [...rest, { id: `m${Date.now()}`, kind: 'plan', date: day, slot, title: t, note }] : rest;
    if (day === ymd(now()) && data.meals) data.meals = { ...data.meals, [slot]: t ? { title: t, note } : null };
  };
  try {
    if (conn) await planMeal(conn, { day, slot, title: t, note });
    local(); render(); closeSheet(); if (conn) refresh();
  } catch (e) {
    sheet.busy = false;
    sheetMsg(e && /not_found|function|42883|PGRST202/i.test(String((e && (e.message || e.code)) || '')) ? 'Planning meals from the display isn’t switched on yet. Plan it on your phone for now.' : 'Couldn’t save that. Check the connection and try again.', true);
  } finally { sheet.busy = false; }
}
function openSheet(kind, opener) {
  if (kind === 'money') { if (!money.on) return; moneyReset(); moneyIdle(30 * 1000); }
  const date = opener && opener.dataset && /^\d{4}-\d{2}-\d{2}$/.test(opener.dataset.date || '') ? opener.dataset.date : '';
  Object.assign(sheet, { kind, added: [], msg: '', day: 0, date, busy: false, opener, cat: 'other', catPicked: false, count: 1 });
  if (kind === 'meal') Object.assign(sheet, { mday: opener.dataset.mealDay, mslot: opener.dataset.mealSlot, mcur: mealAt(opener.dataset.mealDay, opener.dataset.mealSlot) });
  const host = $('#kdSheet'); host.innerHTML = `<div class="kd-sheet__box${kind === 'theme' ? ' kd-sheet__box--wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="kdSheetH">${sheetHtml()}</div>`; host.hidden = false;
  const f = host.querySelector('.kd-input') || host.querySelector('[aria-checked="true"]') || host.querySelector('[data-pin]') || host.querySelector('[data-star-pick]'); if (f) f.focus();
}
function closeSheet() { if (sheet.kind === 'money') moneyReset(); const starOpener = sheet.kind === 'star' ? star.opener : ''; if (sheet.kind === 'star') starReset(); const host = $('#kdSheet'); host.hidden = true; host.innerHTML = ''; const o = sheet.opener && (sheet.kind === 'meal' ? document.querySelector(`[data-meal-day="${sheet.mday}"][data-meal-slot="${sheet.mslot}"]`) : document.querySelector(`[data-add="${sheet.kind}"]`)); sheet.kind = ''; if (o) o.focus(); else if (starOpener) { const b = document.querySelector(`[data-star="${CSS.escape(starOpener)}"]`); if (b) b.focus(); } }
function sheetMsg(m, err = false) { sheet.msg = m; const el = document.querySelector('.kd-sheet__msg'); if (el) { el.textContent = m; el.classList.toggle('is-err', err); } }
async function addShopItem(name) {
  const nm = String(name || '').replace(/\s+/g, ' ').trim(); if (!nm || sheet.busy) return false;
  sheet.busy = true;
  try {
    if (conn) { await addShopping(conn, nm); refresh(); }
    else { data.shopping = [{ id: `s${Date.now()}`, name: nm, got: false }, ...(data.shopping || [])]; render(); }
    sheet.added.push(nm); sheetMsg(`Added: ${sheet.added.join(', ')}`); return true;
  } catch (_) { sheetMsg(`Couldn’t add ${nm}. Check the connection and try again.`, true); return false; }
  finally { sheet.busy = false; }
}
function stockSheetRedraw() {
  document.querySelectorAll('[data-stock-cat]').forEach((b) => { const on = b.dataset.stockCat === sheet.cat; b.classList.toggle('is-on', on); b.setAttribute('aria-checked', String(on)); });
  const c = $('#kdStockCount'); if (c) c.textContent = String(sheet.count);
  const m = document.querySelector('[data-stock-n="-1"]'); if (m) m.disabled = sheet.count <= 1;
}
async function addStockItem() {
  const i = $('#kdStockName'); const nm = i ? i.value.replace(/\s+/g, ' ').trim() : '';
  if (!nm) { sheetMsg('Type what you’ve got first.', true); if (i) i.focus(); return; }
  if (sheet.busy) return; sheet.busy = true;
  const cat = sheet.catPicked ? sheet.cat : guessCategory(nm); const n = sheet.count;
  try {
    let merged = false;
    if (conn) { merged = (await addStock(conn, { name: nm, cat, count: n })).merged; refresh(); }
    else {
      const list = data.stock || (data.stock = []); const same = list.find((x) => x.title.toLowerCase() === nm.toLowerCase());
      if (same) { same.count = Math.min(999, (same.count || 0) + n); merged = true; } else list.push({ id: `k${Date.now()}`, kind: 'stock', title: nm, count: n, cat });
      render();
    }
    sheet.added.push(`${nm}${n > 1 ? ` ×${n}` : ''}`); sheetMsg(`${merged ? 'Topped up' : 'Added'}: ${sheet.added.join(', ')}`);
    i.value = ''; i.focus(); Object.assign(sheet, { cat: 'other', catPicked: false, count: 1 }); stockSheetRedraw();
  } catch (e) { sheetMsg(e && /not_found|function|42883/i.test(String(e.message)) ? 'Adding from the display isn’t switched on yet. Add it on your phone for now.' : `Couldn’t add ${nm}. Check the connection and try again.`, true); }
  finally { sheet.busy = false; }
}
async function addEventItem() {
  const t = $('#kdAddTitle'); const title = t ? t.value.replace(/\s+/g, ' ').trim() : '';
  if (!title) { sheetMsg('Type what’s happening first.', true); if (t) t.focus(); return; }
  if (sheet.busy) return; sheet.busy = true;
  const d = sheet.date ? { date: sheet.date, i: -1, label: '' } : dayChoices()[sheet.day]; const time = ($('#kdAddTime') || {}).value || '';
  try {
    if (conn) { await addEvent(conn, { title, date: d.date, time }); refresh(); }
    else {
      data.events = [...(data.events || []), { id: `e${Date.now()}`, kind: 'event', title, date: d.date, time, repeat: '' }];
      if (d.i >= 0) data.upcoming = [{ id: `u${Date.now()}`, day: d.i === 0 ? '' : d.label, time, label: title }, ...(data.upcoming || [])];
      render();
    }
    closeSheet();
  } catch (_) { sheet.busy = false; sheetMsg('Couldn’t add that. Check the connection and try again.', true); }
  finally { sheet.busy = false; }
}
document.addEventListener('click', (e) => {
  const add = e.target.closest('[data-add]'); if (add) { openSheet(add.dataset.add, add); return; }
  if (!sheet.kind) return;
  if (e.target.closest('[data-sheet-close]') || e.target.id === 'kdSheet') { closeSheet(); return; }
  const q = e.target.closest('[data-quick]'); if (q) { addShopItem(q.dataset.quick); return; }
  const mi = e.target.closest('[data-meal-idea]'); if (mi) { saveMeal(mi.dataset.mealIdea); return; }
  if (e.target.closest('[data-meal-clear]')) { saveMeal(''); return; }
  const sz = e.target.closest('[data-size]');
  if (sz) { setSize(sz.dataset.size); document.querySelectorAll('[data-size]').forEach((b) => { const on = b === sz; b.classList.toggle('is-on', on); b.setAttribute('aria-checked', String(on)); }); return; }
  const lk = e.target.closest('[data-look]');
  if (lk) { setLook(lk.dataset.look); document.querySelectorAll('[data-look]').forEach((b) => b.setAttribute('aria-checked', String(b === lk))); return; }
  const sc = e.target.closest('[data-stock-cat]'); if (sc) { sheet.cat = sc.dataset.stockCat; sheet.catPicked = true; stockSheetRedraw(); return; }
  const sn = e.target.closest('[data-stock-n]'); if (sn) { sheet.count = Math.max(1, Math.min(99, sheet.count + Number(sn.dataset.stockN))); stockSheetRedraw(); return; }
  const day = e.target.closest('[data-day]');
  if (day) { sheet.day = Number(day.dataset.day); document.querySelectorAll('[data-day]').forEach((b) => { const on = b === day; b.classList.toggle('is-on', on); b.setAttribute('aria-checked', String(on)); }); }
});
document.addEventListener('submit', async (e) => {
  const f = e.target.closest('[data-form]'); if (!f) return; e.preventDefault();
  if (f.dataset.form === 'meal') { const i = $('#kdMealName'); const v = i ? i.value.replace(/\s+/g, ' ').trim() : ''; if (!v) { sheetMsg('Type a meal, or tap one of the ideas.', true); if (i) i.focus(); return; } saveMeal(v); return; }
  if (f.dataset.form === 'shop') { const i = $('#kdAddName'); if (await addShopItem(i.value)) { i.value = ''; i.focus(); } }
  else if (f.dataset.form === 'stock') addStockItem();
  else addEventItem();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheet.kind) closeSheet(); });
// 0.107.0: the aisle follows what you type ("Milk" → Dairy & eggs) until you pick one yourself
document.addEventListener('input', (e) => { if (e.target && e.target.id === 'kdStockName' && !sheet.catPicked) { sheet.cat = guessCategory(e.target.value); stockSheetRedraw(); } });

/* ---------- 0.104.0 pages: tabs, calendar, kitchen stock, and back to Today after 2 minutes untouched ---------- */
document.addEventListener('pointerdown', () => { lastTouch = Date.now(); }, true);
document.addEventListener('keydown', () => { lastTouch = Date.now(); }, true);
setInterval(() => {
  if (page !== 'today' && !sheet.kind && Date.now() - lastTouch > (window.__kdIdleMs || IDLE_BACK_MS)) { page = 'today'; calOffset = 0; calSel = ''; stockAsk = ''; render(); }
}, 1000);
document.addEventListener('click', async (e) => {
  if (!e.target.closest) return;
  const pg = e.target.closest('[data-page]'); if (pg) { goPage(pg.dataset.page); return; }
  const mc = e.target.closest('[data-meal-day]'); if (mc && !sheet.kind) { openSheet('meal', mc); return; }
  const ks = e.target.closest('[data-kid-sel]'); if (ks) { kidSel = ks.dataset.kidSel; render(); return; }
  const mv = e.target.closest('[data-cal-move]'); if (mv) { calOffset = Math.max(-12, Math.min(12, calOffset + Number(mv.dataset.calMove))); calSel = ''; render(); const again = document.querySelector(`[data-cal-move="${mv.dataset.calMove}"]`); if (again) again.focus({ preventScroll: true }); return; }
  if (e.target.closest('[data-cal-today]')) { calOffset = 0; calSel = ''; render(); return; }
  const day = e.target.closest('[data-cal-day]');
  if (day) {
    calSel = day.dataset.calDay; const t = ymd(now()); const mo = monthOf(t, calOffset);
    if (!calSel.startsWith(`${mo.y}-${String(mo.m).padStart(2, '0')}`)) { const [y, m] = calSel.split('-').map(Number); calOffset = (y - +t.slice(0, 4)) * 12 + (m - +t.slice(5, 7)); }
    render(); const again = document.querySelector(`[data-cal-day="${calSel}"]`); if (again) again.focus({ preventScroll: true }); return;
  }
  const st = e.target.closest('[data-stock]');
  if (st) {
    const it = (data.stock || []).find((x) => x.id === st.dataset.stock); if (!it) return;
    const before = it.count || 0; const next = Math.max(0, Math.min(999, before + Number(st.dataset.step)));
    if (next === before) return;
    it.count = next; stockAsk = next === 0 ? it.id : ''; render();
    const again = document.querySelector(`[data-stock="${CSS.escape(it.id)}"][data-step="${st.dataset.step}"]`) || document.querySelector('[data-stock-shop]'); if (again) again.focus({ preventScroll: true });
    if (!conn || status.kind === 'pairing') return;
    try { await setStock(conn, it, next); if (status.kind === 'save') status = { kind: 'live' }; }
    catch (_) { it.count = before; stockAsk = ''; status = { kind: 'save' }; render(); }
    return;
  }
  if (e.target.closest('[data-stock-no]')) { stockAsk = ''; render(); return; }
  const ss = e.target.closest('[data-stock-shop]');
  if (ss) {
    const it = (data.stock || []).find((x) => x.id === ss.dataset.stockShop); stockAsk = ''; if (!it) { render(); return; }
    if (!(data.shopping || []).some((s) => !s.got && s.name.toLowerCase() === it.title.toLowerCase())) {
      try { if (conn) { await addShopping(conn, it.title); refresh(); } else { data.shopping = [{ id: `s${Date.now()}`, name: it.title, got: false }, ...(data.shopping || [])]; } }
      catch (_) { status = { kind: 'save' }; }
    }
    render();
  }
});

window.HivoraDisplay = { get data() { return data; }, render, checkMoney: () => checkMoney(true), get money() { return money; }, get star() { return star; } };   // for tests

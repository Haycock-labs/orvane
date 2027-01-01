/* ==========================================================================
   Hivora — Kitchen Display pages (0.104.0): pure logic for Calendar, Chores & stars and Shopping & kitchen.
   No DOM, no network (tests/display_pages_logic_test.mjs). Items are in the app's own shape (mapping.js fromRow).
   ========================================================================== */
import { onOrAfter, addDays, nextOccurrence } from './recur.js';
import { choreStatus, advance } from './household-logic.js';
import { SHOP_CATEGORIES, SHOP_CATEGORY_KEYS } from './shopping-logic.js';

export const PAGES = [['today', 'Today'], ['cal', 'Calendar'], ['meals', 'Meals'], ['chores', 'Chores'], ['kids', 'Kids'], ['shop', 'Shopping & kitchen']];   // 0.106.0 kids: only shown when there are kids (named after the child when there's one); 0.107.1 Meals, and Chores without the stars
export const PAGE_IDS = PAGES.map(([k]) => k);
export const IDLE_BACK_MS = 2 * 60 * 1000;   // a page other than Today goes back to Today after 2 minutes untouched

const pad2 = (n) => String(n).padStart(2, '0');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const parts = (s) => s.split('-').map(Number);
const dow = (s) => { const [y, m, d] = parts(s); return new Date(y, m - 1, d).getDay(); };

/** "January 2027" for a month offset from today's month (0 = this month). → { y, m (1–12), label, first: 'YYYY-MM-01' } */
export function monthOf(today, offset = 0) {
  const [y, m] = parts(today); const t = new Date(y, m - 1 + offset, 1);
  const yy = t.getFullYear(), mm = t.getMonth() + 1;
  return { y: yy, m: mm, label: `${MONTHS[mm - 1]} ${yy}`, first: `${yy}-${pad2(mm)}-01` };
}

/** The month as whole weeks, Monday first: [[{ date, day, inMonth }, ×7], …] (5 or 6 rows). */
export function monthGrid(y, m) {
  const first = `${y}-${pad2(m)}-01`;
  const back = (dow(first) + 6) % 7;                                         // days before the 1st to reach a Monday
  const days = new Date(y, m, 0).getDate();
  const rows = Math.ceil((back + days) / 7);
  const out = [];
  let d = addDays(first, -back);
  for (let r = 0; r < rows; r++) {
    const week = [];
    for (let i = 0; i < 7; i++) { const [yy, mm, dd] = parts(d); week.push({ date: d, day: dd, inMonth: yy === y && mm === m }); d = addDays(d, 1); }
    out.push(week);
  }
  return out;
}

/** Everything on each day from `from` to `to` (inclusive): appointments and reminders (repeats expanded; bills never come
 *  to the display), plus that day's dinner from the meal plan. → { 'YYYY-MM-DD': [{ id, title, time, kind }] } sorted by time. */
export function eventsByDay({ reminders = [], meals = [] } = {}, from, to) {
  const out = {};
  const put = (d, e) => { (out[d] = out[d] || []).push(e); };
  for (const r of reminders || []) {
    if (!r || r.kind === 'bill' || !r.date || !r.title) continue;
    if (!r.repeat) { if (!r.done && r.date >= from && r.date <= to) put(r.date, { id: r.id, title: r.title, time: r.time || '', kind: r.kind === 'event' || r.kind === 'appointment' ? 'event' : 'reminder' }); continue; }
    let d = onOrAfter(r.date, r.repeat, from); let guard = 0;
    while (d && d <= to && d >= from && guard++ < 62) {
      put(d, { id: r.id, title: r.title, time: r.time || '', kind: 'event', repeat: true });
      const n = nextOccurrence(r.date, r.repeat, d); if (!n || n <= d) break; d = n;
    }
  }
  for (const m of meals || []) {
    if (!m || m.kind !== 'plan' || !m.title || m.slot !== 'dinner') continue;
    const d = m.date || m.day; if (d >= from && d <= to) put(d, { id: m.id, title: m.title, time: '', kind: 'meal' });
  }
  for (const d of Object.keys(out)) {
    out[d].sort((a, b) => (a.kind === 'meal') - (b.kind === 'meal') || (a.time || '00:00').localeCompare(b.time || '00:00') || a.title.localeCompare(b.title));
  }
  return out;
}

/** "Friday 1 January" + "Today" / "Tomorrow" / "Yesterday" / "" for the day panel. */
export function dayHeading(date, today) {
  const [, m, d] = parts(date);
  const rel = date === today ? 'Today' : date === addDays(today, 1) ? 'Tomorrow' : date === addDays(today, -1) ? 'Yesterday' : '';
  return { title: `${DAYS[dow(date)]} ${d} ${MONTHS[m - 1]}`, rel };
}

/** Chores coming up after today, within the next 7 days (not done), soonest first, each with a short day ("Sat"). */
export function choresAhead(household, today, days = 7) {
  const end = addDays(today, days);
  return (household || []).filter((c) => c && c.kind === 'chore' && !c.done && c.due && c.due > today && c.due <= end && choreStatus(c, today).state !== 'done')
    .sort((a, b) => a.due.localeCompare(b.due) || a.title.localeCompare(b.title))
    .map((c) => ({ id: c.id, title: c.title, due: c.due, day: c.due === addDays(today, 1) ? 'Tomorrow' : SHORT[dow(c.due)] }));
}

/** Kitchen stock for the display: by aisle (in the app's aisle order), A–Z inside each, run-out items last.
 *  → [{ id, ownerId, title, count, cat, aisle, flag: 'out' | 'last' | '' }] */
export function stockRows(stock) {
  const items = (stock || []).filter((s) => s && s.kind === 'stock' && s.title);
  const order = (k) => { const i = SHOP_CATEGORY_KEYS.indexOf(k); return i < 0 ? SHOP_CATEGORY_KEYS.length : i; };
  const label = (k) => (SHOP_CATEGORIES.find((c) => c.key === k) || SHOP_CATEGORIES[SHOP_CATEGORIES.length - 1]).label;
  return items
    .map((s) => ({ id: s.id, ownerId: s.ownerId || '', title: s.title, count: Math.max(0, Math.min(999, Math.round(Number(s.count) || 0))), cat: SHOP_CATEGORY_KEYS.includes(s.cat) ? s.cat : 'other' }))
    .sort((a, b) => (a.count === 0) - (b.count === 0) || order(a.cat) - order(b.cat) || a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }))
    .map((s) => ({ ...s, aisle: label(s.cat), flag: s.count === 0 ? 'out' : s.count === 1 ? 'last' : '' }));
}

/** The Today page's shopping card shows every item still to get, and only the first few already-got ones;
 *  the rest is "+N more" (a button to the Shopping & kitchen page) instead of a row cut off at the bottom. */
export function todayShopping(items, gotMax = 3) {
  const need = (items || []).filter((i) => !i.got), got = (items || []).filter((i) => i.got);
  return { need, got: got.slice(0, gotMax), moreGot: Math.max(0, got.length - gotMax), gotCount: got.length };
}

/** Numbers on the tabs: chores + kids' jobs still to do today, and shopping items still to get. */
export function tabCounts(data) {
  const chores = (data.chores || []).filter((c) => !c.done).length;
  const kids = ((data.helpers && data.helpers.kids) || []).reduce((n, k) => n + (k.jobs || []).filter((j) => !(k.jobsDone || []).some((d) => d.toLowerCase() === j.toLowerCase())).length, 0);
  return { chores, kids, shop: (data.shopping || []).filter((i) => !i.got).length };
}

/* ---------- 0.105.0 kids: pictures on jobs and reasons, and the star party ---------- */
const PICTURES = [
  [/coffee|\btea\b|brew/, '☕'], [/cook|bake|tea on|make dinner/, '🍳'], [/iron/, '👔'], [/\bcar\b|petrol/, '🚗'], [/walk/, '🐕'], [/\bbeds?\b|sheets/, '🛏️'], [/bath|toilet|loo/, '🛁'], [/wash on|laundry|washing/, '🧺'],
  [/teeth|tooth/, '🪥'], [/\bbed\b|bedtime|sleep/, '🛏️'], [/toy|lego/, '🧸'], [/table|plate|dish|cutlery/, '🍽️'],
  [/feed|pet|cat|dog|luna|fish|hamster|rabbit/, '🐾'], [/dress|clothes|uniform|pyjama|pajama/, '👕'], [/shoe|sock|coat/, '👟'],
  [/read|book/, '📚'], [/homework|spelling|writ|maths|school/, '✏️'], [/wash|hands|soap/, '🧼'], [/bath|shower/, '🛁'],
  [/laundry|washing basket|wash basket/, '🧺'], [/bin|rubbish|recycl/, '🗑️'], [/plant|water the|garden/, '🪴'],
  [/breakfast|eat|food|veg|dinner|lunch/, '🥦'], [/hair|brush my hair/, '💇'], [/bag|packed/, '🎒'], [/shop/, '🛒'],
  [/kind|share|nice|love/, '💛'], [/help/, '🤝'], [/listen/, '👂'], [/tid|clean|hoover|sweep|dust/, '🧹'], [/tried|brave|new/, '🌟'],
];
/** A picture for a job or reason: "Brush my teeth" → 🪥, "Feed Luna" → 🐾. Anything else → ⭐. */
export function jobPicture(name) {
  const s = String(name || '').toLowerCase();
  for (const [re, pic] of PICTURES) if (re.test(s)) return pic;
  return '⭐';
}
const CHEERS = ['Woohoo', 'Superstar', 'Star-tastic', 'High five', 'Legend', 'You rock', 'Amazing', 'Brilliant', 'Boom'];
/** What the star party says. n picks the cheer (so tests can fix it). Goal reached gets its own line. */
export function starCheer(kid, n = Math.floor(Math.random() * CHEERS.length)) {
  const name = (kid && kid.name) || '';
  const left = kid ? Math.max(0, (kid.goal || 0) - (kid.stars || 0)) : 1;
  if (kid && left === 0) return { big: `GOAL! ${name}!`, small: kid.prize ? `${kid.prize} time! 🎉` : 'You did it! 🎉', goal: true };
  return { big: `${CHEERS[Math.abs(n) % CHEERS.length]}, ${name}!`, small: `${left} more ${left === 1 ? 'star' : 'stars'}${kid && kid.prize ? ` for ${kid.prize}` : ' to go'}`, goal: false };
}

/* ---------- 0.106.0 the morning heads-up: one line at the top of Today, 5–11am ---------- */
/** → '' outside the morning, else e.g. "Dentist 10:30 · Bin day · 4°, wear a coat". `upcoming` items as selectUpcoming makes them. */
export function morningLine({ upcoming = [], bin = null, weather = null } = {}, now = new Date()) {
  const h = now.getHours(); if (h < 5 || h >= 11) return '';
  const fmt = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); if (!m) return ''; const hh = +m[1]; return `${((hh + 11) % 12) + 1}:${m[2]}${hh >= 12 ? 'pm' : ''}`; };
  const bits = (upcoming || []).filter((u) => u && !u.day).slice(0, 3).map((u) => (u.time ? `${u.label} ${fmt(u.time)}` : u.label));
  if (bin && bin.day === 'today') bits.push('Bin day');
  if (weather && typeof weather.temp === 'number') {
    const wet = /rain|shower|drizzle|sleet|snow|storm/i.test(weather.text || '');
    const t = Math.round(weather.temp);
    bits.push(wet ? `${t}°, take a coat ☔` : t <= 8 ? `${t}°, wear a coat 🧥` : t >= 22 ? `${t}°, sun cream 🧴` : `${t}°`);
  }
  return bits.join(' · ');
}

/** Jobs done today for one child → { done, total }. */
export function jobsDone(kid) {
  const done = new Set(((kid && kid.jobsDone) || []).map((j) => String(j).toLowerCase()));
  const jobs = (kid && kid.jobs) || [];
  return { done: jobs.filter((j) => done.has(String(j).toLowerCase())).length, total: jobs.length };
}

/* ---------- 0.107.1 the Chores page's week, and the Meals page ---------- */
const SHORTDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dayName = (d, today) => (d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : SHORTDAY[new Date(...d.split('-').map((x, i) => (i === 1 ? +x - 1 : +x))).getDay()]);
/** The next `days` days after today, each with the chores due that day (repeats included). → [{ date, day, num, items: [{ id, title }] }] */
export function choresWeek(household, today, days = 6) {
  const end = addDays(today, days);
  const out = Array.from({ length: days }, (_, i) => { const d = addDays(today, i + 1); return { date: d, day: dayName(d, today), num: +d.slice(8), items: [] }; });
  const at = Object.fromEntries(out.map((x) => [x.date, x]));
  for (const c of household || []) {
    if (!c || c.kind !== 'chore' || c.deletedAt || !c.due || (c.done && !c.every)) continue;
    let d = c.due; let guard = 0;
    if (c.every) while (d <= today && guard++ < 400) d = advance(d, c.every);   // overdue or today's is on the Today list already
    while (d && d <= end && guard++ < 400) { if (at[d]) at[d].items.push({ id: c.id, title: c.title }); if (!c.every) break; d = advance(d, c.every); }
  }
  out.forEach((x) => x.items.sort((a, b) => a.title.localeCompare(b.title)));
  return out;
}
/** Today and the next 6 days of the meal plan. → [{ date, day, num, today, breakfast, lunch, dinner }] (each { title, note } or null) */
export function mealWeek(plan, today, days = 7) {
  const rows = Array.from({ length: days }, (_, i) => { const d = addDays(today, i); return { date: d, day: dayName(d, today), num: +d.slice(8), today: i === 0, breakfast: null, lunch: null, dinner: null }; });
  const at = Object.fromEntries(rows.map((r) => [r.date, r]));
  for (const m of plan || []) {
    if (!m || m.kind !== 'plan' || !m.title) continue;
    const r = at[m.date || m.day]; if (!r || !['breakfast', 'lunch', 'dinner'].includes(m.slot)) continue;
    if (!r[m.slot]) r[m.slot] = { title: m.title, note: m.note || '' };
  }
  return rows;
}

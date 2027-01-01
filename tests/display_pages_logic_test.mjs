// Run: node tests/display_pages_logic_test.mjs — 0.104.0 kitchen display pages (pure logic).
import { monthOf, monthGrid, eventsByDay, dayHeading, choresAhead, stockRows, todayShopping, tabCounts, PAGE_IDS, jobPicture, starCheer, morningLine, jobsDone, choresWeek, mealWeek } from '../app/js/display-pages-logic.js';
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

ok(eq(PAGE_IDS, ['today', 'cal', 'meals', 'chores', 'kids', 'shop']), 'pages, Today first (Kids only shows with kids)');
const jan = monthOf('2026-12-31', 1);
ok(jan.label === 'January 2027' && jan.y === 2027 && jan.m === 1, 'next month from 31 Dec is January 2027');
ok(monthOf('2026-12-31', -12).label === 'December 2025' && monthOf('2026-01-15', -1).label === 'December 2025', 'months go back across years');
const g = monthGrid(2027, 1);
ok(g.length === 5 && g[0][0].date === '2026-12-28' && !g[0][0].inMonth && g[0][4].date === '2027-01-01' && g[0][4].inMonth, 'Jan 2027: Monday 28 Dec first, Fri 1 Jan');
ok(g[4][6].date === '2027-01-31' && g.every((w) => w.length === 7), 'ends Sunday 31 Jan, whole weeks');
const feb = monthGrid(2027, 2); ok(feb.length === 4 && feb[0][0].date === '2027-02-01', 'Feb 2027 starts on a Monday: 4 rows');
ok(monthGrid(2026, 8).length === 6, 'Aug 2026 needs 6 rows');

const ev = eventsByDay({
  reminders: [
    { id: 'a', kind: 'event', title: 'Dentist', date: '2027-01-09', time: '10:30' },
    { id: 'b', kind: 'event', title: 'Swimming', date: '2026-12-03', time: '18:30', repeat: 'weekly' },
    { id: 'c', kind: 'bill', title: 'Rent', date: '2027-01-01' },
    { id: 'd', kind: 'reminder', title: 'Done thing', date: '2027-01-05', done: true },
    { id: 'e', kind: 'reminder', title: 'Car tax', date: '2027-01-09', time: '' },
    { id: 'f', kind: 'event', title: 'Out of range', date: '2027-03-01' },
  ],
  meals: [{ id: 'm', kind: 'plan', title: 'Fish pie', date: '2027-01-09', slot: 'dinner' }, { id: 'n', kind: 'plan', title: 'Porridge', date: '2027-01-09', slot: 'breakfast' }],
}, '2026-12-28', '2027-01-31');
ok(eq(ev['2027-01-09'].map((e) => e.title), ['Car tax', 'Dentist', 'Fish pie']), 'all day first, then by time, tea last: ' + JSON.stringify(ev['2027-01-09']));
ok(ev['2027-01-09'][2].kind === 'meal' && ev['2027-01-09'][0].kind === 'reminder', 'kinds');
ok(['2026-12-31', '2027-01-07', '2027-01-14', '2027-01-21', '2027-01-28'].every((d) => ev[d] && ev[d][0].title === 'Swimming' && ev[d][0].repeat), 'weekly repeat on every Thursday shown');
ok(!ev['2027-01-01'] && !ev['2027-01-05'], 'no bills, nothing done');
ok(!Object.values(ev).flat().some((e) => e.title === 'Out of range' || e.title === 'Porridge'), 'outside the range / not dinner: left out');

ok(eq(dayHeading('2027-01-01', '2026-12-31'), { title: 'Friday 1 January', rel: 'Tomorrow' }), 'tomorrow heading');
ok(dayHeading('2026-12-31', '2026-12-31').rel === 'Today' && dayHeading('2026-12-30', '2026-12-31').rel === 'Yesterday' && dayHeading('2027-01-09', '2026-12-31').rel === '', 'relative words');

const ahead = choresAhead([
  { id: '1', kind: 'chore', title: 'Change the beds', due: '2027-01-02', every: 'weekly' },
  { id: '2', kind: 'chore', title: 'Bins', due: '2027-01-01' },
  { id: '3', kind: 'chore', title: 'Today one', due: '2026-12-31' },
  { id: '4', kind: 'chore', title: 'Far', due: '2027-01-20' },
  { id: '5', kind: 'chore', title: 'Done', due: '2027-01-03', done: true },
  { id: '6', kind: 'note', title: 'Wifi' }, { id: '7', kind: 'chore', title: 'Any time' },
], '2026-12-31');
ok(eq(ahead.map((c) => `${c.title}:${c.day}`), ['Bins:Tomorrow', 'Change the beds:Sat']), 'next 7 days only, soonest first: ' + JSON.stringify(ahead));

const st = stockRows([
  { id: 'a', kind: 'stock', title: 'Orange juice', count: 0, cat: 'drinks' }, { id: 'b', kind: 'stock', title: 'milk', count: 1, cat: 'dairy' },
  { id: 'c', kind: 'stock', title: 'Beans', count: 4, cat: 'pantry' }, { id: 'd', kind: 'stock', title: 'Apples', count: 3, cat: 'produce' },
  { id: 'e', kind: 'stock', title: 'Eggs', count: 6, cat: 'dairy' }, { id: 'f', kind: 'stock', title: 'Odd', count: 2, cat: 'nope' }, { id: 'g', kind: 'note', title: 'x' },
]);
ok(eq(st.map((s) => s.title), ['Apples', 'Eggs', 'milk', 'Beans', 'Odd', 'Orange juice']), 'by aisle (app order), A–Z, run out last: ' + JSON.stringify(st.map((s) => s.title)));
ok(st.find((s) => s.id === 'a').flag === 'out' && st.find((s) => s.id === 'b').flag === 'last' && st.find((s) => s.id === 'c').flag === '', 'Out / Last one flags');
ok(st.find((s) => s.id === 'f').cat === 'other' && st.find((s) => s.id === 'f').aisle === 'Other' && st.find((s) => s.id === 'c').aisle === 'Cupboard', 'aisle names');
ok(stockRows([{ id: 'z', kind: 'stock', title: 'Big', count: 5000 }])[0].count === 999 && stockRows(null).length === 0, 'clamped; null safe');

const items = [{ id: 1, got: false }, { id: 2, got: true }, { id: 3, got: true }, { id: 4, got: true }, { id: 5, got: true }, { id: 6, got: true }];
const ts = todayShopping(items);
ok(ts.need.length === 1 && ts.got.length === 3 && ts.moreGot === 2 && ts.gotCount === 5, 'Today: all to get, 3 got, +2 more');
ok(todayShopping(items, Infinity).moreGot === 0 && todayShopping(items, Infinity).got.length === 5, 'Shopping page: every got item');

ok(eq(tabCounts({ chores: [{ done: false }, { done: true }], helpers: { kids: [{ jobs: ['A', 'B'], jobsDone: ['a'] }] }, shopping: [{ got: false }, { got: true }, { got: false }] }), { chores: 1, kids: 1, shop: 2 }), 'tab counts (0.108.0: kids’ jobs on their own tab)');
ok(eq(tabCounts({}), { chores: 0, kids: 0, shop: 0 }), 'tab counts with nothing');
// 0.105.0 pictures and cheers
ok(jobPicture('Brush my teeth') === '🪥' && jobPicture('Feed Luna') === '🐾' && jobPicture('Clean my toys up') === '🧸' && jobPicture('Clean the table') === '🍽️' && jobPicture('Make my bed') === '🛏️', 'job pictures: ' + ['Brush my teeth', 'Feed Luna', 'Clean my toys up', 'Clean the table', 'Make my bed'].map(jobPicture).join(''));
ok(jobPicture('Kind') === '💛' && jobPicture('Homework') === '✏️' && jobPicture('Got dressed') === '👕' && jobPicture('Juggling') === '⭐' && jobPicture('') === '⭐', 'reasons, and a star for anything else');
const c1 = starCheer({ name: 'Sam', goal: 10, stars: 7, prize: 'Chocolate bar' }, 1);
ok(c1.big === 'Superstar, Sam!' && c1.small === '3 more stars for Chocolate bar' && !c1.goal, 'cheer: ' + JSON.stringify(c1));
ok(starCheer({ name: 'Sam', goal: 10, stars: 9 }, 0).small === '1 more star to go', 'one more star');
const g2 = starCheer({ name: 'Sam', goal: 10, stars: 10, prize: 'Toy car' });
ok(g2.goal && g2.big === 'GOAL! Sam!' && /Toy car time/.test(g2.small), 'goal reached gets its own cheer');
// 0.106.0 morning heads-up, jobs done
const at = (h) => new Date(2026, 11, 31, h, 0);
const up = [{ day: '', time: '10:30', label: 'Dentist' }, { day: '', time: '', label: 'Call Mum' }, { day: 'Tomorrow', time: '09:00', label: 'Swimming' }];
ok(morningLine({ upcoming: up, bin: { day: 'today' }, weather: { temp: 4.4, text: 'Cloudy' } }, at(8)) === 'Dentist 10:30 · Call Mum · Bin day · 4°, wear a coat 🧥', morningLine({ upcoming: up, bin: { day: 'today' }, weather: { temp: 4.4, text: 'Cloudy' } }, at(8)));
ok(morningLine({ upcoming: up }, at(11)) === '' && morningLine({ upcoming: up }, at(4)) === '', 'only 5–11am');
ok(/take a coat ☔/.test(morningLine({ weather: { temp: 12, text: 'Light rain' } }, at(7))) && /sun cream/.test(morningLine({ weather: { temp: 24, text: 'Sunny' } }, at(7))) && morningLine({ weather: { temp: 15, text: 'Cloudy' } }, at(7)) === '15°', 'weather advice');
ok(morningLine({}, at(7)) === '' && morningLine({ upcoming: [{ day: '', time: '13:00', label: 'Lunch' }] }, at(7)) === 'Lunch 1:00pm', 'nothing → empty; pm times');
ok(eq(jobsDone({ jobs: ['A', 'B', 'C'], jobsDone: ['a', 'x'] }), { done: 1, total: 3 }) && eq(jobsDone(null), { done: 0, total: 0 }), 'jobs done today');
// 0.108.0 the Chores page's week and the Meals page (today = Fri 2027-01-01)
{ const h = [{ id: '1', kind: 'chore', title: 'Make coffee', due: '2027-01-02', every: 'daily' }, { id: '2', kind: 'chore', title: 'Green bin', due: '2027-01-05', every: 'fortnightly' },
    { id: '3', kind: 'chore', title: 'Beds', due: '2026-12-27', every: 'weekly' }, { id: '4', kind: 'chore', title: 'Once', due: '2027-01-04' }, { id: '5', kind: 'chore', title: 'Done once', due: '2027-01-03', done: true },
    { id: '6', kind: 'chore', title: 'Gone', due: '2027-01-03', deletedAt: 'x' }, { id: '7', kind: 'chore', title: 'Anytime' }, { id: '8', kind: 'note', title: 'Not a chore', due: '2027-01-03' }];
  const w = choresWeek(h, '2027-01-01'); const names = w.map((d) => d.items.map((i) => i.title).join('/'));
  ok(w.length === 6 && w[0].day === 'Tomorrow' && w[0].date === '2027-01-02' && w[1].day === 'Sun' && w[5].num === 7, 'week ahead: the 6 days after today, named');
  ok(eq(names, ['Make coffee', 'Beds/Make coffee', 'Make coffee/Once', 'Green bin/Make coffee', 'Make coffee', 'Make coffee']), 'daily every day, overdue weekly moves on to its next day, one-off once; done/deleted/undated/other kinds left out');
  ok(choresWeek([], '2027-01-01').every((d) => d.items.length === 0) && choresWeek(null, '2027-01-01').length === 6, 'no chores: empty days'); }
{ const p = [{ kind: 'plan', title: 'Fish pie', date: '2027-01-01', slot: 'dinner' }, { kind: 'plan', title: 'Porridge', day: '2027-01-03', slot: 'breakfast', note: 'oats' },
    { kind: 'plan', title: 'Too late', date: '2027-01-08', slot: 'dinner' }, { kind: 'plan', title: 'Past', date: '2026-12-31', slot: 'dinner' }, { kind: 'recipe', title: 'Not planned', date: '2027-01-02', slot: 'dinner' },
    { kind: 'plan', title: 'Second tea', date: '2027-01-01', slot: 'dinner' }, { kind: 'plan', title: 'Snack', date: '2027-01-02', slot: 'snack' }];
  const m = mealWeek(p, '2027-01-01');
  ok(m.length === 7 && m[0].today && m[0].day === 'Today' && !m[1].today && m[6].date === '2027-01-07', 'meals: today + 6 days');
  ok(m[0].dinner.title === 'Fish pie' && eq(m[2].breakfast, { title: 'Porridge', note: 'oats' }) && m.every((r) => !r.lunch) && !m[1].dinner, 'meals: slots filled (day or date), first one wins, other kinds/slots/days left out'); }
console.log(`display_pages_logic: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);

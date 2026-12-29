// Run: node tests/local_alerts_logic_test.mjs — 0.102.1 planLocalAlerts (device alarms for phones without Google services).
import { planLocalAlerts, alertId, LOCAL_ALERT_MAX } from '../app/js/schedule.js';
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const now = new Date(2026, 11, 29, 17, 0);
const prefs = { tasks: true, appointments: true, bills: true, reminders: true, leadMinutes: [0, 15, 60, 1440], defaultTime: '09:00' };
const tasks = [{ id: 't1', title: 'Bins out', date: '2026-12-29', time: '17:30' }, { id: 't2', title: 'Done one', date: '2026-12-30', time: '10:00', completed: true }, { id: 't3', title: 'Past', date: '2026-12-20' }];
const reminders = [{ id: 'b1', kind: 'bill', title: 'Phones', date: '2026-12-30', time: '', note: '£52.25' }, { id: 'e1', kind: 'event', title: 'Dentist', date: '2027-01-10', time: '10:00' },
  { id: 'r1', kind: 'reminder', title: 'Call bank', date: '2026-12-31', time: '12:00', done: true }];
const P = planLocalAlerts({ now, tasks, reminders, prefs, premium: true });
const s = P.map((a) => `${a.at.getDate()}/${a.at.getHours()}:${String(a.at.getMinutes()).padStart(2, '0')} ${a.title} | ${a.body}`);
ok(s[0] === '29/17:15 Task due | Bins out · Due in 15 min' && s[1] === '29/17:30 Task due | Bins out · Due now', `task: only lead times still to come (${s.slice(0, 2)})`);
ok(s.includes('30/9:00 Bill reminder | Phones · Due now · £52.25') && s.includes('29/9:00 Bill reminder | Phones · Due in 24 h · £52.25') === false && s.includes('30/8:00 Bill reminder | Phones · Due in 1 h · £52.25'), `bill: default 09:00, note, lead times (${s})`);
ok(!s.some((x) => /Dentist|Done one|Past|Call bank/.test(x)), 'beyond 7 days, done, or past: none');
ok(P.every((a, i) => i === 0 || P[i - 1].at <= a.at), 'soonest first');
const free = planLocalAlerts({ now, tasks, reminders, prefs, premium: false });
ok(free.every((a) => /Due now/.test(a.body)), 'Free: one alert at the time, like the server');
ok(planLocalAlerts({ now, tasks, reminders, prefs: { ...prefs, bills: false }, premium: true }).every((a) => a.title !== 'Bill reminder'), 'bill notifications switched off → none');
const many = Array.from({ length: 200 }, (_, i) => ({ id: `x${i}`, title: `T${i}`, date: '2026-12-30', time: '10:00' }));
ok(planLocalAlerts({ now, tasks: many, reminders: [], prefs, premium: true }).length === LOCAL_ALERT_MAX, 'capped');
ok(alertId('a') !== alertId('b') && alertId('task:t1:L0:2026-12-29T17:30') === alertId('task:t1:L0:2026-12-29T17:30') && alertId('x') > 0 && alertId('x') < 2 ** 31, 'stable positive ids');
ok(planLocalAlerts({ now, prefs: null }).length === 0 && planLocalAlerts({ now, tasks: [{ id: 'z', title: 'Bad', date: 'nope' }], prefs, premium: true }).length === 0, 'bad input → none');
console.log(`local_alerts_logic: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);

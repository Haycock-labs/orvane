/* ==========================================================================
   Hivora — 0.102.1 alarms set on the device (Android without Google Play services: Amazon Fire, Huawei)
   Firebase push needs Google Play services. When turning on phone notifications finds they're missing, push.js
   switches this device to "local" mode: Hivora sets its own alarms for the next 7 days of tasks, events, bills and
   reminders (schedule.js planLocalAlerts, same preferences and lead times as the server), and re-sets them whenever
   something changes and each time the app opens. Android keeps them through a restart and shows them with the app
   closed. Partner nudges can't arrive this way (they need a server push), and the app says so.
   ========================================================================== */
import { planLocalAlerts, alertId } from './schedule.js';
import { isNative } from './native.js';

export const MODE_KEY = 'hivora:pushMode';          // 'local' on devices without Google Play services
const LN = () => { try { const P = window.Capacitor && window.Capacitor.Plugins; return (P && P.LocalNotifications) || null; } catch (_) { return null; } };
const lsGet = (k) => { try { return localStorage.getItem(k) || ''; } catch (_) { return ''; } };
const lsSet = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (_) { /* ignore */ } };

export const isLocalMode = () => isNative() && lsGet(MODE_KEY) === 'local';
export const localAvailable = () => isNative() && !!LN();
export function setLocalMode(on) { lsSet(MODE_KEY, on ? 'local' : ''); }

/** Is this the "no Google Play services" error from Firebase? (Fire tablets, Huawei, Play services switched off) */
export const noGoogleServices = (err) => /MISSING_INSTANCEID_SERVICE|SERVICE_NOT_AVAILABLE|google play services|GooglePlayServices|FIS_AUTH_ERROR/i.test(String((err && err.message) || err || ''));

export async function permission(ask) {
  const P = LN(); if (!P) return 'unavailable';
  let p = await P.checkPermissions();
  if (p.display !== 'granted' && ask) p = await P.requestPermissions();
  return p.display;
}

async function cancelAll(P) {
  try { const pend = await P.getPending(); const list = (pend && pend.notifications) || []; if (list.length) await P.cancel({ notifications: list.map((n) => ({ id: n.id })) }); } catch (_) { /* nothing pending */ }
}

/** Replace this device's alarms with the next 7 days' worth. → number set. */
export async function rescheduleNow(DM, now = new Date()) {
  const P = LN(); if (!P || !isLocalMode()) return 0;
  const S = DM.Store.state, prefs = S.settings && S.settings.notify;
  await cancelAll(P);
  if (!prefs || !prefs.push) return 0;
  if ((await P.checkPermissions()).display !== 'granted') return 0;
  const premium = DM.Account.getPlan() === 'premium';
  const alerts = planLocalAlerts({ now, tasks: S.tasks || [], reminders: S.reminders || [], prefs, premium });
  if (!alerts.length) return 0;
  await P.schedule({ notifications: alerts.map((a) => ({
    id: alertId(a.key), title: a.title, body: a.body, channelId: 'reminders', smallIcon: 'ic_stat_hivora', iconColor: '#3B82F6',
    schedule: { at: a.at, allowWhileIdle: true }, extra: { url: './#/notifications', key: a.key },
  })) });
  return alerts.length;
}

/** "Send a test notification" in local mode: one alarm in 3 seconds. */
export async function testLocal() {
  const P = LN(); if (!P) return false;
  await P.schedule({ notifications: [{ id: 1, title: 'Hivora test', body: 'Notifications are working on this device.', channelId: 'reminders', smallIcon: 'ic_stat_hivora', iconColor: '#3B82F6', schedule: { at: new Date(Date.now() + 3000), allowWhileIdle: true }, extra: { url: './#/notifications' } }] });
  return true;
}

export async function turnOffLocal() { const P = LN(); if (P) await cancelAll(P); }

/** Keep the alarms up to date: on start, whenever tasks/events/bills/settings change (2 s after the last change), and
 *  when the app comes back to the front (so the 7-day window keeps moving). Tapping one opens Notifications. */
export function initLocalAlerts(DM) {
  if (!localAvailable()) return;
  const P = LN();
  try { Promise.resolve(P.createChannel({ id: 'reminders', name: 'Reminders', description: 'Tasks, bills, events and reminders', importance: 4, visibility: 1, vibration: true })).catch(() => {}); } catch (_) { /* older Android */ }
  try {
    P.addListener('localNotificationActionPerformed', (a) => {
      const url = a && a.notification && a.notification.extra && a.notification.extra.url;
      const m = /^(?:\.\/)?(#\/[A-Za-z0-9/_-]{0,80})$/.exec(String(url || '')); if (m) location.hash = m[1];
    });
  } catch (_) { /* ignore */ }
  let t = 0;
  const soon = () => { if (!isLocalMode()) return; clearTimeout(t); t = setTimeout(() => { rescheduleNow(DM).catch((e) => console.warn('[Hivora] alarms not set:', e && e.message)); }, 2000); };
  DM.Store.subscribe(() => soon());   // any change (it doesn't say which); the 2 s wait keeps this to one re-set per burst
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(); });
  soon();
}

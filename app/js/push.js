/* ==========================================================================
   Hivora — Web Push (browser side)

   Permission is ONLY ever requested from enable(), which is only called from a
   deliberate tap on "Turn on phone notifications". Nothing runs on page load
   except a silent re-registration for people who already opted in.
   The server (Supabase Edge Function + pg_cron) does the scheduling and sending.
   ========================================================================== */
import { isNative } from './native.js';
import { isLocalMode, setLocalMode, noGoogleServices, permission as localPermission, rescheduleNow, turnOffLocal, testLocal, localAvailable } from './local-alerts.js';
import { CONFIG } from './config.js';
import { session } from './session.js';

const b64ToU8 = (b64) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};
const withTimeout = (p, ms, msg) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);

/** state: native | unsupported | ios-install | unconfigured | signed-out | denied | off | on */
export async function getStatus(DM) {
  const { isIOS, isStandalone } = DM.helpers;
  if (isNative()) return nativeStatus(DM);                                   // 0.102.0 Android app: Firebase (see below)
  if (isIOS() && !isStandalone()) return { state: 'ios-install' };            // iPhone only offers web push to Home Screen apps
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return { state: 'unsupported' };
  if (!CONFIG.vapidPublicKey) return { state: 'unconfigured' };
  if (!session.user) return { state: 'signed-out' };
  if (Notification.permission === 'denied') return { state: 'denied' };
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub && Notification.permission === 'granted' && DM.Store.state.settings.notify.push) return { state: 'on', endpoint: sub.endpoint };
  } catch (_) { /* fall through */ }
  return { state: 'off' };
}

/* ---------------- 0.102.0 the Android app: notifications through Firebase ----------------
   The phone's Firebase token is saved with the same register_push_subscription call as a browser, as 'fcm:<token>'
   (migration 042); the server sends those through Firebase (supabase/functions/_shared/fcm.ts). The token belongs to
   this phone, so it's kept in localStorage, not per account. Permission is asked only from a tap (enable). */
const NP = () => { try { const P = window.Capacitor && window.Capacitor.Plugins; return (P && P.PushNotifications) || null; } catch (_) { return null; } };
const FCM_KEY = 'hivora:fcmToken';
const lsGet = (k) => { try { return localStorage.getItem(k) || ''; } catch (_) { return ''; } };
const lsSet = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (_) { /* ignore */ } };
const offHandle = (h) => { try { if (h && typeof h.then === 'function') h.then((x) => x && x.remove && x.remove()); else if (h && h.remove) h.remove(); } catch (_) { /* ignore */ } };

/** Ask Android for this phone's Firebase token. */
export function nativeToken(timeoutMs = 15000) {
  const P = NP(); if (!P) return Promise.reject(new Error('Notifications aren’t available in this version of the app.'));
  return new Promise((resolve, reject) => {
    let done = false; const hs = [];
    const finish = (fn, v) => { if (done) return; done = true; hs.forEach(offHandle); fn(v); };
    hs.push(P.addListener('registration', (t) => finish(resolve, t && t.value)));
    hs.push(P.addListener('registrationError', (e) => finish(reject, new Error((e && e.error) || 'Android couldn’t set up notifications.'))));
    setTimeout(() => finish(reject, new Error('Android didn’t answer. Check you’re online and try again.')), timeoutMs);
    Promise.resolve(P.register()).catch((e) => finish(reject, e));
  });
}
async function saveNative(token) {
  const { error } = await session.client.rpc('register_push_subscription', { p_endpoint: `fcm:${token}`, p_p256dh: 'android', p_auth: 'android', p_user_agent: 'Hivora Android app' });
  if (error) throw error;
  lsSet(FCM_KEY, token);
}
async function nativeStatus(DM) {
  if (isLocalMode()) {   // 0.102.1 no Google Play services: alarms set on the device
    try {
      const p = await localPermission(false);
      if (p === 'denied') return { state: 'denied' };
      if (p === 'granted' && DM.Store.state.settings.notify.push) return { state: 'on-local' };
    } catch (_) { /* fall through */ }
    return { state: 'off-local' };
  }
  const P = NP(); if (!P) return { state: 'native' };
  if (!session.user) return { state: 'signed-out' };
  try {
    const p = await P.checkPermissions();
    if (p && p.receive === 'denied') return { state: 'denied' };
    const t = lsGet(FCM_KEY);
    if (p && p.receive === 'granted' && t && DM.Store.state.settings.notify.push) return { state: 'on', endpoint: `fcm:${t}` };
  } catch (_) { /* fall through */ }
  return { state: 'off' };
}
async function nativeEnable(DM) {
  const P = NP(); if (!P) return { ok: false, reason: 'unsupported' };
  let p = await P.checkPermissions();
  if (p.receive !== 'granted') p = await P.requestPermissions();
  if (p.receive !== 'granted') return { ok: false, reason: p.receive === 'denied' ? 'denied' : 'dismissed' };
  try { await saveNative(await nativeToken()); }
  catch (err) {
    if (!noGoogleServices(err) || !localAvailable()) throw err;
    return enableLocal(DM);   // 0.102.1 Amazon Fire / Huawei: no Google Play services, so set alarms on the device instead
  }
  DM.Store.setSettings({ notify: { ...DM.Store.state.settings.notify, push: true } });
  return { ok: true };
}
async function enableLocal(DM) {
  setLocalMode(true);
  const p = await localPermission(true);
  if (p !== 'granted') return { ok: false, reason: p === 'denied' ? 'denied' : 'dismissed' };
  DM.Store.setSettings({ notify: { ...DM.Store.state.settings.notify, push: true } });
  await rescheduleNow(DM);
  return { ok: true, local: true };
}
async function nativeForget() {
  const t = lsGet(FCM_KEY);
  if (t && session.client) { try { await session.client.from('push_subscriptions').delete().eq('endpoint', `fcm:${t}`); } catch (_) { /* best effort */ } }
}

async function register(sub) {
  const j = sub.toJSON();
  const { error } = await session.client.rpc('register_push_subscription', {
    p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_user_agent: navigator.userAgent,
  });
  if (error) throw error;
}

/** Must be called from a click/tap handler. */
export async function enable(DM) {
  if (isNative()) return isLocalMode() ? enableLocal(DM) : nativeEnable(DM);
  if (Notification.permission === 'denied') return { ok: false, reason: 'denied' };
  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permission !== 'granted') return { ok: false, reason: permission === 'denied' ? 'denied' : 'dismissed' };
  const reg = await withTimeout(navigator.serviceWorker.ready, 8000, 'The app is still starting. Try again in a moment.');
  const key = b64ToU8(CONFIG.vapidPublicKey);
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    try { sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }); }
    catch (err) {
      if (err && err.name === 'InvalidStateError') { const old = await reg.pushManager.getSubscription(); if (old) await old.unsubscribe(); sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }); }
      else throw err;
    }
  }
  await register(sub);
  DM.Store.setSettings({ notify: { ...DM.Store.state.settings.notify, push: true } });
  DM.storage.safeLS.set(`daymate:pushEndpoint:${session.user.id}`, sub.endpoint);
  return { ok: true };
}

export async function disable(DM) {
  if (isNative() && isLocalMode()) { await turnOffLocal(); DM.Store.setSettings({ notify: { ...DM.Store.state.settings.notify, push: false } }); return; }
  if (isNative()) { await nativeForget(); DM.Store.setSettings({ notify: { ...DM.Store.state.settings.notify, push: false } }); return; }
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) {
      if (session.client) await session.client.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
      await sub.unsubscribe();
    }
  } catch (err) { console.warn('[Hivora] Could not fully remove this device:', err); }
  DM.Store.setSettings({ notify: { ...DM.Store.state.settings.notify, push: false } });
}

/** On sign-out: stop this browser receiving the previous user's notifications. */
export async function detachThisDevice() {
  if (isNative()) { await nativeForget(); return; }   // the next account to sign in on this phone turns it on for themselves
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) { if (session.client) await session.client.from('push_subscriptions').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); }
  } catch (_) { /* best effort */ }
}

/** Silent: keeps an already-granted subscription registered (endpoints can rotate). Never prompts. */
export async function resyncIfOptedIn(DM) {
  if (isNative() && isLocalMode()) { try { await rescheduleNow(DM); } catch (_) { /* next change re-sets them */ } return; }
  if (isNative()) {   // Firebase tokens change now and then: keep this phone's saved one current, never prompting
    try {
      const P = NP(); if (!P || !session.user || !DM.Store.state.settings.notify.push) return;
      const p = await P.checkPermissions(); if (p.receive !== 'granted') return;
      await saveNative(await nativeToken());
    } catch (err) { console.warn('[Hivora] Android notification re-registration skipped:', err && err.message); }
    return;
  }
  try {
    if (!session.user || !CONFIG.vapidPublicKey || !('PushManager' in window) || Notification.permission !== 'granted') return;
    if (!DM.Store.state.settings.notify.push) return;
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(CONFIG.vapidPublicKey) });
    await register(sub);
    DM.storage.safeLS.set(`daymate:pushEndpoint:${session.user.id}`, sub.endpoint);
  } catch (err) { console.warn('[Hivora] Push re-registration skipped:', err && err.message); }
}

/** Asks the server to push a real notification to this account's devices (true end-to-end check). */
export async function sendTest() {
  if (isLocalMode()) { await testLocal(); return { sent: 1, local: true }; }   // 0.102.1 an alarm on this device in 3 s
  const { data, error } = await session.client.functions.invoke('send-test-notification', { body: {} });
  if (error) throw error;
  return data;
}

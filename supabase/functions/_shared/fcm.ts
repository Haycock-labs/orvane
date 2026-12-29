// Hivora — Android notifications through Firebase Cloud Messaging (FCM HTTP v1).
//
// The Android app saves its device as a push_subscriptions row whose endpoint is "fcm:<token>" (migration 042).
// send-due-notifications, send-nudge and send-test-notification call sendFcm() for those rows and keep using Web
// Push for the others, so web and iPhone are unchanged.
//
// Secret (Supabase › Edge Functions › Secrets): FCM_SERVICE_ACCOUNT = the whole service-account JSON from Firebase
// (Project settings › Service accounts › Generate new private key). Without it Android rows are skipped ("error"),
// never deleted, so nothing is lost while it's being set up.
//
// Google sign-in for the server: a short-lived OAuth token made from a JWT signed with the service account's key
// (RS256, WebCrypto), cached for its hour.

export type FcmMessage = { title: string; body: string; tag?: string; url?: string; data?: Record<string, unknown> };
export type FcmResult = "ok" | "gone" | "error";

type ServiceAccount = { project_id: string; client_email: string; private_key: string };

export const FCM_PREFIX = "fcm:";
export const isFcm = (endpoint: string) => typeof endpoint === "string" && endpoint.startsWith(FCM_PREFIX);

let account: ServiceAccount | null | undefined;
let cached: { token: string; exp: number } | null = null;

/** For tests: use this account (or none) instead of the secret, and forget any cached token. */
export function _setAccountForTests(a: ServiceAccount | null) { account = a; cached = null; }

function serviceAccount(): ServiceAccount | null {
  if (account !== undefined) return account;
  try {
    const raw = Deno.env.get("FCM_SERVICE_ACCOUNT") ?? "";
    const j = raw ? JSON.parse(raw) : null;
    account = j && j.project_id && j.client_email && j.private_key ? j as ServiceAccount : null;
  } catch (_) { account = null; }
  return account ?? null;
}
export const fcmConfigured = () => !!serviceAccount();

const enc = new TextEncoder();
function b64url(input: string | Uint8Array): string {
  const bytes = typeof input === "string" ? enc.encode(input) : input;
  let s = ""; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function accessToken(a: ServiceAccount, fetcher: typeof fetch): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.exp > now + 60) return cached.token;
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({
    iss: a.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
  }));
  const pem = a.private_key.replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc.encode(`${head}.${claim}`)));
  const r = await fetcher("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claim}.${b64url(sig)}` }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`google sign-in failed (${r.status})`);
  cached = { token: j.access_token, exp: now + Number(j.expires_in || 3600) };
  return cached.token;
}

/** The FCM request body (exported for tests). Data values must be strings. */
export function fcmBody(token: string, m: FcmMessage, ttlSeconds: number) {
  const data: Record<string, string> = {};
  for (const [k, v] of Object.entries({ url: m.url ?? "", tag: m.tag ?? "", ...(m.data ?? {}) })) if (v !== undefined && v !== null) data[k] = String(v);
  return {
    message: {
      token,
      notification: { title: String(m.title).slice(0, 120), body: String(m.body).slice(0, 240) },
      data,
      android: {
        priority: "HIGH",
        ttl: `${Math.max(0, Math.round(ttlSeconds))}s`,
        notification: { icon: "ic_stat_hivora", color: "#3B82F6", channel_id: "reminders", ...(m.tag ? { tag: String(m.tag).slice(0, 64) } : {}) },
      },
    },
  };
}

/**
 * Send one notification to one Android device. "gone" = the app was uninstalled or the token replaced: delete the row.
 * "error" = try again later (also when FCM_SERVICE_ACCOUNT isn't set yet).
 */
export async function sendFcm(endpoint: string, m: FcmMessage, ttlSeconds = 3600, fetcher: typeof fetch = fetch): Promise<FcmResult> {
  const a = serviceAccount(); if (!a || !isFcm(endpoint)) return "error";
  const token = endpoint.slice(FCM_PREFIX.length);
  try {
    const at = await accessToken(a, fetcher);
    const r = await fetcher(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(a.project_id)}/messages:send`, {
      method: "POST",
      headers: { Authorization: `Bearer ${at}`, "Content-Type": "application/json" },
      body: JSON.stringify(fcmBody(token, m, ttlSeconds)),
    });
    if (r.ok) return "ok";
    const e = await r.json().catch(() => ({}));
    const err = (e && e.error) || {};
    const details = JSON.stringify(err.details ?? "");
    if (r.status === 404 || err.status === "NOT_FOUND" || /UNREGISTERED/.test(details)
      || (r.status === 400 && /registration token/i.test(String(err.message ?? "")))) return "gone";
    console.error("fcm send failed", r.status, err.status, err.message);
    return "error";
  } catch (x) {
    console.error("fcm error", (x as Error)?.message);
    return "error";
  }
}

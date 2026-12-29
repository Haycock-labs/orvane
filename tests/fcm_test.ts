// Run: npx deno@2 test --allow-env tests/fcm_test.ts   (0.102.0 Android notifications through Firebase; fake Google, no network)
import { _setAccountForTests, fcmBody, isFcm, sendFcm, fcmConfigured } from "../supabase/functions/_shared/fcm.ts";

const kp = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const der = new Uint8Array(await crypto.subtle.exportKey("pkcs8", kp.privateKey));
let b = ""; for (const x of der) b += String.fromCharCode(x);
const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(b).replace(/(.{64})/g, "$1\n")}\n-----END PRIVATE KEY-----\n`;
const SA = { project_id: "hivora-test", client_email: "fcm@hivora-test.iam.gserviceaccount.com", private_key: pem };
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

function fakeGoogle(send: (body: any) => Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    if (String(url).startsWith("https://oauth2.googleapis.com/token")) return new Response(JSON.stringify({ access_token: "ya29.fake", expires_in: 3600 }), { status: 200 });
    return send(JSON.parse(String(init?.body ?? "{}")));
  }) as typeof fetch;
  return { f, calls };
}
const assert = (c: unknown, m: string) => { if (!c) throw new Error(m); };

Deno.test("isFcm only for fcm: endpoints", () => {
  assert(isFcm("fcm:abc") && !isFcm("https://fcm.googleapis.com/fcm/send/x") && !isFcm(""), "isFcm");
});

Deno.test("not set up: nothing sent, reported as error (rows are never deleted)", async () => {
  _setAccountForTests(null);
  const g = fakeGoogle(() => new Response("{}"));
  assert(!fcmConfigured(), "not configured");
  assert(await sendFcm("fcm:tok", { title: "t", body: "b" }, 60, g.f) === "error" && g.calls.length === 0, "no calls");
});

Deno.test("sends: signed Google sign-in, right project, message shape, token cached", async () => {
  _setAccountForTests(SA);
  let sent: any = null;
  const g = fakeGoogle((body) => { sent = body; return new Response(JSON.stringify({ name: "projects/hivora-test/messages/1" }), { status: 200 }); });
  const r1 = await sendFcm("fcm:DEVICE_TOKEN_123", { title: "Bill reminder", body: "Phones · £52.25", tag: "bill:1", url: "./#/notifications", data: { id: 7, type: "bill" } }, 3600, g.f);
  const r2 = await sendFcm("fcm:DEVICE_TOKEN_123", { title: "Task due", body: "Bins" }, 60, g.f);
  assert(r1 === "ok" && r2 === "ok", "ok");
  const oauth = g.calls.filter((c) => c.url.startsWith("https://oauth2"));
  assert(oauth.length === 1, `sign-in once, then cached (${oauth.length})`);
  const jwt = new URLSearchParams(String(oauth[0].init.body)).get("assertion")!;
  const [h, c, s] = jwt.split(".");
  const claim = JSON.parse(new TextDecoder().decode(unb64(c)));
  assert(claim.iss === SA.client_email && claim.scope === "https://www.googleapis.com/auth/firebase.messaging" && claim.aud === "https://oauth2.googleapis.com/token", "claim");
  assert(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", kp.publicKey, unb64(s), new TextEncoder().encode(`${h}.${c}`)), "JWT signature verifies with the service account's key");
  const sendCall = g.calls.find((x) => x.url.includes("/messages:send"))!;
  assert(sendCall.url === "https://fcm.googleapis.com/v1/projects/hivora-test/messages:send", "project url");
  assert((sendCall.init.headers as Record<string, string>).Authorization === "Bearer ya29.fake", "bearer");
  assert(sent.message.token === "DEVICE_TOKEN_123" && sent.message.notification.title === "Task due" && sent.message.android.ttl === "60s", "message");
});

Deno.test("message body: strings only in data, tag and icon set, long text trimmed", () => {
  const m = fcmBody("T", { title: "x".repeat(200), body: "y".repeat(400), tag: "bill:9", url: "./#/home", data: { id: 5, nudgeId: null } }, 3600);
  assert(m.message.notification.title.length === 120 && m.message.notification.body.length === 240, "trim");
  assert(m.message.data.id === "5" && m.message.data.url === "./#/home" && !("nudgeId" in m.message.data), "data strings");
  assert(m.message.android.notification.icon === "ic_stat_hivora" && m.message.android.notification.tag === "bill:9" && m.message.android.priority === "HIGH", "android");
});

Deno.test("uninstalled / replaced token → gone (row deleted); outage → error (try again)", async () => {
  _setAccountForTests(SA);
  const gone = fakeGoogle(() => new Response(JSON.stringify({ error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } }), { status: 404 }));
  assert(await sendFcm("fcm:old", { title: "t", body: "b" }, 60, gone.f) === "gone", "404 UNREGISTERED");
  const bad = fakeGoogle(() => new Response(JSON.stringify({ error: { status: "INVALID_ARGUMENT", message: "The registration token is not a valid FCM registration token" } }), { status: 400 }));
  assert(await sendFcm("fcm:bad", { title: "t", body: "b" }, 60, bad.f) === "gone", "invalid token");
  const down = fakeGoogle(() => new Response(JSON.stringify({ error: { status: "UNAVAILABLE" } }), { status: 503 }));
  assert(await sendFcm("fcm:ok", { title: "t", body: "b" }, 60, down.f) === "error", "503");
  assert(await sendFcm("https://web.push/x", { title: "t", body: "b" }, 60, down.f) === "error", "not an fcm row");
});

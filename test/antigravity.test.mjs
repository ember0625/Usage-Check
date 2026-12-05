import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { normalize, oauthClient, parsePasted } from "../src/antigravity-protocol.js";

// 가짜 Google 서버로 로그인(코드 붙여넣기) → 토큰 교환 → 사용량 조회까지 확인해요.
let mf, kv, store, google = {};
const seen = [];
const summary = (g5, gw, c5, cw) => ({ response: { groups: [
  { displayName: "Gemini Models", buckets: [
    { bucketId: "gemini-weekly", displayName: "Weekly Limit", remaining: { remainingFraction: gw }, resetTime: "2030-01-08T00:00:00Z" },
    { bucketId: "gemini-5h", displayName: "Five Hour Limit", remaining: { remainingFraction: g5 }, resetTime: "2030-01-01T05:00:00Z" },
  ] },
  { displayName: "Claude and GPT models", buckets: [
    { bucketId: "3p-5h", displayName: "Five Hour Limit", remaining: { case: "remainingFraction", value: c5 } },
    { bucketId: "3p-weekly", displayName: "Weekly Limit", remaining: { remainingFraction: cw } },
    { bucketId: "3p-extra", displayName: "Off", disabled: true, remaining: { remainingFraction: 0 } },
  ] },
] } });
before(async () => {
  const built = await build({ entryPoints: ["src/index.js"], bundle: true, write: false, format: "esm", external: ["cloudflare:workers"] });
  mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "usage-check",
    modules: true, script: built.outputFiles[0].text, compatibilityDate: "2026-09-01",
    kvNamespaces: ["KV"], durableObjects: { TOKENS: { className: "TokenStore", useSQLite: true } },
    bindings: { DASHBOARD_PASSWORD: "pw", ANTIGRAVITY_CLIENT_ID: "test-client.apps.googleusercontent.com", ANTIGRAVITY_CLIENT_SECRET: "test-secret" },
    outboundService: async (req) => {
      const url = new URL(req.url);
      const body = req.method === "POST" ? await req.text() : "";
      seen.push({ host: url.hostname, path: url.pathname, body, ua: req.headers.get("User-Agent"), auth: req.headers.get("Authorization") });
      const handler = google[url.hostname + url.pathname];
      return handler ? handler(body, req) : new Response("not found", { status: 404 });
    },
  }] }));
  kv = await mf.getKVNamespace("KV");
  const ns = await mf.getDurableObjectNamespace("TOKENS");
  store = ns.get(ns.idFromName("main"));
  await kv.put("session:s", "1");
});
after(async () => { await mf?.dispose(); });
const authed = { Cookie: "uc_session=s" };
const post = (path, body) => mf.dispatchFetch("https://worker.test" + path, {
  method: "POST", headers: { ...authed, "Content-Type": "application/json" }, body: JSON.stringify(body),
});
const usage = async (refresh = true) => (await (await mf.dispatchFetch("https://worker.test/api/usage" + (refresh ? "?refresh=1" : ""), { headers: authed })).json()).antigravity;

test("pasted codes are read from a bare code or the whole callback address", () => {
  assert.deepEqual(parsePasted("  4/0Abc-123  "), { code: "4/0Abc-123", state: "" });
  assert.deepEqual(parsePasted("https://antigravity.google/oauth-callback?state=s1&code=4%2F0Abc&scope=x"), { code: "4/0Abc", state: "s1" });
  assert.deepEqual(parsePasted(""), { code: "", state: "" });
});

test("client values pasted with their names, quotes or spaces still work", () => {
  const id = "123-abc.apps.googleusercontent.com";
  assert.deepEqual(oauthClient({ ANTIGRAVITY_CLIENT_ID: "ANTIGRAVITY_CLIENT_ID\n" + id + "\n", ANTIGRAVITY_CLIENT_SECRET: ' "s3cret" ' }), { id, secret: "s3cret" });
  assert.deepEqual(oauthClient({ ANTIGRAVITY_CLIENT_ID: id, ANTIGRAVITY_CLIENT_SECRET: "ANTIGRAVITY_CLIENT_SECRET s3cret" }), { id, secret: "s3cret" });
  assert.throws(() => oauthClient({ ANTIGRAVITY_CLIENT_ID: "oops", ANTIGRAVITY_CLIENT_SECRET: "s" }), /apps\.googleusercontent\.com/);
  assert.throws(() => oauthClient({}), /Secret이 없어요/);
});

test("quota groups become Gemini and Claude·GPT limits, five-hour before weekly", () => {
  const { windows } = normalize(summary(0.91, 0.82, 0.73, 0.64));
  assert.deepEqual(windows.map((w) => [w.label, w.used_percent]), [
    ["Gemini 5시간", 9], ["Gemini 주간", 18], ["Claude·GPT 5시간", 27], ["Claude·GPT 주간", 36],
  ]);
  assert.equal(windows[1].resets_at, Date.parse("2030-01-08T00:00:00Z") / 1000);
  assert.equal(windows.some((w) => w.id === "3p-extra"), false, "disabled buckets are skipped");
  assert.throws(() => normalize({ response: { groups: [] } }), /한도 정보가 없어요/);
});

test("login link, code exchange and usage work end to end", async () => {
  const dash = await usage(false);
  assert.equal(dash.connected, false);
  assert.match(dash.login_url, /^\/antigravity\/login\?t=/);

  const go = await mf.dispatchFetch("https://worker.test" + dash.login_url, { redirect: "manual" });
  assert.equal(go.status, 302);
  const auth = new URL(go.headers.get("Location"));
  assert.equal(auth.origin + auth.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(auth.searchParams.get("redirect_uri"), "https://antigravity.google/oauth-callback");
  assert.equal(auth.searchParams.get("code_challenge_method"), "S256");
  assert.equal(auth.searchParams.get("access_type"), "offline");
  assert.equal(auth.searchParams.get("prompt"), "consent");
  assert.equal(auth.searchParams.get("client_id"), "test-client.apps.googleusercontent.com");
  const state = auth.searchParams.get("state");

  google["oauth2.googleapis.com/token"] = (body) => {
    const p = new URLSearchParams(body);
    if (p.get("grant_type") === "authorization_code") {
      assert.equal(p.get("code"), "4/0Good");
      assert.equal(p.get("client_id"), "test-client.apps.googleusercontent.com");
      assert.equal(p.get("client_secret"), "test-secret");
      assert.ok(p.get("code_verifier"));
      return Response.json({ access_token: "at1", refresh_token: "rt1", expires_in: 3600 });
    }
    return Response.json({ error: "invalid_grant" }, { status: 400 });
  };
  google["cloudcode-pa.googleapis.com/v1internal:loadCodeAssist"] = () => Response.json({ cloudaicompanionProject: "proj-1", paidTier: { name: "Google AI Pro" } });
  google["daily-cloudcode-pa.googleapis.com/v1internal:retrieveUserQuotaSummary"] = (body) => {
    assert.deepEqual(JSON.parse(body), { project: "proj-1" });
    return Response.json(summary(0.5, 0.9, 1, 1));
  };

  const wrong = await post("/api/antigravity/finish", { code: `https://antigravity.google/oauth-callback?code=4%2F0Good&state=other` });
  assert.equal(wrong.status, 500);
  assert.match((await wrong.json()).error, /맞지 않아요/);

  const ok = await post("/api/antigravity/finish", { code: `https://antigravity.google/oauth-callback?code=4%2F0Good&state=${state}` });
  assert.equal(ok.status, 200);
  assert.equal((await store.read("antigravity")).refresh_token, "rt1");

  const a = await usage();
  assert.equal(a.connected, true);
  assert.equal(a.usage.ok, true);
  assert.equal(a.usage.plan, "Google AI Pro");
  assert.deepEqual(a.usage.windows.map((w) => [w.label, w.used_percent]), [
    ["Gemini 5시간", 50], ["Gemini 주간", 10], ["Claude·GPT 5시간", 0], ["Claude·GPT 주간", 0],
  ]);
  const call = seen.find((c) => c.path.endsWith("retrieveUserQuotaSummary"));
  assert.match(call.ua, /^antigravity\/hub\//);
  assert.equal(call.auth, "Bearer at1");
});

test("a rejected login client stops before placeholder 100% data, and an expired grant asks to reconnect", async () => {
  google["cloudcode-pa.googleapis.com/v1internal:loadCodeAssist"] = () => Response.json({ ineligibleTiers: [{ reasonCode: "GOOGLE_TOS_NOT_SUPPORTED_BY_CLIENT" }] });
  let a = await usage();
  assert.equal(a.usage.ok, false);
  assert.match(a.usage.error, /GOOGLE_TOS_NOT_SUPPORTED_BY_CLIENT/);
  assert.equal(a.usage.needs_reconnect, false);
  assert.equal(a.usage.windows.length, 4, "keeps the last good numbers");

  // 토큰이 만료돼 갱신이 거부되면(invalid_grant) 다시 연결하라고 해요.
  await store.write("antigravity", { access_token: "at1", refresh_token: "rt1", expires_at: Math.floor(Date.now() / 1000) - 10 });
  a = await usage();
  assert.equal(a.usage.needs_reconnect, true);
  assert.match(a.login_url, /^\/antigravity\/login\?t=/);
});

test("without the Cloudflare secrets the card asks for setup and offers no login link", async () => {
  const built = await build({ entryPoints: ["src/index.js"], bundle: true, write: false, format: "esm", external: ["cloudflare:workers"] });
  const bare = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "bare",
    modules: true, script: built.outputFiles[0].text, compatibilityDate: "2026-09-01",
    kvNamespaces: ["KV"], durableObjects: { TOKENS: { className: "TokenStore", useSQLite: true } },
    bindings: { DASHBOARD_PASSWORD: "pw" },
  }] }));
  try {
    await (await bare.getKVNamespace("KV")).put("session:s", "1");
    const a = (await (await bare.dispatchFetch("https://worker.test/api/usage", { headers: authed })).json()).antigravity;
    assert.equal(a.configured, false);
    assert.equal(a.login_url, undefined);
    const res = await bare.dispatchFetch("https://worker.test/api/antigravity/start", { method: "POST", headers: { ...authed, "Content-Type": "application/json" }, body: "{}" });
    assert.match((await res.json()).error, /ANTIGRAVITY_CLIENT_ID/);
  } finally {
    await bare.dispose();
  }
});

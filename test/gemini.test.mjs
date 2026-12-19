import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { SCOPE_SETS, fields, oauthClient, parsePasted, refreshTokens, usageRows, windowsFromRows } from "../src/gemini-protocol.js";
import { AuthExpiredError } from "../src/util.js";

// ---- protobuf 만들기 (테스트용) ----
const varint = (n) => { const out = []; do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; out.push(b); } while (n); return out; };
const key = (num, wire) => varint(num * 8 + wire);
const msg = (num, bytes) => [...key(num, 2), ...varint(bytes.length), ...bytes];
const int = (num, n) => [...key(num, 0), ...varint(n)];
const flt = (num, v) => { const b = Buffer.alloc(4); b.writeFloatLE(v); return [...key(num, 5), ...b]; };
const str = (num, s) => msg(num, [...Buffer.from(s)]);
const row = ({ label, used, reset }) => msg(2, [
  ...(reset ? msg(1, int(1, reset)) : []), ...(used === undefined ? [] : flt(2, used)), ...(label ? str(3, label) : []),
]);
const group = (type, rows) => msg(3, [...(type === null ? [] : int(1, type)), ...rows.flatMap(row)]);
const payload = (...groups) => Uint8Array.from([...str(1, "opaque"), ...int(2, 2), ...groups.flat()]);

const soon = Math.floor(Date.now() / 1000) + 3600;
const later = Math.floor(Date.now() / 1000) + 4 * 86400;
const usual = () => payload(
  group(2, [{ label: "Weekly limit", used: 0.25, reset: later }]),
  group(1, [{ label: "Current usage", used: 0.5, reset: soon }]),
);

test("usage groups become five-hour and weekly limits, a missing percentage is 0%", () => {
  assert.deepEqual(windowsFromRows(usageRows(usual())), [
    { id: "GXU_FIVE_HOURLY", label: "5시간", used_percent: 50, resets_at: soon },
    { id: "GXU_WEEKLY", label: "주간", used_percent: 25, resets_at: later },
  ]);
  // protobuf는 0을 보내지 않아요. 사용률이 빠진 줄은 0%예요.
  const zero = windowsFromRows(usageRows(payload(group(1, [{ label: "Current usage", reset: soon }]), group(2, [{ label: "Weekly limit", reset: later }]))));
  assert.deepEqual(zero.map((w) => [w.label, w.used_percent]), [["5시간", 0], ["주간", 0]]);
});

test("without a group type the title or the reset time decides the window", () => {
  const byLabel = usageRows(payload(group(null, [{ label: "Weekly limit", used: 0.1 }, { label: "Current usage", used: 0.2 }])));
  assert.deepEqual(windowsFromRows(byLabel).map((w) => [w.label, w.used_percent]), [["5시간", 20], ["주간", 10]]);
  const byTime = usageRows(payload(group(null, [{ label: "?", used: 0.3, reset: later }, { label: "?", used: 0.4, reset: soon }])));
  assert.deepEqual(windowsFromRows(byTime).map((w) => [w.label, w.used_percent]), [["5시간", 40], ["주간", 30]]);
  // 같은 종류가 여럿이면 가장 많이 쓴 쪽
  const two = usageRows(payload(group(1, [{ label: "a", used: 0.1 }]), group(1, [{ label: "b", used: 0.7 }])));
  assert.deepEqual(windowsFromRows(two).map((w) => w.used_percent), [70]);
});

test("broken protobuf and out-of-range numbers are rejected", () => {
  assert.throws(() => fields(Uint8Array.from([0x1a, 0x05, 0x01])), /해석하지 못했어요/);
  assert.throws(() => fields(Uint8Array.from([0x0b])), /해석하지 못했어요/, "group wire types are not used");
  assert.throws(() => usageRows(payload(group(1, [{ label: "x", used: 3 }]))), /해석하지 못했어요/);
  assert.deepEqual(usageRows(new Uint8Array(0)), []);
});

test("the pasted localhost address, a bare code or a cancelled login are read", () => {
  assert.deepEqual(parsePasted("http://localhost:8085/?state=s1&code=4%2F0Abc&scope=x"), { code: "4/0Abc", state: "s1", error: "" });
  assert.deepEqual(parsePasted("  4/0Abc  "), { code: "4/0Abc", state: "", error: "" });
  assert.equal(parsePasted("http://localhost:8085/?error=access_denied&state=s1").error, "access_denied");
});

test("client values copied together with quotes, commas or their names still work", () => {
  const id = "123-abc.apps.googleusercontent.com";
  // 소스 코드에서 줄째 복사한 경우
  assert.deepEqual(oauthClient({ GEMINI_CLIENT_ID: `clientId: "${id}",`, GEMINI_CLIENT_SECRET: 'clientSecret: "GOCSPX-a_b-c",' }), { id, secret: "GOCSPX-a_b-c" });
  assert.deepEqual(oauthClient({ GEMINI_CLIENT_ID: id, GEMINI_CLIENT_SECRET: "GEMINI_CLIENT_SECRET\nGOCSPX-x\n" }), { id, secret: "GOCSPX-x" });
  assert.throws(() => oauthClient({ GEMINI_CLIENT_ID: id, GEMINI_CLIENT_SECRET: "oops" }), /GOCSPX-/);
});

test("token refresh asks for the narrowest scope first and moves on only when Google refuses that scope", async () => {
  const env = { GEMINI_CLIENT_ID: "1-x.apps.googleusercontent.com", GEMINI_CLIENT_SECRET: "GOCSPX-s" };
  const calls = [];
  const real = globalThis.fetch;
  try {
    globalThis.fetch = async (url, init) => {
      const p = new URLSearchParams(init.body);
      calls.push(p.get("scope"));
      if (p.get("scope") === SCOPE_SETS[0].join(" ")) return Response.json({ error: "invalid_scope" }, { status: 400 });
      return Response.json({ access_token: "at", expires_in: 3600 });
    };
    const next = await refreshTokens({ refresh_token: "rt", scope_level: 0 }, env);
    assert.deepEqual(calls, [SCOPE_SETS[0].join(" "), SCOPE_SETS[1].join(" ")]);
    assert.equal(next.scope_level, 1);
    assert.equal(next.refresh_token, "rt", "the refresh token is kept");

    globalThis.fetch = async () => Response.json({ error: "invalid_grant", error_description: "private detail" }, { status: 400 });
    await assert.rejects(refreshTokens({ refresh_token: "rt", scope_level: 1 }, env), (e) => e instanceof AuthExpiredError && !e.message.includes("private"));
  } finally { globalThis.fetch = real; }
});

// ---- Worker 전체 흐름 ----
let mf, kv, store, google = {};
const seen = [];
before(async () => {
  const built = await build({ entryPoints: ["src/index.js"], bundle: true, write: false, format: "esm", external: ["cloudflare:workers"] });
  mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "usage-check",
    modules: true, script: built.outputFiles[0].text, compatibilityDate: "2026-09-01",
    kvNamespaces: ["KV"], durableObjects: { TOKENS: { className: "TokenStore", useSQLite: true } },
    bindings: { DASHBOARD_PASSWORD: "pw", GEMINI_CLIENT_ID: "test-gemini.apps.googleusercontent.com", GEMINI_CLIENT_SECRET: "GOCSPX-test" },
    outboundService: async (req) => {
      const url = new URL(req.url);
      const body = req.method === "POST" ? new Uint8Array(await req.arrayBuffer()) : new Uint8Array(0);
      seen.push({ host: url.hostname, path: url.pathname, body, auth: req.headers.get("Authorization"), type: req.headers.get("Content-Type") });
      const handler = google[url.hostname + url.pathname];
      return handler ? handler(new TextDecoder().decode(body), req) : new Response("not found", { status: 404 });
    },
  }] }));
  kv = await mf.getKVNamespace("KV");
  const ns = await mf.getDurableObjectNamespace("TOKENS");
  store = ns.get(ns.idFromName("main"));
  await kv.put("session:s", "1");
  await kv.put("widget:key", "wkey");
});
after(async () => { await mf?.dispose(); });
const authed = { Cookie: "uc_session=s" };
const post = (path, body) => mf.dispatchFetch("https://worker.test" + path, {
  method: "POST", headers: { ...authed, "Content-Type": "application/json" }, body: JSON.stringify(body),
});
const usage = async (refresh = true) => (await (await mf.dispatchFetch("https://worker.test/api/usage" + (refresh ? "?refresh=1" : ""), { headers: authed })).json()).gemini;
const rpcError = (status, message) => new Response(Uint8Array.from([...int(1, 7), ...str(2, message)]), { status, headers: { "Content-Type": "application/x-protobuf" } });

test("old iPhone or cookie results are not shown once Gemini is fetched by the Worker", async () => {
  await store.setState("usage:gemini", { ok: true, via: "phone", fetched_at: 1, windows: [{ id: "GXU_WEEKLY", label: "주간", used_percent: 9, resets_at: null }] });
  const dash = await usage(false);
  assert.equal(dash.connected, false);
  assert.equal(dash.usage, null);
  assert.equal(dash.configured, true);
  assert.match(dash.login_url, /^\/gemini\/login\?t=/);
  // 예전 아이폰 위젯 주소는 없어졌어요.
  assert.equal((await mf.dispatchFetch("https://worker.test/api/widget/gemini?key=wkey", { method: "POST", body: "{}" })).status, 401);
});

test("login, scope fallback, usage, re-login after 401 and disconnect work end to end", async () => {
  const dash = await usage(false);
  const go = await mf.dispatchFetch("https://worker.test" + dash.login_url, { redirect: "manual" });
  assert.equal(go.status, 302);
  const auth = new URL(go.headers.get("Location"));
  assert.equal(auth.origin + auth.pathname, "https://accounts.google.com/o/oauth2/auth");
  assert.equal(auth.searchParams.get("redirect_uri"), "http://localhost:8085");
  assert.equal(auth.searchParams.get("scope"), "https://www.googleapis.com/auth/flexible-api");
  assert.equal(auth.searchParams.get("code_challenge_method"), "S256");
  assert.equal(auth.searchParams.get("access_type"), "offline");
  assert.equal(auth.searchParams.get("client_id"), "test-gemini.apps.googleusercontent.com");
  const state = auth.searchParams.get("state");

  let issued = 0;
  const scopesAsked = [];
  google["www.googleapis.com/oauth2/v4/token"] = (body) => {
    const p = new URLSearchParams(body);
    assert.equal(p.get("client_secret"), "GOCSPX-test");
    if (p.get("grant_type") === "authorization_code") {
      assert.equal(p.get("code"), "4/0Good");
      assert.equal(p.get("redirect_uri"), "http://localhost:8085");
      assert.ok(p.get("code_verifier"));
      return Response.json({ access_token: "login-only", refresh_token: "rt1", expires_in: 3600 });
    }
    scopesAsked.push(p.get("scope"));
    return Response.json({ access_token: "at" + ++issued, expires_in: 3600 });
  };
  // 첫 단계 권한(gemini만)으로는 권한이 모자란다고 답해요.
  google["robinfrontend-pa.googleapis.com/$rpc/assistant.mobile.robin.RobinService/GetUsageInfo"] = (_b, req) =>
    req.headers.get("Authorization") === "Bearer at1" ? rpcError(403, "Request had insufficient authentication scopes.") : new Response(usual(), { headers: { "Content-Type": "application/x-protobuf" } });

  // Google이 클라이언트를 거절하면 이유와 고칠 곳을 알려줘요.
  const realToken = google["www.googleapis.com/oauth2/v4/token"];
  google["www.googleapis.com/oauth2/v4/token"] = () => Response.json({ error: "invalid_client", error_description: "The provided client secret is invalid." }, { status: 401 });
  const refused = await post("/api/gemini/finish", { code: `http://localhost:8085/?state=${state}&code=4%2F0Good` });
  assert.match((await refused.json()).error, /HTTP 401 invalid_client \(The provided client secret is invalid\.\) — Cloudflare의 GEMINI_CLIENT_SECRET/);
  google["www.googleapis.com/oauth2/v4/token"] = realToken;

  const wrong = await post("/api/gemini/finish", { code: `http://localhost:8085/?state=other&code=4%2F0Good` });
  assert.equal(wrong.status, 500);
  assert.match((await wrong.json()).error, /맞지 않아요/);
  const ok = await post("/api/gemini/finish", { code: `http://localhost:8085/?state=${state}&code=4%2F0Good&scope=x` });
  assert.equal(ok.status, 200);

  let g = await usage();
  assert.equal(g.connected, true);
  assert.equal(g.usage.ok, true, JSON.stringify(g.usage));
  assert.deepEqual(g.usage.windows.map((w) => [w.label, w.used_percent]), [["5시간", 50], ["주간", 25]]);
  assert.deepEqual(scopesAsked, [SCOPE_SETS[0].join(" "), SCOPE_SETS[1].join(" ")], "the login-only token is never used; scopes widen only after a scope refusal");
  assert.equal((await store.read("gemini")).scope_level, 1, "the working scope is remembered");
  const call = seen.findLast((c) => c.path.endsWith("GetUsageInfo"));
  assert.equal(call.type, "application/x-protobuf");
  assert.equal(call.body.length, 0);
  assert.ok(!JSON.stringify(g).includes("rt1") && !JSON.stringify(g).includes("at2"), "no tokens reach the dashboard");

  // 위젯도 같은 값을 받아요.
  const widget = await (await mf.dispatchFetch("https://worker.test/api/widget?key=wkey")).json();
  assert.equal(widget.gemini.windows[1].used_percent, 25);

  // 로그인이 풀리면(갱신 거부) 다시 연결하라고 알려요. 마지막 값은 남겨 둬요.
  google["robinfrontend-pa.googleapis.com/$rpc/assistant.mobile.robin.RobinService/GetUsageInfo"] = () => rpcError(401, "Request had invalid authentication credentials.");
  google["www.googleapis.com/oauth2/v4/token"] = () => Response.json({ error: "invalid_grant" }, { status: 400 });
  g = await usage();
  assert.equal(g.usage.ok, false);
  assert.equal(g.usage.needs_reconnect, true);
  assert.equal(g.usage.windows[0].used_percent, 50);
  assert.match(g.login_url, /^\/gemini\/login\?t=/);

  // 연결 해제는 Google에서도 토큰을 폐기해요.
  let revoked = null;
  google["oauth2.googleapis.com/revoke"] = (body) => { revoked = new URLSearchParams(body).get("token"); return new Response(""); };
  assert.equal((await post("/api/gemini/disconnect", {})).status, 200);
  assert.equal(revoked, "rt1");
  assert.equal(await store.read("gemini"), null);
  assert.equal((await usage(false)).connected, false);
});

test("a reply without limits keeps only the limit rows for diagnosis", async () => {
  await store.write("gemini", { access_token: "atx", refresh_token: "rtx", expires_at: Math.floor(Date.now() / 1000) + 7200, scope_level: 0 });
  google["robinfrontend-pa.googleapis.com/$rpc/assistant.mobile.robin.RobinService/GetUsageInfo"] = () => new Response(payload(), { headers: { "Content-Type": "application/x-protobuf" } });
  const g = await usage();
  assert.equal(g.usage.ok, false);
  assert.match(g.usage.error, /원본 응답/);
  assert.deepEqual(g.usage.raw, { rows: [], scope_level: 0 });
  google["robinfrontend-pa.googleapis.com/$rpc/assistant.mobile.robin.RobinService/GetUsageInfo"] = () => rpcError(403, "The caller does not have permission");
  const denied = await usage();
  assert.match(denied.usage.error, /HTTP 403 The caller does not have permission/);
  assert.equal(denied.usage.needs_reconnect, false);
});

test("without the client secrets the card asks for setup instead of a login", async () => {
  const built = await build({ entryPoints: ["src/index.js"], bundle: true, write: false, format: "esm", external: ["cloudflare:workers"] });
  const bare = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "usage-check", modules: true, script: built.outputFiles[0].text,
    compatibilityDate: "2026-09-01", kvNamespaces: ["KV"], durableObjects: { TOKENS: { className: "TokenStore", useSQLite: true } },
    bindings: { DASHBOARD_PASSWORD: "pw" } }] }));
  try {
    await (await bare.getKVNamespace("KV")).put("session:s", "1");
    const g = (await (await bare.dispatchFetch("https://worker.test/api/usage", { headers: authed })).json()).gemini;
    assert.equal(g.configured, false);
    assert.equal(g.connected, false);
  } finally { await bare.dispose(); }
});

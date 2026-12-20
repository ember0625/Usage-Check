import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { normalize, parseActionResponse, parseMuseCookies, validateUsage } from "../src/muse.js";
import { fetchUsage, fetchWithSavedCookie, mergeCookies, openCookie, runRelay, sealCookie } from "../scripts/muse-relay.mjs";

// muse.ai 설정 화면의 서버 액션 응답과 같은 모양 (값은 가짜)
const subscription = (over = {}) => ({
  subscriptionType: "PAID",
  tier: { tierId: "t-private-1", name: " Power ", tierCode: "HATCH_POWER", isPaid: true, rank: 1 },
  usage: { state: "METERED", percentUsed: 37.5, resetsAt: 1797724994, quotaStatus: "SUFFICIENT" },
  statusSubtitle: "private subtitle", usageRowLabel: "Power plan", usageRowValueLabel: "37% used",
  topupBalance: 120000000, topupTotal: 120000000,
  managementActions: { primaryCta: null, managementRows: [] }, agreement: null,
  ...over,
});
const rsc = (result) => '0:{"a":"$@1","q":"","i":false}\n1:' + JSON.stringify(result) + "\n";
const isCode = (code) => (e) => e.code === code;

test("normalizes the subscription to a weekly window, plan and top-up tokens only", () => {
  const usage = normalize(parseActionResponse(rsc({ success: true, subscription: subscription() })));
  assert.deepEqual(usage, { windows: [{ id: "weekly", label: "주간", used_percent: 37.5, resets_at: 1797724994 }], plan: "Power", topup_tokens: 3000000000 });
  assert.equal(JSON.stringify(usage).includes("private"), false);
  // 실제 0%는 유효하고, 추가 토큰이 0이면 빼요.
  const free = normalize({ success: true, subscription: subscription({ usage: { state: "METERED", percentUsed: 0, resetsAt: 1797724994 }, topupBalance: 0 }) });
  assert.equal(free.windows[0].used_percent, 0);
  assert.equal("topup_tokens" in free, false);
  assert.equal(normalize({ success: true, subscription: subscription({ usage: { state: "METERED", percentUsed: 140, resetsAt: 0 } }) }).windows[0].used_percent, 100);
});

test("unmetered, missing and malformed responses fail with a clear code", () => {
  assert.throws(() => normalize({ success: true, subscription: subscription({ usage: { state: "UNLIMITED" } }) }), isCode("no_quota"));
  assert.throws(() => normalize({ success: true, subscription: subscription({ usage: null }) }), isCode("no_quota"));
  assert.throws(() => normalize({ success: false }), isCode("schema"));
  assert.throws(() => parseActionResponse("garbage"), isCode("schema"));
  assert.throws(() => parseActionResponse('0:{"a":"$@1"}\n'), isCode("schema"));
});

test("Worker payload validation keeps only the allowed fields", () => {
  const ok = { windows: [{ id: "weekly", label: "x", used_percent: 12, resets_at: 1797724994, raw: "private" }], plan: "Power", topup_tokens: 5, cookie: "private" };
  const v = validateUsage(ok);
  assert.deepEqual(v, { windows: [{ id: "weekly", label: "주간", used_percent: 12, resets_at: 1797724994 }], plan: "Power", topup_tokens: 5 });
  assert.throws(() => validateUsage({ windows: [{ id: "weekly", used_percent: "12", resets_at: null }] }));
  assert.throws(() => validateUsage({ windows: [{ id: "five_hour", used_percent: 12, resets_at: null }] }));
  assert.throws(() => validateUsage({ windows: [{ id: "weekly", used_percent: 101, resets_at: null }] }));
  assert.throws(() => validateUsage({ windows: [{ id: "weekly", used_percent: 1, resets_at: null }], topup_tokens: -1 }));
});

test("only muse.ai cookies are sent", () => {
  const exported = JSON.stringify([
    { name: "sess", value: "a1", domain: "muse.ai", path: "/" },
    { name: "csrf", value: "b2", domain: ".muse.ai", path: "/" },
    { name: "SID", value: "google-private", domain: ".google.com", path: "/" },
    { name: "old", value: "x", domain: "muse.ai", expirationDate: 1 },
  ]);
  assert.equal(parseMuseCookies(exported), "sess=a1; csrf=b2");
  assert.equal(parseMuseCookies("sess=a1; csrf=b2"), "sess=a1; csrf=b2");
  assert.throws(() => parseMuseCookies("Cookie: sess=a1"), isCode("cookie_format"));
  assert.throws(() => parseMuseCookies(JSON.stringify([{ name: "SID", value: "x", domain: ".google.com" }])), isCode("cookie_format"));
});

// muse.ai를 흉내 내요. 액션 ID는 설정 화면 → 공개 스크립트 → 하위 스크립트 안에 있어요.
function fakeMuse({ actionId = "a".repeat(42), deploymentId = "dpl_1", result = { success: true, subscription: subscription() }, settingsStatus = 200, setCookie = [], accept = () => true } = {}) {
  const calls = [];
  const fetchImpl = async (url, opts = {}) => {
    const u = new URL(url);
    calls.push({ url: u.pathname, method: opts.method || "GET", headers: opts.headers || {} });
    const withCookies = (headers) => { const h = new Headers(headers); for (const c of setCookie) h.append("set-cookie", c); return h; };
    if (u.pathname === "/settings" && !accept(opts.headers?.Cookie || "")) {
      return new Response("", { status: 401, headers: { "set-cookie": "hatch_sess=; Max-Age=0; Path=/" } });
    }
    assert.equal(u.hostname, "muse.ai", "requests go only to muse.ai");
    if (u.pathname === "/api/client-version") return Response.json({ deploymentId, gitHash: "x" });
    if (u.pathname === "/settings" && (opts.method || "GET") === "GET") {
      return new Response('<script src="/_next/static/immutable/chunks/main.js"></script>', { status: settingsStatus, headers: withCookies({ "content-type": "text/html" }) });
    }
    if (u.pathname === "/_next/static/immutable/chunks/main.js") return new Response('import("static/immutable/chunks/settings.js")');
    if (u.pathname === "/_next/static/immutable/chunks/settings.js") {
      return new Response(`let i=(0,t.createServerReference)("${actionId}",t.callServer,void 0,t.findSourceMapURL,"fetchSubscriptionAction");`);
    }
    if (u.pathname === "/settings" && opts.method === "POST") {
      if (opts.headers["Next-Action"] !== actionId) return new Response("", { status: 404, headers: { "x-nextjs-action-not-found": "1" } });
      assert.equal(opts.headers.Origin, "https://muse.ai");
      assert.equal(opts.headers["x-deployment-id"], deploymentId);
      return new Response(rsc(result), { headers: withCookies({ "content-type": "text/x-component" }) });
    }
    return new Response("not found", { status: 404 });
  };
  return { fetchImpl, calls };
}

test("finds the action id, reuses it for the same deployment and rediscovers after a deploy", async () => {
  const saved = [];
  const first = fakeMuse();
  const usage = await fetchUsage("sess=a1", { fetchImpl: first.fetchImpl, cache: null, onCache: (c) => saved.push(c) });
  assert.equal(usage.windows[0].used_percent, 37.5);
  assert.deepEqual(saved, [{ deploymentId: "dpl_1", actionId: "a".repeat(42) }]);
  assert.ok(first.calls.every((c) => !c.headers.Cookie || c.url === "/settings"), "the cookie is sent only to the settings page");

  const again = fakeMuse();
  await fetchUsage("sess=a1", { fetchImpl: again.fetchImpl, cache: saved[0], onCache: () => assert.fail("no new cache") });
  assert.equal(again.calls.filter((c) => c.url.endsWith(".js")).length, 0, "a cached id skips the script search");

  const deployed = fakeMuse({ actionId: "b".repeat(42) });
  const after = [];
  await fetchUsage("sess=a1", { fetchImpl: deployed.fetchImpl, cache: { deploymentId: "dpl_1", actionId: "a".repeat(42) }, onCache: (c) => after.push(c) });
  assert.deepEqual(after, [{ deploymentId: "dpl_1", actionId: "b".repeat(42) }], "an unknown action id is looked up again");
});

test("logged-out cookies report auth; relay sends only normalized data and never the cookie", async () => {
  await assert.rejects(fetchUsage("sess=a1", { fetchImpl: fakeMuse({ settingsStatus: 401 }).fetchImpl, cache: null, onCache() {} }), isCode("auth"));
  await assert.rejects(fetchUsage("sess=a1", { fetchImpl: fakeMuse({ result: { success: false, error: "x" } }).fetchImpl, cache: null, onCache() {} }), isCode("auth"));

  const muse = fakeMuse();
  const sent = [];
  const logs = [];
  const code = await runRelay({ MUSE_COOKIE: "sess=private-cookie", WORKER_URL: "https://worker.example", RELAY_SECRET: "s" }, {
    fetchImpl: async (url, opts) => {
      if (new URL(url).hostname === "worker.example") { sent.push(JSON.parse(opts.body)); return new Response("{}"); }
      return muse.fetchImpl(url, opts);
    },
    log: (m) => logs.push(m), error: (m) => logs.push(m),
  });
  assert.equal(code, 0);
  assert.deepEqual(sent, [{ ok: true, data: { windows: [{ id: "weekly", label: "주간", used_percent: 37.5, resets_at: 1797724994 }], plan: "Power", topup_tokens: 3000000000 } }]);
  assert.equal(JSON.stringify(sent).includes("private"), false);
  assert.equal(logs.join().includes("private"), false);
});

test("refreshed login cookies are kept encrypted, reused and dropped when they stop working", async () => {
  const secret = "hatch_sess=old; dpr=2";
  // 응답이 새 로그인 쿠키를 주면 합쳐서 암호화해 저장해요. 지우는 값과 다른 도메인 쿠키는 버려요.
  let box = null;
  const muse = fakeMuse({ setCookie: ["hatch_sess=new; Path=/; Max-Age=604800; HttpOnly; Secure", "hatch_gw=; Max-Age=0", "x=1; Domain=evil.example"] });
  const r = await fetchWithSavedCookie(secret, { fetchImpl: muse.fetchImpl, cache: null, onCache() {}, box: null, save: (b) => { box = b; return true; }, now: 1000 });
  assert.equal(r.data.windows[0].used_percent, 37.5);
  assert.equal(r.saved, true);
  assert.equal(JSON.stringify(box).includes("new"), false, "the saved cookie is encrypted");
  assert.deepEqual(openCookie(secret, box), { header: "hatch_sess=new; dpr=2", at: 1000 });
  assert.equal(openCookie("hatch_sess=other", box), null, "a newly registered cookie ignores the old cache");

  // 저장한 쿠키를 먼저 써요. 6시간 안이고 쿠키가 그대로면 다시 저장하지 않아요.
  const cache = { deploymentId: "dpl_1", actionId: "a".repeat(42) };
  const reuse = fakeMuse({ accept: (c) => c === "hatch_sess=new; dpr=2" });
  const again = await fetchWithSavedCookie(secret, { fetchImpl: reuse.fetchImpl, cache, onCache() {}, box, save: () => assert.fail("nothing to save"), now: 2000 });
  assert.equal(again.saved, false);
  assert.equal(reuse.calls.some((c) => c.url === "/settings" && c.method === "GET"), false, "a recent cookie skips the settings page");
  // 6시간이 지나면 설정 화면을 한 번 열어 새 쿠키를 받고 시각을 새로 적어요.
  let touched = null;
  const later = fakeMuse({ accept: (c) => c.startsWith("hatch_sess=new") });
  await fetchWithSavedCookie(secret, { fetchImpl: later.fetchImpl, cache, onCache() {}, box, save: (b) => { touched = b; return true; }, now: 1000 + 6 * 3600 });
  assert.equal(later.calls.filter((c) => c.url === "/settings" && c.method === "GET").length, 1);
  assert.equal(openCookie(secret, touched).at, 1000 + 6 * 3600);

  // 저장한 쿠키가 거부되면 등록한 쿠키로 다시 시도해요.
  let rebox = null;
  const expired = fakeMuse({ accept: (c) => c.includes("hatch_sess=old") });
  const back = await fetchWithSavedCookie(secret, { fetchImpl: expired.fetchImpl, cache: null, onCache() {}, box, save: (b) => { rebox = b; return true; }, now: 3000 });
  assert.equal(back.saved, true);
  assert.equal(openCookie(secret, rebox).header, "hatch_sess=old; dpr=2");

  // 둘 다 거부되면 로그인 오류예요.
  await assert.rejects(fetchWithSavedCookie(secret, { fetchImpl: fakeMuse({ accept: () => false }).fetchImpl, cache: null, onCache() {}, box, save: () => true, now: 4000 }), isCode("auth"));
  assert.equal(mergeCookies("a=1; b=2", new Map([["b", "3"], ["c", "4"]])), "a=1; b=3; c=4");
  assert.equal(openCookie(secret, { ...sealCookie(secret, "a=1", 1), tag: "AAAAAAAAAAAAAAAAAAAAAA==" }), null);
});

// ---- Worker ----
let mf, store;
before(async () => {
  const built = await build({ entryPoints: ["src/index.js"], bundle: true, write: false, format: "esm", external: ["cloudflare:workers"] });
  mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "usage-check", modules: true, script: built.outputFiles[0].text, compatibilityDate: "2026-09-01",
    kvNamespaces: ["KV"], durableObjects: { TOKENS: { className: "TokenStore", useSQLite: true } },
    bindings: { DASHBOARD_PASSWORD: "pw", RELAY_SECRET: "test-relay" }, outboundService: async () => new Response(null, { status: 204 }) }] }));
  const ns = await mf.getDurableObjectNamespace("TOKENS");
  store = ns.get(ns.idFromName("main"));
  await (await mf.getKVNamespace("KV")).put("session:s", "1");
});
after(async () => { await mf?.dispose(); });
const send = (payload, secret = "test-relay") => mf.dispatchFetch("https://worker.test/relay/muse/usage", {
  method: "POST", headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" }, body: JSON.stringify(payload),
});
const dashboard = async () => (await mf.dispatchFetch("https://worker.test/api/usage", { headers: { Cookie: "uc_session=s" } })).json();

test("the Worker stores validated Muse usage, keeps it on errors and clears it when the cookie is removed", async () => {
  const data = { windows: [{ id: "weekly", label: "주간", used_percent: 37.5, resets_at: 1797724994 }], plan: "Power", topup_tokens: 3000000000 };
  assert.equal((await send({ ok: true, data }, "wrong")).status, 401);
  assert.equal((await send({ ok: true, data: { ...data, windows: [{ ...data.windows[0], used_percent: "37" }] } })).status, 400);
  assert.equal((await send({ ok: true, data: { ...data, secret: "must-not-store" } })).status, 200);
  let muse = (await dashboard()).muse;
  assert.equal(muse.connected, true);
  assert.equal(muse.relay, true);
  assert.equal(muse.usage.windows[0].used_percent, 37.5);
  assert.equal(muse.usage.plan, "Power");
  assert.equal(muse.usage.topup_tokens, 3000000000);
  assert.equal(JSON.stringify(muse).includes("must-not-store"), false);

  const first = await send({ ok: false, code: "auth" });
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { ok: true, repeat: false }, "the first failure is reported as new");
  assert.deepEqual(await (await send({ ok: false, code: "auth" })).json(), { ok: true, repeat: true }, "the same error again is a repeat");
  assert.deepEqual(await (await send({ ok: false, code: "unavailable" })).json(), { ok: true, repeat: false }, "a different error is new");
  assert.equal((await send({ ok: false, code: "auth" })).status, 200);
  muse = (await dashboard()).muse;
  assert.equal(muse.usage.ok, false);
  assert.equal(muse.usage.needs_reconnect, true);
  assert.equal(muse.usage.windows[0].used_percent, 37.5, "the last good value stays");
  assert.match(muse.usage.error, /MUSE_COOKIE/);

  assert.equal((await send({ ok: false, code: "unknown" })).status, 400);
  assert.equal((await send({ ok: false, code: "not_configured" })).status, 200);
  muse = (await dashboard()).muse;
  assert.equal(muse.connected, false);
  assert.equal(muse.usage.windows, undefined, "removing the cookie drops the old numbers");

  const widget = (await store.getState(["usage:gemini"]))["usage:gemini"];
  assert.equal(widget, null, "Gemini is untouched");
});

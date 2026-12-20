import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { normalizeMint, startDevice } from "../src/muse-account-protocol.js";

const mint = (extra = {}) => ({
  api_key: "SECRET-API-KEY", require_payment: false, action_url: null,
  user_full_name: "Private Name", user_email: "private@example.com", user_avatar_url: "https://example.com/a.png",
  is_subs_active: true, subs_tier_id: "t1", subs_tier_name: "Power", is_subs_upgrade_available: false,
  has_payment_method: true, can_subscribe: false,
  subs_usage: { window: { used_percent: 12.5, resets_at: 1800000000, window_duration_mins: 300 }, weekly: { used_percent: 40, resets_at: "2027-01-01T00:00:00Z" } },
  ...extra,
});

test("the key-mint response becomes 5-hour and weekly windows; the API key and account details are dropped", () => {
  const u = normalizeMint(mint());
  assert.deepEqual(u, { windows: [
    { id: "muse-short", label: "5시간", used_percent: 12.5, resets_at: 1800000000 },
    { id: "weekly", label: "주간", used_percent: 40, resets_at: 1798761600 },
  ], plan: "Power" });
  // 밀리초·camelCase·주간만 있는 응답도 읽어요.
  assert.deepEqual(normalizeMint(mint({ subs_usage: { weekly: { usedPercent: 101, resetsAtMs: 1800000000000 } } })).windows,
    [{ id: "weekly", label: "주간", used_percent: 100, resets_at: 1800000000 }]);
  // 모르는 모양이면 '원본 응답'에 모양만 남기고 키·이메일·이름은 남기지 않아요.
  let err;
  try { normalizeMint(mint({ subs_usage: { other: { pct: 3, note: "private@example.com" } } })); } catch (e) { err = e; }
  assert.match(err.message, /사용률을 찾지 못했어요/);
  const raw = JSON.stringify(err.raw);
  assert.ok(raw.includes("pct") && raw.includes("api_key"), "keeps the shape");
  for (const secret of ["SECRET-API-KEY", "private@example.com", "Private Name"]) assert.equal(raw.includes(secret), false, secret);
  assert.throws(() => normalizeMint(mint({ subs_usage: null, is_subs_active: false })), /활성화된 Muse 구독이 없어요/);
});

test("device login only accepts a Meta verification page", async () => {
  const real = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({ device_code: "d", user_code: "ABCD-EFGH", verification_uri: "https://evil.example/device", expires_in: 600, interval: 1 });
    await assert.rejects(startDevice(), /인증 주소/);
    globalThis.fetch = async (url, opts) => {
      assert.equal(String(url), "https://auth.meta.com/oidc/device/authorization/");
      assert.equal(new URLSearchParams(opts.body).get("client_id"), "1031625952748946");
      return Response.json({ device_code: "d", user_code: "ABCD-EFGH", verification_uri: "https://auth.meta.com/oauth/device/", verification_uri_complete: "https://auth.meta.com/oauth/device/?code=ABCD-EFGH", expires_in: 600, interval: 1 });
    };
    const p = await startDevice();
    assert.equal(p.url, "https://auth.meta.com/oauth/device/?code=ABCD-EFGH");
    assert.equal(p.interval, 3, "polls no faster than every 3 seconds");
  } finally { globalThis.fetch = real; }
});

// ---- Worker ----
let mf, store;
const upstream = { mint: () => Response.json(mint()), token: () => Response.json({ access_token: "meta-access", token_type: "bearer" }), calls: [] };
before(async () => {
  const built = await build({ entryPoints: ["src/index.js"], bundle: true, write: false, format: "esm", external: ["cloudflare:workers"] });
  mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "usage-check", modules: true, script: built.outputFiles[0].text, compatibilityDate: "2026-09-01",
    kvNamespaces: ["KV"], durableObjects: { TOKENS: { className: "TokenStore", useSQLite: true } },
    bindings: { DASHBOARD_PASSWORD: "pw", RELAY_SECRET: "test-relay" },
    outboundService: async (req) => {
      const u = new URL(req.url);
      upstream.calls.push({ host: u.hostname, path: u.pathname, auth: req.headers.get("Authorization") });
      if (u.hostname === "auth.meta.com" && u.pathname === "/oidc/device/authorization/") {
        return Response.json({ device_code: "dev-code", user_code: "ABCD-EFGH", verification_uri: "https://auth.meta.com/oauth/device/", verification_uri_complete: "https://auth.meta.com/oauth/device/?code=ABCD-EFGH", expires_in: 600, interval: 1 });
      }
      if (u.hostname === "auth.meta.com" && u.pathname === "/oidc/device/token/") return upstream.token(new URLSearchParams(await req.text()));
      if (u.hostname === "api.meta.ai" && u.pathname === "/muse-code/key" && req.method === "POST") return upstream.mint(req);
      return new Response(null, { status: 204 });
    } }] }));
  const ns = await mf.getDurableObjectNamespace("TOKENS");
  store = ns.get(ns.idFromName("main"));
  await (await mf.getKVNamespace("KV")).put("session:s", "1");
});
after(async () => { await mf?.dispose(); });
const api = async (path, body) => (await mf.dispatchFetch("https://worker.test" + path, body === undefined
  ? { headers: { Cookie: "uc_session=s" } }
  : { method: "POST", headers: { Cookie: "uc_session=s", "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
const relay = (payload) => mf.dispatchFetch("https://worker.test/relay/muse/usage", {
  method: "POST", headers: { Authorization: "Bearer test-relay", "Content-Type": "application/json" }, body: JSON.stringify(payload) });

test("Meta account login, usage, cookie top-up merge, expiry and disconnect through the Worker", async () => {
  // 연결 전에는 예전 쿠키 중계 카드예요.
  let dash = await api("/api/usage");
  assert.equal(dash.muse.account, false);
  assert.equal(dash.muse.connected, false);

  const started = await api("/api/muse/start", {});
  assert.equal(started.user_code, "ABCD-EFGH");
  assert.equal(started.url, "https://auth.meta.com/oauth/device/?code=ABCD-EFGH");
  assert.equal(JSON.stringify(started).includes("dev-code"), false, "the device code stays on the server");
  assert.equal((await api("/api/muse/poll", {})).pending, true, "waits for the poll interval");

  let pending = true;
  upstream.token = (form) => {
    assert.equal(form.get("device_code"), "dev-code");
    if (pending) { pending = false; return Response.json({ error: "authorization_pending" }, { status: 400 }); }
    return Response.json({ access_token: "meta-access", token_type: "bearer" });
  };
  await new Promise((r) => setTimeout(r, 3100));
  assert.equal((await api("/api/muse/poll", {})).pending, true);
  await new Promise((r) => setTimeout(r, 3100));
  assert.deepEqual(await api("/api/muse/poll", {}), { ok: true });
  const mintCall = upstream.calls.findLast((c) => c.path === "/muse-code/key");
  assert.equal(mintCall.auth, "Bearer meta-access");

  dash = await api("/api/usage");
  assert.equal(dash.muse.connected, true);
  assert.equal(dash.muse.account, true);
  assert.equal(dash.muse.usage.plan, "Power");
  assert.deepEqual(dash.muse.usage.windows.map((w) => [w.label, w.used_percent]), [["5시간", 12.5], ["주간", 40]]);
  const stored = JSON.stringify(await store.getState(["usage:muse"]));
  for (const text of [JSON.stringify(dash), stored]) {
    for (const secret of ["SECRET-API-KEY", "private@example.com", "Private Name"]) assert.equal(text.includes(secret), false, secret);
  }

  // 쿠키 중계의 추가 토큰만 더하고, 쿠키 오류는 실패 메일을 보내지 않게 해요.
  const weekly = { windows: [{ id: "weekly", label: "주간", used_percent: 99, resets_at: 1800000000 }], plan: "Old", topup_tokens: 3000000000 };
  assert.equal((await relay({ ok: true, data: weekly })).status, 200);
  dash = await api("/api/usage");
  assert.equal(dash.muse.usage.topup_tokens, 3000000000);
  assert.equal(dash.muse.usage.windows.at(-1).used_percent, 40, "account values win");
  assert.equal((await (await relay({ ok: false, code: "auth" })).json()).repeat, true);
  dash = await api("/api/usage");
  assert.equal(dash.muse.usage.topup_tokens, undefined, "a failed cookie lookup adds nothing");
  assert.equal(dash.muse.usage.ok, true);

  const widget = await (async () => {
    await (await mf.getKVNamespace("KV")).put("widget:key", "wk");
    return (await mf.dispatchFetch("https://worker.test/api/widget?key=wk&refresh=1&force=1")).json();
  })();
  assert.equal(widget.muse.windows.at(-1).used_percent, 40);
  assert.equal(widget.muse.refreshing, false);

  // 결제수단·구독이 없다는 거절은 모양만 '원본 응답'에 남겨요. 사용량이 같이 오면 그 값을 써요.
  upstream.mint = () => Response.json({ title: "Forbidden", detail: "A payment method or subscription is required — visit https://accountscenter.meta.com/muse_code/?ep=no_payg", status: 403, user_email: "private@example.com" }, { status: 403 });
  dash = await api("/api/usage?refresh=1");
  assert.match(dash.muse.usage.error, /HTTP 403 A payment method/);
  assert.equal(dash.muse.usage.needs_reconnect, false);
  assert.equal(dash.muse.usage.raw.status, 403);
  assert.ok("detail" in dash.muse.usage.raw.body);
  assert.equal(JSON.stringify(dash).includes("private@example.com"), false);
  upstream.mint = () => Response.json(mint({ api_key: null, require_payment: true, subs_usage: { weekly: { used_percent: 55, resets_at: 1800000000 } } }), { status: 403 });
  dash = await api("/api/usage?refresh=1");
  assert.equal(dash.muse.usage.ok, true);
  assert.equal(dash.muse.usage.windows.at(-1).used_percent, 55);

  // 토큰이 거부되면(갱신용 토큰 없음) 다시 연결하라고 보여줘요.
  upstream.mint = () => Response.json({ title: "Authentication Error", detail: "Authentication Error", status: 401 }, { status: 401 });
  dash = await api("/api/usage?refresh=1");
  assert.equal(dash.muse.usage.ok, false);
  assert.equal(dash.muse.usage.needs_reconnect, true);
  assert.equal(dash.muse.usage.windows.at(-1).used_percent, 55, "keeps the last values");

  assert.deepEqual(await api("/api/muse/disconnect", {}), { ok: true });
  dash = await api("/api/usage");
  assert.equal(dash.muse.account, false);
  assert.equal(dash.muse.connected, true, "falls back to the configured cookie relay");
});

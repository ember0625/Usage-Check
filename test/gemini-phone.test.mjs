// Gemini를 아이폰 위젯(Scriptable 브라우저)에서 조회해 올리는 경로
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { usageFromPhone, windowsFromPools } from "../src/gemini.js";
import { widgetScript } from "../src/widget.js";

const usageResponse = ")]}'\n" + JSON.stringify([{ data: { viewer: { status: { rejectionReason: "NONE", email: "private@example.com" },
  if_can_see_usage_limits: { rpcs: { getUsageInfo: { pools: [
    { poolType: "GXU_FIVE_HOURLY", percentageUsed: 0.25, gxu: { windowRefreshesAt: "2026-12-18T09:55:10Z" } },
    { poolType: "GXU_WEEKLY", percentageUsed: 0, gxu: { windowRefreshesAt: "2026-12-23T02:55:10Z" } },
  ] } } } } } }]);
const signedOut = JSON.stringify([{ data: { viewer: { status: { rejectionReason: "UNAUTHENTICATED" } } },
  errors: [{ path: ["viewer", "if_can_see_usage_limits", "rpcs", "getUsageInfo"], extensions: { status: { code: 7 } } }] }]);

test("phone pools use the same window rules as the GitHub relay and drop everything else", () => {
  const pools = [{ poolType: "GXU_FIVE_HOURLY", percentageUsed: 0.25, windowRefreshesAt: "2026-12-18T09:55:10Z", email: "x" }, { poolType: "GXU_WEEKLY", percentageUsed: 0 }];
  assert.deepEqual(usageFromPhone(pools), { windows: [
    { id: "GXU_FIVE_HOURLY", label: "5시간", used_percent: 25, resets_at: Date.parse("2026-12-18T09:55:10Z") / 1000 },
    { id: "GXU_WEEKLY", label: "주간", used_percent: 0, resets_at: null },
  ] });
  assert.deepEqual(windowsFromPools([{ poolType: "GXU_WEEKLY", percentageUsed: 0.5, gxu: { windowRefreshesAt: "bad" } }]),
    [{ id: "GXU_WEEKLY", label: "주간", used_percent: 50, resets_at: null }]);
  assert.throws(() => usageFromPhone([{ poolType: "OTHER", percentageUsed: 1 }]), (e) => e.code === "no_quota");
  assert.throws(() => usageFromPhone("nope"), (e) => e.code === "schema");
  assert.throws(() => usageFromPhone(Array(21).fill({})), (e) => e.code === "schema");
});

// ---- 위젯 스크립트 (Scriptable 흉내) ----
// WebView 안의 페이지 코드는 실제로 실행해 봐요. (여러 겹 템플릿의 이스케이프 실수를 잡기 위해)
async function runWidget({ data, page = { host: "gemini.google.com", status: 200, text: usageResponse }, runsInWidget = true, login = () => {}, keychain = new Map() } = {}) {
  const posts = [], loaded = [], alerts = [];
  let presented = 0;
  class Stack {
    addStack() { return new Stack(); } addText() { return {}; } addImage() { return {}; } addSpacer() {}
    layoutVertically() {} layoutHorizontally() {} bottomAlignContent() {} centerAlignContent() {} setPadding() {}
  }
  class WebView {
    async loadURL(url) { loaded.push(url); }
    async present() { presented++; login(); }
    evaluateJavaScript(js, useCallback) {
      assert.equal(useCallback, true);
      return new Promise((resolve, reject) => {
        const context = {
          location: { hostname: page().host },
          completion: resolve,
          fetch: async (url, opts) => {
            assert.equal(new URL(url).hostname, "gemini.google.com");
            assert.equal(opts.credentials, "same-origin");
            const p = page();
            return { status: p.status, text: async () => p.text };
          },
        };
        try {
          const last = runInNewContext(js, context);
          assert.equal(last, 0, "the evaluated script must not end with a Promise");
        } catch (e) { reject(e); }
      });
    }
  }
  class Alert {
    constructor() { alerts.push(this); }
    addAction() {} addCancelAction() {}
    async presentAlert() { return 0; }
  }
  class Request {
    constructor(url) { this.url = url; }
    async loadJSON() {
      if (this.method === "POST") {
        posts.push({ url: this.url, body: JSON.parse(this.body) });
        return { ok: true, gemini: { connected: true, ok: true, source: "phone", fetched_at: 1, windows: [] } };
      }
      return structuredClone(data);
    }
  }
  const initial = page;
  page = typeof initial === "function" ? initial : () => initial;
  const context = {
    config: { runsInWidget, widgetFamily: "medium" }, args: {},
    Script: { name: () => "test", setWidget() {}, complete() {} },
    Color: class {}, Size: class {}, ListWidget: class extends Stack { presentMedium() {} },
    Point: class {}, Rect: class {}, Path: class { addRoundedRect() {} },
    DrawContext: class { addPath() {} setFillColor() {} fillPath() {} getImage() { return {}; } },
    Device: { screenSize: () => ({ width: 390, height: 844 }) },
    Data: { fromBase64String: () => ({}) }, Image: { fromData: () => ({}) },
    DateFormatter: class { string() { return ""; } }, Font: new Proxy({}, { get: () => () => ({}) }),
    SFSymbol: { named: () => ({ image: {}, applyFont() {} }) },
    Timer: { schedule() {} },
    Keychain: { contains: (k) => keychain.has(k), get: (k) => keychain.get(k), set: (k, v) => { keychain.set(k, v); } },
    WebView, Alert, Request,
  };
  await runInNewContext("(async () => {" + widgetScript("https://example.test", "wkey") + "})()", context);
  return { posts, loaded, alerts, presented };
}

const now = () => Math.floor(Date.now() / 1000);

test("widget looks up Gemini inside the page and posts only pool numbers", async () => {
  const { posts, loaded } = await runWidget({ data: { gemini: { connected: true, ok: false, source: "relay", error_at: now() } } });
  assert.deepEqual(loaded, ["https://gemini.google.com/usage"]);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].url, "https://example.test/api/widget/gemini?key=wkey");
  assert.deepEqual(posts[0].body, { ok: true, pools: [
    { poolType: "GXU_FIVE_HOURLY", percentageUsed: 0.25, windowRefreshesAt: "2026-12-18T09:55:10Z" },
    { poolType: "GXU_WEEKLY", percentageUsed: 0, windowRefreshesAt: "2026-12-23T02:55:10Z" },
  ] });
  assert.equal(JSON.stringify(posts).includes("private"), false, "no account data leaves the phone");
});

test("widget waits 15 minutes between phone lookups and skips a hidden Gemini", async () => {
  const recent = await runWidget({ data: { gemini: { connected: true, ok: true, source: "phone", fetched_at: now() - 60 } } });
  assert.equal(recent.loaded.length, 0);
  const old = await runWidget({ data: { gemini: { connected: true, ok: true, source: "phone", fetched_at: now() - 16 * 60 } } });
  assert.equal(old.loaded.length, 1);
  const hidden = await runWidget({ data: { hidden: ["gemini"], gemini: {} } });
  assert.equal(hidden.loaded.length, 0);
});

test("a failing home-screen widget retries at most every 15 minutes", async () => {
  const keychain = new Map();
  const failing = { host: "accounts.google.com", status: 200, text: "<html>" };
  const stale = { gemini: { connected: true, ok: true, source: "phone", fetched_at: now() - 3 * 3600 } };
  const first = await runWidget({ data: stale, page: failing, keychain });
  assert.equal(first.loaded.length, 1);
  const second = await runWidget({ data: stale, page: failing, keychain });
  assert.equal(second.loaded.length, 0);
  keychain.set("usage-check.gemini.widget-try", String(now() - 16 * 60));
  const later = await runWidget({ data: stale, page: failing, keychain });
  assert.equal(later.loaded.length, 1);
  assert.equal(first.posts.length + later.posts.length, 0);
  // 앱에서 실행하면 기다리지 않고 바로 조회해요.
  const app = await runWidget({ data: stale, runsInWidget: false, keychain });
  assert.equal(app.posts[0].body.ok, true);
});

test("signed out: the home-screen widget keeps the last value; the app run reports it and opens Google sign-in", async () => {
  // 홈 화면 위젯은 앱과 로그인이 따로일 수 있어서 실패를 올리지 않아요.
  const outPage = { host: "gemini.google.com", status: 200, text: signedOut };
  const widget = await runWidget({ data: { gemini: {} }, page: outPage });
  assert.equal(widget.loaded.length, 1);
  assert.equal(widget.posts.length, 0);
  assert.equal(widget.presented, 0);

  const declined = await runWidget({ data: { gemini: {} }, page: outPage, runsInWidget: false, login: () => {} });
  assert.deepEqual(declined.posts.at(-1).body, { ok: false, code: "auth" });

  let signedIn = false;
  const app = await runWidget({ data: { gemini: {} }, runsInWidget: false, login: () => { signedIn = true; },
    page: () => (signedIn ? { host: "gemini.google.com", status: 200, text: usageResponse } : { host: "accounts.google.com", status: 200, text: "<html>" }) });
  assert.equal(app.presented, 1);
  assert.equal(new URL(app.loaded[1]).hostname, "accounts.google.com");
  assert.equal(app.posts.length, 1);
  assert.equal(app.posts[0].body.ok, true);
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
  const kv = await mf.getKVNamespace("KV");
  await kv.put("session:s", "1");
  await kv.put("widget:key", "wkey");
});
after(async () => { await mf?.dispose(); });

const phone = (body, key = "wkey") => mf.dispatchFetch(`https://worker.test/api/widget/gemini?key=${key}`, { method: "POST", body: JSON.stringify(body) });
const relay = (body) => mf.dispatchFetch("https://worker.test/relay/gemini/usage", {
  method: "POST", headers: { Authorization: "Bearer test-relay" }, body: JSON.stringify(body) });
const dashboard = async () => (await mf.dispatchFetch("https://worker.test/api/usage", { headers: { Cookie: "uc_session=s" } })).json();
const widget = async () => (await mf.dispatchFetch("https://worker.test/api/widget?key=wkey")).json();

test("the Worker stores phone results, keeps the last value on errors and then ignores the GitHub cookie relay", async () => {
  // GitHub 쿠키 방식이 실패하던 상태에서 시작해요.
  await relay({ ok: false, code: "auth" });
  assert.equal((await phone({ ok: true, pools: [] }, "wrong")).status, 401);
  assert.equal((await phone({ ok: true, pools: "x" })).status, 400);
  assert.equal((await phone({ ok: false, code: "made_up" })).status, 400);

  const res = await phone({ ok: true, pools: [{ poolType: "GXU_FIVE_HOURLY", percentageUsed: 0.25, email: "private" }, { poolType: "GXU_WEEKLY", percentageUsed: 0.5 }] });
  assert.equal(res.status, 200);
  const { gemini } = await res.json();
  assert.equal(gemini.source, "phone");
  assert.deepEqual(gemini.windows.map((w) => w.used_percent), [25, 50]);

  let g = (await dashboard()).gemini;
  assert.equal(g.connected, true);
  assert.equal(g.usage.ok, true);
  assert.equal(g.usage.via, "phone");
  assert.equal(JSON.stringify(g).includes("private"), false);

  // 이제 GitHub 중계 결과는 무시하고, 실패 메일이 가지 않게 반복으로 알려요.
  assert.deepEqual(await (await relay({ ok: false, code: "auth" })).json(), { ok: true, repeat: true, ignored: true });
  g = (await dashboard()).gemini;
  assert.equal(g.usage.ok, true, "a GitHub failure does not overwrite the phone result");

  await phone({ ok: false, code: "auth" });
  g = (await dashboard()).gemini;
  assert.equal(g.usage.ok, false);
  assert.equal(g.usage.needs_reconnect, true);
  assert.match(g.usage.error, /Scriptable/);
  assert.deepEqual(g.usage.windows.map((w) => w.used_percent), [25, 50], "the last good numbers stay");

  // 한도 값이 없는 풀은 오류(no_quota)로 저장해요.
  await phone({ ok: true, pools: [{ poolType: "OTHER", percentageUsed: 1 }] });
  assert.equal((await dashboard()).gemini.usage.ok, false);

  const w = await widget();
  assert.equal(w.gemini.source, "phone");
  assert.equal(w.gemini.refreshing, undefined, "the widget does not wait for GitHub for Gemini");
  assert.equal((await store.getState(["usage:muse"]))["usage:muse"], null, "other services are untouched");
});

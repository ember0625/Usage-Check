import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { SERVICES, SERVICE_IDS, TOKEN_SERVICES, RELAY_SERVICES, SECRET_SERVICES, idsWithLogin } from "../src/services.js";
import { BRAND_LOGOS } from "../src/brand-logos.js";
import { renderPage } from "../src/page.js";
import { widgetScript } from "../src/widget.js";

// 서비스 목록(services.js)이 서버·저장소·대시보드·위젯에 빠짐없이 연결됐는지 확인해요.
// 서비스를 새로 붙이고 어딘가를 빠뜨리면 여기서 실패해요.
let mf, kv, store;
before(async () => {
  const built = await build({ entryPoints: ["src/index.js"], bundle: true, write: false, format: "esm", external: ["cloudflare:workers"] });
  mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "usage-check",
    modules: true, script: built.outputFiles[0].text, compatibilityDate: "2026-09-01",
    kvNamespaces: ["KV"], durableObjects: { TOKENS: { className: "TokenStore", useSQLite: true } },
    bindings: { DASHBOARD_PASSWORD: "pw" },
    outboundService: async () => new Response(null, { status: 404 }),
  }] }));
  kv = await mf.getKVNamespace("KV");
  const ns = await mf.getDurableObjectNamespace("TOKENS");
  store = ns.get(ns.idFromName("main"));
  await kv.put("session:s", "1");
  await kv.put("widget:key", "wkey");
});
after(async () => { await mf?.dispose(); });
const authed = { Cookie: "uc_session=s" };

test("every service has a unique id, a title, a color and an embedded logo", () => {
  assert.equal(new Set(SERVICE_IDS).size, SERVICE_IDS.length);
  for (const s of SERVICES) {
    assert.ok(s.title && /^#[0-9A-F]{6}$/i.test(s.color), s.id);
    assert.ok(BRAND_LOGOS[s.id]?.startsWith("data:image/png;base64,"), s.id + " logo");
    assert.ok(["paste", "device", "secret"].includes(s.login), s.id + " login");
  }
  assert.deepEqual(TOKEN_SERVICES, SERVICE_IDS.filter((id) => id !== "gemini" && id !== "muse"));
  assert.deepEqual(idsWithLogin("paste"), ["claude", "antigravity"]);
  assert.deepEqual(RELAY_SERVICES, ["codex", "gemini", "muse"]);
  assert.deepEqual(SECRET_SERVICES, ["gemini", "muse"]);
});

test("the Worker and the token store know every service", async () => {
  const overview = await store.overview([]);
  assert.deepEqual(Object.keys(overview.connected), TOKEN_SERVICES, "connected state for every token service");
  for (const id of TOKEN_SERVICES) {
    const res = await mf.dispatchFetch(`https://worker.test/api/${id}/disconnect`, { method: "POST", headers: { ...authed, "Content-Type": "application/json" }, body: "{}" });
    assert.equal(res.status, 200, id + " has login routes");
  }
  const dash = await (await mf.dispatchFetch("https://worker.test/api/usage", { headers: authed })).json();
  const widget = await (await mf.dispatchFetch("https://worker.test/api/widget?key=wkey")).json();
  for (const id of SERVICE_IDS) {
    assert.ok(id in dash, id + " in /api/usage");
    assert.ok(id in widget, id + " in /api/widget");
  }
  for (const id of RELAY_SERVICES) assert.ok("refreshing" in widget[id], id + " reports relay progress");
  for (const id of idsWithLogin("paste")) {
    const go = await mf.dispatchFetch(`https://worker.test/${id}/login`, { headers: authed, redirect: "manual" });
    assert.notEqual(go.status, 404, id + " login page route");
  }
});

test("the dashboard subtitle lists every service", () => {
  const html = renderPage({ authed: true });
  assert.ok(html.includes(SERVICES.map((s) => s.title).join("·")));
});

test("the widget's refresh screen lists every shown service in the saved order", async () => {
  const rows = [];
  const cell = () => ({});
  class UITableRow { addText(title, subtitle) { rows.push(title); return cell(); } }
  class UITable { removeAllRows() { rows.length = 0; } addRow() {} reload() {} present() { return Promise.resolve(); } }
  const p = { connected: true, ok: true, fetched_at: 1, windows: [{ label: "주간", used_percent: 5, resets_at: null }] };
  const data = { claude: p, codex: p, gemini: p, grok: p, antigravity: p, order: ["antigravity", "grok", "claude", "codex", "gemini"], hidden: ["codex"] };
  const context = {
    config: { runsInWidget: false }, args: { queryParameters: { refresh: "1" }, widgetParameter: "" },
    Script: { name: () => "t", setWidget() {}, complete() {} },
    Color: Object.assign(class { constructor(v) { this.value = v; } }, { gray: () => ({}) }),
    Size: class {}, Point: class {}, Rect: class {}, Path: class {}, DrawContext: class {}, ListWidget: class {},
    Device: { screenSize: () => ({ width: 390, height: 844 }) },
    Data: { fromBase64String: () => ({}) }, Image: { fromData: () => ({}) },
    DateFormatter: class { string() { return "12:00:00"; } }, Font: new Proxy({}, { get: () => () => ({}) }),
    SFSymbol: { named: () => ({ image: {}, applyFont() {} }) }, UITable, UITableRow,
    Timer: { schedule: (_ms, _rep, fn) => fn() },
    Request: class { async loadJSON() { return data; } },
  };
  await runInNewContext("(async () => {" + widgetScript("https://x.test", "k") + "})()", context);
  const names = rows.map((r) => String(r).split("  ")[0]).filter((t) => SERVICES.some((s) => s.title === t));
  assert.deepEqual(names, ["Antigravity", "Grok", "Claude", "Gemini", "Muse"], "Antigravity is included, Codex is hidden, order is kept, an unsaved new service comes last");
});

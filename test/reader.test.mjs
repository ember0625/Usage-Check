import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

// 같은 계정의 다른 Worker가 service binding으로 사용량을 읽는 통로 (UsageReader)
let mf, store, slow = false;
const calls = [];
before(async () => {
  const built = await build({ entryPoints: ["src/index.js"], bundle: true, write: false, format: "esm", external: ["cloudflare:workers"] });
  mf = new Miniflare(convertV4MiniflareOptions({ workers: [
    { name: "caller", modules: true, compatibilityDate: "2025-03-10",
      script: `export default { async fetch(request, env) { return Response.json(await env.USAGE.read({ refresh: new URL(request.url).searchParams.has("refresh") })); } }`,
      serviceBindings: { USAGE: { name: "usage-check", entrypoint: "UsageReader" } } },
    { name: "usage-check", modules: true, script: built.outputFiles[0].text, compatibilityDate: "2026-09-01",
      kvNamespaces: ["KV"], durableObjects: { TOKENS: { className: "TokenStore", useSQLite: true } },
      bindings: { DASHBOARD_PASSWORD: "pw" },
      outboundService: async (req) => {
        calls.push(new URL(req.url).hostname);
        if (slow) await new Promise((r) => setTimeout(r, 10000));
        return Response.json({ five_hour: { utilization: 10, resets_at: "2030-01-01T00:00:00Z" }, seven_day: { utilization: 40, resets_at: null } });
      } },
  ] }));
  const ns = await mf.getDurableObjectNamespace("TOKENS", "usage-check");
  store = ns.get(ns.idFromName("main"));
  await store.write("claude", { access_token: "secret-token", refresh_token: "secret-refresh", expires_at: Math.floor(Date.now() / 1000) + 7200 });
});
after(async () => { await mf?.dispose(); });
const read = async (suffix = "") => (await mf.dispatchFetch("https://caller.test/" + suffix)).json();

test("reads the stored usage with no key and with no request to a provider", async () => {
  const out = await read();
  assert.equal(calls.length, 0);
  assert.deepEqual(out.services.map((s) => s.id), ["claude", "codex", "gemini", "grok", "antigravity", "muse"]);
  assert.equal(out.services[0].connected, true);
  assert.equal(out.services[0].weekly, null);
});

test("refresh fetches old values, and no token leaves the Worker", async () => {
  const out = await read("?refresh");
  assert.equal(calls.filter((h) => h.endsWith("anthropic.com")).length, 1);
  const claude = out.services[0];
  assert.deepEqual(claude.five_hour, { used_percent: 10, resets_at: 1893456000 });
  assert.equal(claude.weekly.used_percent, 40);
  assert.ok(!JSON.stringify(out).includes("secret-"));
  await read("?refresh");
  assert.equal(calls.filter((h) => h.endsWith("anthropic.com")).length, 1, "a fresh value is not fetched again");
});

test("order, hidden services and the Antigravity group follow the dashboard", async () => {
  const now = Math.floor(Date.now() / 1000);
  const w = (label, used_percent) => ({ label, used_percent, resets_at: now + 100 });
  await store.write("antigravity", { access_token: "a", refresh_token: "r", expires_at: now + 7200 });
  await store.setState("usage:antigravity", { ok: true, fetched_at: now, windows: [w("Gemini 5시간", 5), w("Claude·GPT 5시간", 90), w("Gemini 주간", 30), w("Claude·GPT 주간", 80)] });
  await store.setState("settings:hidden", ["codex", "gemini", "muse"]);
  await store.setState("settings:order", ["antigravity", "claude"]);
  const out = await read();
  assert.deepEqual(out.services.map((s) => s.id), ["antigravity", "claude", "grok"]);
  assert.equal(out.services[0].five_hour.used_percent, 5);
  assert.equal(out.services[0].weekly.used_percent, 30);
  assert.equal(out.services[2].weekly_only, true);
});

test("a slow provider gives the last stored value within the wait", async () => {
  slow = true;
  const { "usage:claude": claude } = await store.getState(["usage:claude"]);
  await store.setState("usage:claude", { ...claude, fetched_at: claude.fetched_at - 3600 });
  const start = Date.now();
  const out = await read("?refresh");
  const took = Date.now() - start;
  assert.ok(took > 7000 && took < 9800, "waits for the provider, but not until it answers");
  assert.equal(out.services.find((s) => s.id === "claude").weekly.used_percent, 40);
});

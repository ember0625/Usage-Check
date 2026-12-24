import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { renderPage } from "../src/page.js";

test("late relay results clear the timeout for each provider when its result arrives", async () => {
  const page = renderPage({ authed: true });
  const script = page.match(/<script>([\s\S]*?)<\/script>/)[1];
  const start = 1700000000;
  let now = start;
  const provider = () => ({
    connected: true,
    dispatch: { started: true, at: start },
    usage: { ok: true, fetched_at: start - 60 },
  });
  const data = { codex: provider(), muse: provider() };
  const app = runInNewContext(
    script.slice(0, script.lastIndexOf('$("#refresh").addEventListener')) +
      "\nrender = () => {}; ({ load, relayWait })",
    {
      Date: { now: () => now * 1000 },
      fetch: async () => ({ ok: true, json: async () => data }),
      setTimeout() {}, clearTimeout() {},
    },
  );

  await app.load(false);
  delete data.codex.dispatch;
  delete data.muse.dispatch;
  now += 151;
  await app.load(false);
  assert.match(app.relayWait.codex.error, /아직 도착하지/);
  assert.match(app.relayWait.muse.error, /아직 도착하지/);

  data.codex.usage.fetched_at = now;
  await app.load(false);
  assert.equal(app.relayWait.codex, undefined);
  assert.match(app.relayWait.muse.error, /아직 도착하지/);

  data.muse.usage = { ok: false, fetched_at: start - 60, error_at: now };
  await app.load(false);
  assert.equal(app.relayWait.muse, undefined);
});

// 대시보드 스크립트를 화면 없이 실행해요. respond(path, opts)가 서버 응답(또는 Promise)을 돌려줘요.
function dashboard(respond, exports) {
  const script = renderPage({ authed: true }).match(/<script>([\s\S]*?)<\/script>/)[1];
  return runInNewContext(
    script.slice(0, script.lastIndexOf('$("#refresh").addEventListener')) + `\nrender = () => {}; renderRefresh = () => {}; (${exports})`,
    { fetch: async (path, opts) => ({ ok: true, json: async () => respond(path, opts) }), setTimeout() {}, clearTimeout() {}, sessionStorage: { getItem: () => null } },
  );
}

test("a refresh tapped while another load is running is done afterwards, not ignored", async () => {
  const paths = [];
  let release;
  const app = dashboard((path) => {
    paths.push(path);
    return paths.length === 1 ? new Promise((r) => (release = () => r({ now: 1 }))) : { now: 2 };
  }, "{ load, ui }");
  const first = app.load(false);
  await new Promise((r) => setImmediate(r));
  app.load(true);
  assert.equal(app.ui.refreshing, true, "the button shows it is working right away");
  app.load(false);
  release();
  await first;
  assert.deepEqual(paths, ["/api/usage", "/api/usage?refresh=1"]);
  assert.equal(app.ui.refreshing, false);
});

test("a failed background load keeps the numbers already shown", async () => {
  const offline = dashboard(() => ({ now: 1, marker: "kept" }), "{ load, ui, get state() { return state; }, offline() { fetch = async () => { throw new TypeError('Load failed'); }; }, online(f) { fetch = f; } }");
  await offline.load(false);
  offline.offline();
  await offline.load(false);
  assert.equal(offline.state.marker, "kept");
  assert.match(offline.ui.loadError, /불러오지 못했어요 \(Load failed\)/);
  offline.online(async () => ({ ok: true, json: async () => ({ now: 2 }) }));
  await offline.load(false);
  assert.equal(offline.ui.loadError, "");
});

test("tapping the order arrows quickly saves in order and never jumps back", async () => {
  const sent = [], release = [];
  const app = dashboard((path, opts) => {
    if (path !== "/api/settings") return { now: 1, order: ["claude", "codex", "gemini", "grok", "antigravity", "muse"] };
    const body = JSON.parse(opts.body);
    sent.push(body.order);
    return new Promise((r) => release.push(() => r(body)));
  }, "{ load, moveService, get order() { return [...state.order]; } }");
  const tick = () => new Promise((r) => setImmediate(r));
  await app.load(false);
  const one = app.moveService("muse", -1), two = app.moveService("muse", -1);
  await tick();
  assert.equal(sent.length, 1, "the second save waits for the first");
  release[0]();
  await one; await tick();
  assert.equal(app.order.indexOf("muse"), 3, "the first answer does not undo the second tap");
  const three = app.moveService("muse", -1);
  release[1](); await two; await tick();
  release[2](); await three;
  assert.deepEqual(sent.map((o) => o.indexOf("muse")), [4, 3, 2]);
  assert.equal(app.order.indexOf("muse"), 2);
});

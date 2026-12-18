import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../mobile/Gemini-WebView-Check.js", import.meta.url), "utf8");
const usage = JSON.stringify([{ data: { viewer: { if_can_see_usage_limits: { rpcs: { getUsageInfo: { pools: [{ poolType: "GXU_WEEKLY", percentageUsed: 0.24 }] } } } } } }]);

async function simulate({ loggedIn = false, loginWorks = true, choice = 0 } = {}) {
  const alerts = [], loaded = [];
  let presented = 0;
  let session = loggedIn;
  class Alert {
    constructor() { alerts.push(this); }
    addAction() {}
    async presentAlert() { return choice; }
  }
  class WebView {
    async loadURL(url) { loaded.push(url); }
    async present() { presented++; if (loginWorks) session = true; }
    async evaluateJavaScript(js, useCallback) {
      assert.equal(useCallback, true);
      assert.ok(js.includes("credentials: \"same-origin\""));
      // WKWebView는 마지막 식의 값이 Promise면 "지원되지 않는 유형" 오류를 내요.
      assert.match(js.trim(), /\n\s*0;$/);
      return JSON.stringify(session ? { host: "gemini.google.com", status: 200, text: usage } : { host: "accounts.google.com", status: 200, text: "<html>" });
    }
  }
  // URL·fetch·FileManager·Keychain 전역 없이 실행돼야 해요.
  await runInNewContext("(async () => {" + source + "})()", { Alert, WebView, Script: { complete() {} } });
  return { alerts, loaded, presented };
}

test("already signed in: queries inside the Gemini page without asking to log in", async () => {
  const { alerts, presented, loaded } = await simulate({ loggedIn: true });
  assert.equal(presented, 0);
  assert.deepEqual(loaded, ["https://gemini.google.com/usage"]);
  assert.equal(alerts.at(-1).title, "Scriptable 조회 성공");
  assert.ok(alerts.at(-1).message.includes("24%"));
});

test("signed out: opens Google sign-in, then queries again", async () => {
  const { alerts, presented, loaded } = await simulate();
  assert.equal(presented, 1);
  assert.equal(new URL(loaded[1]).hostname, "accounts.google.com");
  assert.equal(alerts[0].title, "Google 로그인 필요");
  assert.equal(alerts.at(-1).title, "Scriptable 조회 성공");
});

test("sign-in that does not stick reports a plain reason; cancel stops", async () => {
  const failed = await simulate({ loginWorks: false });
  assert.equal(failed.alerts.at(-1).title, "조회 실패");
  assert.match(failed.alerts.at(-1).message, /로그인 화면/);
  const cancelled = await simulate({ choice: 1 });
  assert.equal(cancelled.presented, 0);
  assert.equal(cancelled.alerts.length, 1);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { normalize, validateUsage, usageUrl } from "../src/gemini.js";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchUsage, fetchUsageWithRetry, runRelay, rotateCookie, sealCookie, openCookie, withCookie, cookieValue, reportFailure } from "../scripts/gemini-relay.mjs";

const sample = (pools) => ")]}'\n" + JSON.stringify([{ data: { viewer: { rpcs: { getUsageInfo: { pools } } } }, errors: [{ message: "unrelated private data" }] }]);
const fixture = sample([
  { poolType: "GXU_FIVE_HOURLY", percentageUsed: 0.24, gxu: { windowRefreshesAt: "2026-11-14T12:00:00Z" } },
  { poolType: "GXU_WEEKLY", percentageUsed: 0, gxu: { windowRefreshesAt: "invalid" } },
]);
const isCode = (code) => (e) => e.code === code;

test("preflight uses only Google, accepts exported JSON and needs no Worker configuration", async () => {
  const urls = [], logs = [];
  const code = await runRelay({ GEMINI_CHECK_ONLY: "true", GEMINI_COOKIE: JSON.stringify([{ name: "SID", value: "private-cookie", domain: ".google.com", path: "/" }]) }, {
    fetchImpl: async (url, opts) => {
      urls.push(url);
      assert.equal(new URL(url).hostname, "gemini.google.com");
      assert.equal(opts.headers.Cookie, "SID=private-cookie");
      return new Response(fixture);
    }, log: (m) => logs.push(m), error: (m) => logs.push(m),
  });
  assert.equal(code, 0);
  assert.equal(urls.length, 1);
  assert.ok(logs.includes("5시간: 24% 사용"));
  assert.ok(logs.includes("주간: 0% 사용"));
  assert.equal(logs.join().includes("private"), false);
});

test("preflight failures never send to Worker or expose raw errors", async () => {
  for (const cookie of ["", "invalid-private", "SID=private-cookie"]) {
    const logs = [], urls = [];
    const code = await runRelay({ GEMINI_CHECK_ONLY: "true", GEMINI_COOKIE: cookie, WORKER_URL: "https://worker.example", RELAY_SECRET: "private-relay" }, {
      fetchImpl: async (url) => { urls.push(url); throw Error("private-response"); },
      log: (m) => logs.push(m), error: (m) => logs.push(m),
    });
    assert.equal(code, 1);
    assert.equal(urls.length, cookie === "SID=private-cookie" ? 2 : 0);
    assert.ok(urls.every((url) => new URL(url).hostname === "gemini.google.com"));
    assert.equal(logs.join().includes("private"), false);
  }
});

test("maps fractions to percentages, preserves zero and rejects private fields", () => {
  const usage = normalize(fixture);
  assert.deepEqual(usage.windows.map((w) => w.used_percent), [24, 0]);
  assert.equal(usage.windows[0].resets_at, Date.parse("2026-11-14T12:00:00Z") / 1000);
  assert.equal(usage.windows[1].resets_at, null);
  assert.equal(JSON.stringify(usage).includes("private"), false);
  assert.equal(new URL(usageUrl()).hostname, "gemini.google.com");
});

test("unknown/missing pools stay absent; no quota and invalid JSON fail explicitly", () => {
  assert.throws(() => normalize(sample([{ poolType: "GXU_FIVE_HOURLY", percentageUsed: null }])), isCode("no_quota"));
  assert.throws(() => normalize("[]"), isCode("schema"));
  assert.throws(() => normalize("not-json"), isCode("schema"));
  assert.throws(() => normalize('[{"data":{"viewer":null}}]'), isCode("auth"));
  const one = normalize(sample([{ poolType: "GXU_WEEKLY", percentageUsed: 0.5 }]));
  assert.equal(one.windows.length, 1);
  assert.equal(one.windows[0].used_percent, 50);
});

test("Worker payload validation drops unknown fields and rejects duplicates and invalid numbers", () => {
  const usage = normalize(fixture);
  usage.cookie = "private";
  usage.windows[0].label = "untrusted";
  usage.windows[0].raw = "private";
  assert.equal(JSON.stringify(validateUsage(usage)).includes("private"), false);
  assert.equal(validateUsage(usage).windows[0].label, "5시간");
  assert.throws(() => validateUsage({ windows: [usage.windows[0], usage.windows[0]] }));
  for (const value of [null, -1, 101, NaN, Infinity, "24"]) {
    assert.throws(() => validateUsage({ windows: [{ ...usage.windows[0], used_percent: value }] }));
  }
});

test("Google request scopes credentials and never follows redirects", async () => {
  let count = 0;
  const usage = await fetchUsage("SID=fake-cookie", { fetchImpl: async (url, opts) => {
    count++;
    assert.equal(new URL(url).hostname, "gemini.google.com");
    assert.equal(opts.headers.Cookie, "SID=fake-cookie");
    assert.equal(opts.redirect, "manual");
    return new Response(fixture);
  } });
  assert.equal(count, 1);
  assert.equal(usage.windows[0].used_percent, 24);
});

test("authentication, throttling, availability and query drift remain distinct", async () => {
  for (const [status, code] of [[302, "auth"], [401, "auth"], [403, "auth"], [429, "rate_limit"], [503, "unavailable"], [400, "schema"]]) {
    await assert.rejects(fetchUsage("SID=fake", { fetchImpl: async () => new Response("private-response", { status }) }), isCode(code));
  }
  await assert.rejects(fetchUsage("SID=fake", { fetchImpl: async () => new Response("<html>login</html>") }), isCode("auth"));
  await assert.rejects(fetchUsage("SID=fake\nother=value"), isCode("cookie_format"));
});

test("relay sends only normalized data; logs and Worker payload contain no cookies or raw response", async () => {
  const sent = [], logs = [];
  const code = await runRelay({ GEMINI_COOKIE: "SID=private-cookie", RELAY_SECRET: "relay", WORKER_URL: "https://worker.example", GITHUB_REPOSITORY: "owner/repo" }, {
    fetchImpl: async (url, opts) => {
      if (new URL(url).hostname === "gemini.google.com") return new Response(fixture);
      sent.push(JSON.parse(opts.body));
      assert.equal(opts.headers.Cookie, undefined);
      assert.equal(opts.redirect, "manual");
      return new Response('{"ok":true}');
    }, log: (m) => logs.push(m), error: (m) => logs.push(m),
  });
  assert.equal(code, 0);
  assert.equal(sent[0].ok, true);
  assert.equal(JSON.stringify({ sent, logs }).includes("private"), false);
});

test("missing cookie reports unconfigured without calling Google", async () => {
  const urls = [];
  const code = await runRelay({ RELAY_SECRET: "relay", WORKER_URL: "https://worker.example" }, {
    fetchImpl: async (url, opts) => { urls.push(url); assert.deepEqual(JSON.parse(opts.body), { ok: false, code: "not_configured" }); return new Response("{}"); }, log: () => {},
  });
  assert.equal(code, 0);
  assert.deepEqual(urls, ["https://worker.example/relay/gemini/usage"]);
});

test("Google network errors are reported as safe codes, including unexpected private messages", async () => {
  let reported;
  const logs = [];
  const code = await runRelay({ GEMINI_COOKIE: "SID=private", RELAY_SECRET: "relay", WORKER_URL: "https://worker.example" }, {
    fetchImpl: async (url, opts) => {
      if (new URL(url).hostname === "gemini.google.com") throw Error("private exception");
      reported = JSON.parse(opts.body); return new Response("{}");
    }, log: (m) => logs.push(m), error: (m) => logs.push(m),
  });
  assert.equal(code, 1);
  assert.deepEqual(reported, { ok: false, code: "unavailable" });
  assert.equal(logs.join().includes("private"), false);
});


test("temporary malformed response recovers with one bounded retry and safe logs", async () => {
  let calls = 0;
  const logs = [], waits = [];
  const data = await fetchUsageWithRetry("SID=private", {
    fetchImpl: async () => new Response(++calls === 1 ? "private malformed response" : fixture),
    sleep: async (ms) => waits.push(ms), log: (s) => logs.push(s),
  });
  assert.equal(calls, 2);
  assert.deepEqual(waits, [3000]);
  assert.equal(data.windows[0].used_percent, 24);
  assert.equal(logs.join().includes("private"), false);
});

test("persistent failures stop at two attempts; auth (handled by cookie refresh) and rate limits are not retried by waiting", async () => {
  for (const [status, code, attempts] of [[200, "schema", 2], [503, "unavailable", 2], [403, "auth", 1], [302, "auth", 1], [429, "rate_limit", 1]]) {
    let calls = 0;
    await assert.rejects(fetchUsageWithRetry("SID=private", {
      fetchImpl: async () => { calls++; return new Response("invalid", { status }); },
      sleep: async () => {}, log: () => {},
    }), isCode(code));
    assert.equal(calls, attempts);
  }
});

// ---- 로그인 쿠키 갱신 ----
const SECRET = "__Secure-1PSID=private-psid; __Secure-1PSIDTS=private-old-ts; __Secure-3PSIDTS=private-old-ts3; SID=private-sid";
const rotated = (ts = "private-new-ts") => new Response("", { status: 200, headers: [["Set-Cookie", `__Secure-1PSIDTS=${ts}; Domain=.google.com; Path=/; Secure; HttpOnly`], ["Set-Cookie", "__Secure-3PSIDTS=private-new-ts3; Path=/"]] });
const tempCache = () => join(mkdtempSync(join(tmpdir(), "gemini-cache-")), "cookie.json");

// 실제 Google을 흉내 내요: 쿠키의 1PSIDTS가 valid 목록에 있을 때만 사용량을 주고, 아니면 401.
function fakeGoogle({ valid = new Set(), rotateTo = "private-new-ts", rotateStatus = 200, worker = '{"ok":true}' } = {}) {
  const calls = { usage: [], rotate: [], worker: [] };
  const fetchImpl = async (url, opts) => {
    const host = new URL(url).hostname;
    if (host === "gemini.google.com") {
      const ts = cookieValue(opts.headers.Cookie, "__Secure-1PSIDTS");
      calls.usage.push(ts);
      return valid.has(ts) ? new Response(fixture) : new Response("", { status: 401 });
    }
    if (host === "accounts.google.com") {
      calls.rotate.push(opts.headers.Cookie);
      if (rotateStatus !== 200) return new Response("", { status: rotateStatus });
      valid.add(rotateTo);
      return rotated(rotateTo);
    }
    calls.worker.push(JSON.parse(opts.body));
    return new Response(worker);
  };
  return { fetchImpl, calls, valid };
}

test("cookie helpers replace one cookie and keep the rest", () => {
  assert.equal(withCookie("a=1; __Secure-1PSIDTS=old; b=2", "__Secure-1PSIDTS", "new"), "a=1; __Secure-1PSIDTS=new; b=2");
  assert.equal(withCookie("a=1", "x", "y"), "a=1; x=y");
  assert.equal(cookieValue("a=1; b=2=3", "b"), "2=3");
  assert.equal(cookieValue("a=1", "b"), null);
});

test("rotation sends only the two session cookies to Google accounts and masks the new values", async () => {
  const masked = [];
  const { fetchImpl, calls } = fakeGoogle();
  const next = await rotateCookie(SECRET, { fetchImpl, mask: (v) => masked.push(v) });
  assert.equal(calls.rotate[0], "__Secure-1PSID=private-psid; __Secure-1PSIDTS=private-old-ts");
  assert.equal(cookieValue(next, "__Secure-1PSIDTS"), "private-new-ts");
  assert.equal(cookieValue(next, "__Secure-3PSIDTS"), "private-new-ts3");
  assert.equal(cookieValue(next, "SID"), "private-sid");
  assert.deepEqual(masked, ["private-new-ts", "private-new-ts3"]);
  await assert.rejects(rotateCookie("SID=x", { fetchImpl }), (e) => e.code === "auth" && e.reason === "rotate_no_psid");
  await assert.rejects(rotateCookie(SECRET, { fetchImpl: fakeGoogle({ rotateStatus: 401 }).fetchImpl }), (e) => e.code === "auth" && e.reason === "rotate_401");
  await assert.rejects(rotateCookie(SECRET, { fetchImpl: async () => new Response("") }), (e) => e.reason === "rotate_no_cookie");
});

test("cache is encrypted with a key from the secret; another secret cannot open it", () => {
  const box = sealCookie(SECRET, "__Secure-1PSID=private-psid; __Secure-1PSIDTS=private-new-ts", 100);
  assert.equal(JSON.stringify(box).includes("private"), false);
  assert.deepEqual(openCookie(SECRET, box), { header: "__Secure-1PSID=private-psid; __Secure-1PSIDTS=private-new-ts", at: 100 });
  assert.equal(openCookie(SECRET + "x", box), null);
  assert.equal(openCookie(SECRET, { ...box, ct: Buffer.from("tampered").toString("base64") }), null);
  assert.equal(openCookie(SECRET, null), null);
});

test("expired session cookie: refresh, report usage, and save the refreshed cookie for the next run", async () => {
  const cacheFile = tempCache();
  const logs = [];
  const google = fakeGoogle();
  const code = await runRelay({ GEMINI_COOKIE: SECRET, RELAY_SECRET: "relay", WORKER_URL: "https://worker.example" },
    { fetchImpl: google.fetchImpl, log: (m) => logs.push(m), error: (m) => logs.push(m), cacheFile, now: 1000 });
  assert.equal(code, 0);
  assert.deepEqual(google.calls.usage, ["private-old-ts", "private-new-ts"]);
  assert.equal(google.calls.worker[0].ok, true);
  assert.equal(openCookie(SECRET, JSON.parse(readFileSync(cacheFile, "utf8"))).header.includes("__Secure-1PSIDTS=private-new-ts"), true);
  assert.equal(JSON.stringify({ logs, worker: google.calls.worker }).includes("private"), false);
  assert.match(logs.join("\n"), /원인: http_401/);

  // 다음 실행: 캐시의 갱신된 쿠키를 바로 써요. (Secret 쿠키는 여전히 만료 상태)
  const next = fakeGoogle({ valid: new Set(["private-new-ts"]) });
  assert.equal(await runRelay({ GEMINI_COOKIE: SECRET, RELAY_SECRET: "relay", WORKER_URL: "https://worker.example" },
    { fetchImpl: next.fetchImpl, log: () => {}, error: () => {}, cacheFile, now: 1000 + 1800 }), 0);
  assert.deepEqual(next.calls.usage, ["private-new-ts"]);
  assert.equal(next.calls.rotate.length, 0);

  // 2시간이 지나면 거부되기 전에 미리 갱신해요.
  const later = fakeGoogle({ valid: new Set(["private-new-ts"]), rotateTo: "private-newer-ts" });
  assert.equal(await runRelay({ GEMINI_COOKIE: SECRET, RELAY_SECRET: "relay", WORKER_URL: "https://worker.example" },
    { fetchImpl: later.fetchImpl, log: () => {}, error: () => {}, cacheFile, now: 1000 + 7 * 3600 }), 0);
  assert.equal(later.calls.rotate.length, 1);
  assert.equal(openCookie(SECRET, JSON.parse(readFileSync(cacheFile, "utf8"))).header.includes("private-newer-ts"), true);
});

test("a signed-out answer (HTTP 200, permission denied) does not trigger cookie refresh", async () => {
  const denied = JSON.stringify([{ data: { viewer: { if_can_see_usage_limits: { rpcs: { getUsageInfo: null } } } }, errors: [{ path: ["viewer", "if_can_see_usage_limits", "rpcs", "getUsageInfo"], extensions: { status: { code: 7 } } }] }]);
  let rotations = 0;
  const logs = [];
  await assert.rejects(runRelay({ GEMINI_CHECK_ONLY: "true", GEMINI_COOKIE: SECRET }, {
    fetchImpl: async (url) => (new URL(url).hostname === "accounts.google.com" ? (rotations++, rotated()) : new Response(denied)),
    log: (m) => logs.push(m), error: (m) => logs.push(m), cacheFile: tempCache(),
  }).then((code) => { if (code !== 1) throw new Error("expected failure"); throw Object.assign(new Error("failed as expected"), { code: "ok" }); }), (e) => e.code === "ok");
  assert.equal(rotations, 0);
  assert.match(logs.join("\n"), /원인: graphql/);
});

test("a stale cache falls back to the secret cookie; a newly registered secret ignores the old cache", async () => {
  const cacheFile = tempCache();
  const google = fakeGoogle({ valid: new Set(["private-old-ts"]) });
  // 캐시는 다른(예전) Secret으로 암호화돼 있어 풀 수 없어요.
  const { writeFileSync } = await import("node:fs");
  writeFileSync(cacheFile, JSON.stringify(sealCookie("old secret", "__Secure-1PSID=x; __Secure-1PSIDTS=private-cached", 0)));
  assert.equal(await runRelay({ GEMINI_COOKIE: SECRET, RELAY_SECRET: "relay", WORKER_URL: "https://worker.example" },
    { fetchImpl: google.fetchImpl, log: () => {}, error: () => {}, cacheFile, now: 50 }), 0);
  assert.equal(google.calls.usage[0], "private-old-ts");
});

test("a truly signed-out cookie still fails once; repeats of the same error end the run without a failure", async () => {
  const cacheFile = tempCache();
  const logs = [];
  const google = fakeGoogle({ rotateStatus: 401 });
  const code = await runRelay({ GEMINI_COOKIE: SECRET, RELAY_SECRET: "relay", WORKER_URL: "https://worker.example" },
    { fetchImpl: google.fetchImpl, log: (m) => logs.push(m), error: (m) => logs.push(m), cacheFile });
  assert.equal(code, 1);
  assert.deepEqual(google.calls.worker, [{ ok: false, code: "auth" }]);
  assert.equal(existsSync(cacheFile), false);
  assert.match(logs.join("\n"), /rotate_401/);
  assert.equal(logs.join().includes("private"), false);

  const again = fakeGoogle({ rotateStatus: 401, worker: '{"ok":true,"repeat":true}' });
  const quiet = [];
  assert.equal(await runRelay({ GEMINI_COOKIE: SECRET, RELAY_SECRET: "relay", WORKER_URL: "https://worker.example" },
    { fetchImpl: again.fetchImpl, log: (m) => quiet.push(m), error: (m) => quiet.push(m), cacheFile }), 0);
  assert.match(quiet.at(-1), /^::warning::/);
  assert.equal(reportFailure("x", {}, { log: () => {}, error: () => {} }), 1);
});

test("2026-12 query shape: usage info nested under if_can_see_usage_limits, split into streamed chunks", () => {
  const pools = [
    { poolType: "GXU_FIVE_HOURLY", percentageUsed: 0.25, gxu: { windowRefreshesAt: "2026-12-08T12:00:00Z" } },
    { poolType: "GXU_WEEKLY", percentageUsed: 0.5 },
  ];
  const text = ")]}'\n" + JSON.stringify([
    { data: { viewer: { if_can_see_usage_limits: { rpcs: { getUsageInfo: { pools } }, if_extra_usage_enabled: { rpcs: { getUsageInfo: { pools: [{ poolType: "GXU_FIVE_HOURLY" }] } } } } } }, path: [] },
    { data: { __typename: "X", getG1Interventions: { private: "x" } }, path: ["viewer", "if_can_see_g1_interventions"] },
  ]);
  const usage = normalize(text);
  assert.deepEqual(usage.windows.map((w) => [w.id, w.used_percent]), [["GXU_FIVE_HOURLY", 25], ["GXU_WEEKLY", 50]]);
  assert.equal(JSON.stringify(usage).includes("private"), false);
  const url = new URL(usageUrl());
  assert.equal(url.searchParams.get("query_signature"), "2/5lDNmBrHIZkSoin7wYb4bP/STTnKMgWgTsrorauoKeg=");
  assert.equal(JSON.parse(url.searchParams.get("variables")).includeUsageLimits, true);
});

test("2026-12 query shape: permission denied on getUsageInfo means expired login; a stale query is a schema error", () => {
  const denied = JSON.stringify([{ data: { viewer: {} }, path: [], errors: [
    { message: "The caller does not have permission", path: ["viewer", "if_can_see_usage_limits", "rpcs", "getUsageInfo"], extensions: { status: { code: 7 } } },
  ] }]);
  assert.throws(() => normalize(denied), isCode("auth"));
  const stale = JSON.stringify([{ data: null, path: [], errors: [{ message: "field does not exist: ViewerRpcs.getUserStatus", extensions: { status: { code: 3 } } }] }]);
  assert.throws(() => normalize(stale), isCode("schema"));
});

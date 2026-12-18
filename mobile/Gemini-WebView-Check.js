// src/gemini.js
var QUERY_SIGNATURE = "2/5lDNmBrHIZkSoin7wYb4bP/STTnKMgWgTsrorauoKeg=";
var ERROR_MESSAGES = {
  not_configured: "GitHub Actions Secret\uC5D0 GEMINI_COOKIE\uB97C \uB4F1\uB85D\uD558\uACE0 \uC911\uACC4\uB97C \uD55C \uBC88 \uC2E4\uD589\uD574 \uC8FC\uC138\uC694.",
  auth: "Google \uB85C\uADF8\uC778\uC774 \uB9CC\uB8CC\uB410\uAC70\uB098 \uC694\uCCAD\uC774 \uAC70\uBD80\uB410\uC5B4\uC694. Gemini \uC0AC\uC6A9\uB7C9 \uD398\uC774\uC9C0\uB97C \uD655\uC778\uD558\uACE0 GEMINI_COOKIE\uB97C \uAC31\uC2E0\uD574 \uC8FC\uC138\uC694.",
  rate_limit: "Gemini \uC870\uD68C\uAC00 \uB108\uBB34 \uC7A6\uC544\uC694. \uB2E4\uC74C \uC790\uB3D9 \uAC31\uC2E0\uC744 \uAE30\uB2E4\uB824 \uC8FC\uC138\uC694.",
  unavailable: "Gemini \uC0AC\uC6A9\uB7C9 \uC11C\uBC84\uC5D0 \uC5F0\uACB0\uD560 \uC218 \uC5C6\uC5B4\uC694. \uB2E4\uC74C \uAC31\uC2E0 \uB54C \uB2E4\uC2DC \uC2DC\uB3C4\uD574\uC694.",
  schema: "Gemini \uC751\uB2F5\uC744 \uD574\uC11D\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694. \uC77C\uC2DC\uC801\uC778 \uC751\uB2F5 \uC624\uB958 \uB610\uB294 \uC870\uD68C \uADDC\uACA9 \uBCC0\uACBD\uC77C \uC218 \uC788\uC5B4\uC694. \uB2E4\uC74C \uAC31\uC2E0\uC5D0\uB3C4 \uACC4\uC18D\uB418\uBA74 \uD655\uC778\uC774 \uD544\uC694\uD574\uC694.",
  no_quota: "\uC774 Google \uACC4\uC815\uC5D0\uC11C\uB294 Gemini \uC571 \uC0AC\uC6A9 \uD55C\uB3C4 \uC815\uBCF4\uAC00 \uC81C\uACF5\uB418\uC9C0 \uC54A\uC558\uC5B4\uC694.",
  cookie_format: "GEMINI_COOKIE \uD615\uC2DD\uC744 \uD655\uC778\uD574 \uC8FC\uC138\uC694. Safari \uD655\uC7A5 \uD504\uB85C\uADF8\uB7A8\uC5D0\uC11C \uD604\uC7AC Gemini \uC0AC\uC774\uD2B8\uB97C JSON \uB610\uB294 Header String\uC73C\uB85C \uB0B4\uBCF4\uB0B4 \uADF8\uB300\uB85C \uB4F1\uB85D\uD558\uC138\uC694."
};
var GeminiError = class extends Error {
  constructor(code) {
    super(ERROR_MESSAGES[code] || ERROR_MESSAGES.unavailable);
    this.code = code in ERROR_MESSAGES ? code : "unavailable";
  }
};
function usageUrl(signature = QUERY_SIGNATURE) {
  const variables = JSON.stringify({
    includeUsageLimits: true,
    g1Request: { entrypoints: ["GEMINI_USAGE_SETTINGS_UPGRADE_BANNER", "GEMINI_USAGE_SETTINGS_AI_CREDITS_UPSELL_CARD", "GEMINI_USAGE_SETTINGS_UPGRADE_AND_CREDITS_BANNER"] },
    workspaceRequest: { recommendationsForSurfaceRequests: [{ recommendationSurface: { rpOnramp: "GEMINI_CHAT_USAGE_LIMITS_UPSELL", version: "1" }, maxRecommendationCount: 1 }] }
  });
  return "https://gemini.google.com/_/BardChatUi/graphql/schemas/GEMINI_WEB_GRAPHQL/executeQuery?query_signature=" + encodeURIComponent(signature) + "&variables=" + encodeURIComponent(variables);
}
function usageInfos(node, out = [], depth = 0) {
  if (!node || typeof node !== "object" || depth > 10) return out;
  if (Array.isArray(node)) {
    for (const item of node) usageInfos(item, out, depth + 1);
    return out;
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === "getUsageInfo" && value && typeof value === "object" && !Array.isArray(value)) out.push(value);
    else usageInfos(value, out, depth + 1);
  }
  return out;
}
function normalize(text) {
  let results;
  try {
    results = JSON.parse(text.trim().replace(/^\)\]\}'\s*/, ""));
  } catch {
    throw new GeminiError("schema");
  }
  if (results && !Array.isArray(results)) results = [results];
  if (!Array.isArray(results)) throw new GeminiError("schema");
  if (results.some((r) => r?.data && Object.hasOwn(r.data, "viewer") && r.data.viewer === null)) throw new GeminiError("auth");
  const pools = results.flatMap((r) => usageInfos(r?.data)).flatMap((info) => Array.isArray(info.pools) ? info.pools : []);
  if (!pools.length) {
    const denied = results.some((r) => Array.isArray(r?.errors) && r.errors.some((e) => [7, 16].includes(e?.extensions?.status?.code) && Array.isArray(e.path) && e.path.includes("getUsageInfo")));
    throw new GeminiError(denied ? "auth" : "schema");
  }
  const windows = windowsFromPools(pools);
  if (!windows.length) throw new GeminiError("no_quota");
  return { windows };
}
function windowsFromPools(pools) {
  const windows = [];
  for (const [id, label] of [["GXU_FIVE_HOURLY", "5\uC2DC\uAC04"], ["GXU_WEEKLY", "\uC8FC\uAC04"]]) {
    const pool = pools.find((p) => p?.poolType === id && typeof p.percentageUsed === "number") || pools.find((p) => p?.poolType === id);
    const value = pool?.percentageUsed;
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) continue;
    const rawReset = pool.gxu?.windowRefreshesAt;
    const reset = typeof rawReset === "string" && /^\d{4}-\d{2}-\d{2}T/.test(rawReset) ? Date.parse(rawReset) : NaN;
    windows.push({ id, label, used_percent: Math.min(100, value * 100), resets_at: Number.isFinite(reset) ? Math.floor(reset / 1e3) : null });
  }
  return windows;
}
var PHONE_ERROR_MESSAGES = {
  auth: "Scriptable\uC758 Google \uB85C\uADF8\uC778\uC774 \uD480\uB838\uC5B4\uC694. Scriptable \uC571\uC5D0\uC11C \uC704\uC82F \uC2A4\uD06C\uB9BD\uD2B8\uB97C \uD55C \uBC88 \uC9C1\uC811 \uC2E4\uD589\uD574 \uB2E4\uC2DC \uB85C\uADF8\uC778\uD574 \uC8FC\uC138\uC694.",
  unavailable: "\uC544\uC774\uD3F0\uC5D0\uC11C Gemini\uC5D0 \uC5F0\uACB0\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694. \uB2E4\uC74C \uC704\uC82F \uAC31\uC2E0 \uB54C \uB2E4\uC2DC \uC2DC\uB3C4\uD574\uC694.",
  schema: ERROR_MESSAGES.schema,
  no_quota: ERROR_MESSAGES.no_quota
};

// scripts/gemini-webview-check.entry.mjs
var USAGE_PAGE = "https://gemini.google.com/usage";
var LOGIN_PAGE = "https://accounts.google.com/ServiceLogin?continue=" + encodeURIComponent(USAGE_PAGE);
async function show(title, message, actions = ["\uD655\uC778"]) {
  const alert = new Alert();
  alert.title = title;
  alert.message = message;
  for (const action of actions) alert.addAction(action);
  return alert.presentAlert();
}
async function queryInPage() {
  const wv = new WebView();
  await wv.loadURL(USAGE_PAGE);
  const raw = await wv.evaluateJavaScript(`(async () => {
    const host = location.hostname;
    try {
      const r = await fetch(${JSON.stringify(usageUrl())}, { credentials: "same-origin", headers: { Accept: "application/json" } });
      completion(JSON.stringify({ host, status: r.status, text: await r.text() }));
    } catch (e) {
      completion(JSON.stringify({ host, status: 0, text: "" }));
    }
  })();
  0;`, true);
  try {
    return JSON.parse(raw);
  } catch {
    return { host: "", status: 0, text: "" };
  }
}
function describe(result) {
  if (result.host !== "gemini.google.com") return { ok: false, why: "\uB85C\uADF8\uC778 \uD654\uBA74\uC73C\uB85C \uC774\uB3D9\uD588\uC5B4\uC694 (\uB85C\uADF8\uC778 \uC548 \uB428)" };
  if (result.status !== 200) return { ok: false, why: "Google \uC751\uB2F5 HTTP " + (result.status || "\uC54C \uC218 \uC5C6\uC74C") };
  try {
    return { ok: true, usage: normalize(result.text) };
  } catch (error) {
    if (error instanceof GeminiError && error.code === "auth") return { ok: false, why: "Google\uC774 \uB85C\uADF8\uC778 \uC548 \uB41C \uACC4\uC815\uC73C\uB85C \uC751\uB2F5\uD588\uC5B4\uC694" };
    return { ok: false, why: error instanceof GeminiError ? error.message : "\uC0AC\uC6A9\uB7C9 \uC751\uB2F5\uC744 \uD574\uC11D\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694" };
  }
}
async function success(usage, intro) {
  const lines = usage.windows.map((w) => w.label + ": " + Math.round(w.used_percent) + "% \uC0AC\uC6A9" + (w.resets_at ? "\n\uCD08\uAE30\uD654: " + new Date(w.resets_at * 1e3).toLocaleString("ko-KR") : ""));
  await show("Scriptable \uC870\uD68C \uC131\uACF5", intro + "\n\n" + lines.join("\n\n") + "\n\nGemini \uC0AC\uC6A9\uB7C9 \uD654\uBA74\uC758 \uC218\uCE58\uC640 \uAC19\uC740\uC9C0 \uBE44\uAD50\uD574 \uC8FC\uC138\uC694.");
}
async function main() {
  let result = describe(await queryInPage());
  if (result.ok) return success(result.usage, "\uC774\uBBF8 \uB85C\uADF8\uC778\uB3FC \uC788\uC5B4\uC694.");
  const go = await show(
    "Google \uB85C\uADF8\uC778 \uD544\uC694",
    "\uB2E4\uC74C \uD654\uBA74\uC5D0\uC11C Gemini\uC5D0 \uC4F0\uB294 Google \uACC4\uC815\uC73C\uB85C \uB85C\uADF8\uC778\uD574 \uC8FC\uC138\uC694.\n\n\uB85C\uADF8\uC778 \uD6C4 Gemini \uC0AC\uC6A9\uB7C9 \uD654\uBA74\uC774 \uBCF4\uC774\uBA74 \uC67C\uCABD \uC704 '\uB2EB\uAE30'\uB97C \uB20C\uB7EC \uC8FC\uC138\uC694. \uADF8\uB7EC\uBA74 \uBC14\uB85C \uC870\uD68C\uD574 \uBCFC\uAC8C\uC694.\n\n(" + result.why + ")",
    ["\uB85C\uADF8\uC778\uD558\uAE30", "\uCDE8\uC18C"]
  );
  if (go !== 0) return;
  const login = new WebView();
  await login.loadURL(LOGIN_PAGE);
  await login.present(true);
  result = describe(await queryInPage());
  if (result.ok) return success(result.usage, "\uB85C\uADF8\uC778\uC744 \uD655\uC778\uD588\uC5B4\uC694.");
  await show("\uC870\uD68C \uC2E4\uD328", result.why + "\n\n\uB85C\uADF8\uC778 \uD654\uBA74\uC5D0\uC11C Google\uC774 '\uC548\uC804\uD558\uC9C0 \uC54A\uC740 \uBE0C\uB77C\uC6B0\uC800' \uAC19\uC740 \uBB38\uAD6C\uB97C \uBCF4\uC5EC\uC92C\uB2E4\uBA74 \uADF8 \uBB38\uAD6C\uB3C4 \uC54C\uB824\uC8FC\uC138\uC694.");
}
await main();
Script.complete();

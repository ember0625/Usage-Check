// Gemini 앱의 웹 사용량. Gemini API/CLI 한도와는 별개예요.
// 조회 규격 참고: https://github.com/steipete/CodexBar/blob/main/docs/gemini.md
// Google의 비공식 persisted query라 서명이 바뀌면 갱신해야 해요.
// 2026-12-08: Google이 스키마를 바꿔 옛 서명(2/dWbCvkVB…)이 "field does not exist" 오류를 내요.
// 새 서명은 공개 스크립트 www.gstatic.com/bg3/boq-bard-web/islands/assets/ 의 usage-*.js →
// shared-*.js 안 UsagePageQuery(params.id)에서 찾았어요. 변수도 웹과 같게 보내요.
export const QUERY_SIGNATURE = "2/5lDNmBrHIZkSoin7wYb4bP/STTnKMgWgTsrorauoKeg=";
export const ERROR_MESSAGES = {
  not_configured: "GitHub Actions Secret에 GEMINI_COOKIE를 등록하고 중계를 한 번 실행해 주세요.",
  auth: "Google 로그인이 만료됐거나 요청이 거부됐어요. Gemini 사용량 페이지를 확인하고 GEMINI_COOKIE를 갱신해 주세요.",
  rate_limit: "Gemini 조회가 너무 잦아요. 다음 자동 갱신을 기다려 주세요.",
  unavailable: "Gemini 사용량 서버에 연결할 수 없어요. 다음 갱신 때 다시 시도해요.",
  schema: "Gemini 응답을 해석하지 못했어요. 일시적인 응답 오류 또는 조회 규격 변경일 수 있어요. 다음 갱신에도 계속되면 확인이 필요해요.",
  no_quota: "이 Google 계정에서는 Gemini 앱 사용 한도 정보가 제공되지 않았어요.",
  cookie_format: "GEMINI_COOKIE 형식을 확인해 주세요. Safari 확장 프로그램에서 현재 Gemini 사이트를 JSON 또는 Header String으로 내보내 그대로 등록하세요.",
};

export class GeminiError extends Error {
  constructor(code) {
    super(ERROR_MESSAGES[code] || ERROR_MESSAGES.unavailable);
    this.code = code in ERROR_MESSAGES ? code : "unavailable";
  }
}

export function usageUrl(signature = QUERY_SIGNATURE) {
  const variables = JSON.stringify({
    includeUsageLimits: true,
    g1Request: { entrypoints: ["GEMINI_USAGE_SETTINGS_UPGRADE_BANNER", "GEMINI_USAGE_SETTINGS_AI_CREDITS_UPSELL_CARD", "GEMINI_USAGE_SETTINGS_UPGRADE_AND_CREDITS_BANNER"] },
    workspaceRequest: { recommendationsForSurfaceRequests: [{ recommendationSurface: { rpOnramp: "GEMINI_CHAT_USAGE_LIMITS_UPSELL", version: "1" }, maxRecommendationCount: 1 }] },
  });
  // Scriptable의 JavaScriptCore에도 재사용할 수 있게 브라우저 URL 전역에 의존하지 않아요.
  return "https://gemini.google.com/_/BardChatUi/graphql/schemas/GEMINI_WEB_GRAPHQL/executeQuery" +
    "?query_signature=" + encodeURIComponent(signature) + "&variables=" + encodeURIComponent(variables);
}

// 응답 안 어디에 있든 getUsageInfo 객체를 모아요.
// 예전: data.viewer.rpcs.getUsageInfo / 지금: data.viewer.if_can_see_usage_limits.rpcs.getUsageInfo
function usageInfos(node, out = [], depth = 0) {
  if (!node || typeof node !== "object" || depth > 10) return out;
  if (Array.isArray(node)) { for (const item of node) usageInfos(item, out, depth + 1); return out; }
  for (const [key, value] of Object.entries(node)) {
    if (key === "getUsageInfo" && value && typeof value === "object" && !Array.isArray(value)) out.push(value);
    else usageInfos(value, out, depth + 1);
  }
  return out;
}

export function normalize(text) {
  let results;
  try { results = JSON.parse(text.trim().replace(/^\)\]\}'\s*/, "")); }
  catch { throw new GeminiError("schema"); }
  if (results && !Array.isArray(results)) results = [results];
  if (!Array.isArray(results)) throw new GeminiError("schema");
  if (results.some((r) => r?.data && Object.hasOwn(r.data, "viewer") && r.data.viewer === null)) throw new GeminiError("auth");
  const pools = results.flatMap((r) => usageInfos(r?.data)).flatMap((info) => (Array.isArray(info.pools) ? info.pools : []));
  if (!pools.length) {
    // 사용량 조회가 권한 거부(7)·미인증(16)이면 로그인 만료로 봐요. (로그아웃된 쿠키가 이렇게 와요)
    const denied = results.some((r) => Array.isArray(r?.errors) && r.errors.some((e) =>
      [7, 16].includes(e?.extensions?.status?.code) && Array.isArray(e.path) && e.path.includes("getUsageInfo")));
    throw new GeminiError(denied ? "auth" : "schema");
  }
  const windows = windowsFromPools(pools);
  if (!windows.length) throw new GeminiError("no_quota");
  // 원본 응답에는 계정 정보가 있을 수 있으므로 사용량 필드만 반환해요.
  return { windows };
}

// 사용량 풀(pool) 목록을 5시간·주간 한도로 바꿔요. (GitHub 중계와 아이폰 위젯이 같은 규칙을 써요)
export function windowsFromPools(pools) {
  const windows = [];
  for (const [id, label] of [["GXU_FIVE_HOURLY", "5시간"], ["GXU_WEEKLY", "주간"]]) {
    // getUsageInfo가 여러 번 올 수 있어서(추가 사용량 분기 등) 값이 있는 쪽을 먼저 써요.
    const pool = pools.find((p) => p?.poolType === id && typeof p.percentageUsed === "number") || pools.find((p) => p?.poolType === id);
    const value = pool?.percentageUsed;
    // 누락된 한도를 0%로 만들지 않아요. 실제 0은 유효해요.
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) continue;
    const rawReset = pool.gxu?.windowRefreshesAt;
    const reset = typeof rawReset === "string" && /^\d{4}-\d{2}-\d{2}T/.test(rawReset) ? Date.parse(rawReset) : NaN;
    windows.push({ id, label, used_percent: Math.min(100, value * 100), resets_at: Number.isFinite(reset) ? Math.floor(reset / 1000) : null });
  }
  return windows;
}

// ---- 아이폰 위젯(Scriptable 브라우저)이 보낸 사용량 ----
// 위젯은 Gemini 페이지 안에서 조회한 응답에서 풀의 종류·사용률·초기화 시각만 뽑아 보내요.
export const PHONE_ERROR_MESSAGES = {
  auth: "Scriptable의 Google 로그인이 풀렸어요. Scriptable 앱에서 위젯 스크립트를 한 번 직접 실행해 다시 로그인해 주세요.",
  unavailable: "아이폰에서 Gemini에 연결하지 못했어요. 다음 위젯 갱신 때 다시 시도해요.",
  schema: ERROR_MESSAGES.schema,
  no_quota: ERROR_MESSAGES.no_quota,
};

export function usageFromPhone(pools) {
  if (!Array.isArray(pools) || pools.length > 20) throw new GeminiError("schema");
  const text = (v) => (typeof v === "string" && v.length <= 40 ? v : undefined);
  const clean = pools.map((p) => ({
    poolType: text(p?.poolType),
    percentageUsed: typeof p?.percentageUsed === "number" ? p.percentageUsed : undefined,
    gxu: { windowRefreshesAt: text(p?.windowRefreshesAt) },
  }));
  const windows = windowsFromPools(clean);
  if (!windows.length) throw new GeminiError("no_quota");
  return validateUsage({ windows });
}

// 중계 서버가 보낸 자료도 다시 검증하고 허용한 필드만 저장해요.
export function validateUsage(data) {
  if (!Array.isArray(data?.windows) || !data.windows.length || data.windows.length > 2) throw new GeminiError("schema");
  const labels = { GXU_FIVE_HOURLY: "5시간", GXU_WEEKLY: "주간" };
  const seen = new Set();
  const windows = data.windows.map((w) => {
    if (!w || !Object.hasOwn(labels, w.id) || seen.has(w.id) || typeof w.used_percent !== "number" || !Number.isFinite(w.used_percent) || w.used_percent < 0 || w.used_percent > 100) throw new GeminiError("schema");
    if (w.resets_at !== null && (!Number.isSafeInteger(w.resets_at) || w.resets_at < 0 || w.resets_at > 8640000000000)) throw new GeminiError("schema");
    seen.add(w.id);
    return { id: w.id, label: labels[w.id], used_percent: w.used_percent, resets_at: w.resets_at };
  });
  windows.sort((a, b) => Object.keys(labels).indexOf(a.id) - Object.keys(labels).indexOf(b.id));
  return { windows };
}

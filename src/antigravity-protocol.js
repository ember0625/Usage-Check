// Antigravity 로그인·응답 해석 (저장소와 상관없는 부분). antigravity.js와 tokens.js가 같이 써요.
import { AuthExpiredError, readError, request, toEpochSeconds } from "./util.js";

export const TOKEN_URL = "https://oauth2.googleapis.com/token";

/**
 * Antigravity CLI의 개인(consumer) 로그인 클라이언트 값이에요. 설치형 앱에 들어 있는 공개 값이지만,
 * GitHub이 비밀값으로 보고 공개 레포에 올리는 걸 막아서 Cloudflare Secret에 넣어 써요.
 * (ANTIGRAVITY_CLIENT_ID, ANTIGRAVITY_CLIENT_SECRET — README 참고)
 */
// 휴대폰에서 Secret을 넣다 보면 이름 줄·따옴표·공백이 같이 들어가기 쉬워서, 마지막 값만 써요.
// 예: "ANTIGRAVITY_CLIENT_ID\n1071…apps.googleusercontent.com" → "1071…apps.googleusercontent.com"
function secretValue(raw) {
  return String(raw || "").replace(/["'`]/g, " ").trim().split(/\s+/).pop() || "";
}

export function oauthClient(env) {
  const id = secretValue(env?.ANTIGRAVITY_CLIENT_ID);
  const secret = secretValue(env?.ANTIGRAVITY_CLIENT_SECRET);
  if (!id || !secret) throw new Error("Cloudflare에 ANTIGRAVITY_CLIENT_ID·ANTIGRAVITY_CLIENT_SECRET Secret이 없어요. README의 'Antigravity 연결'을 봐 주세요.");
  if (!id.endsWith(".apps.googleusercontent.com")) throw new Error("ANTIGRAVITY_CLIENT_ID 값이 이상해요. '….apps.googleusercontent.com'으로 끝나는 값만 넣어 주세요.");
  return { id, secret };
}

export function isConfigured(env) {
  return !!(secretValue(env?.ANTIGRAVITY_CLIENT_ID) && secretValue(env?.ANTIGRAVITY_CLIENT_SECRET));
}

/** 붙여넣은 값에서 코드를 꺼내요. 코드만 붙여넣어도, 주소 전체를 붙여넣어도 돼요. */
export function parsePasted(pasted) {
  const text = String(pasted || "").trim();
  if (/^https?:\/\//i.test(text) || text.includes("code=")) {
    try {
      const params = new URL(text, "https://x.invalid").searchParams;
      return { code: params.get("code") || "", state: params.get("state") || "" };
    } catch {
      return { code: "", state: "" };
    }
  }
  return { code: text, state: "" };
}

export function tokensFromResponse(data, previous) {
  return {
    access_token: data.access_token,
    // Google은 보통 refresh token을 바꾸지 않아서, 새로 안 주면 이전 것을 계속 써요.
    refresh_token: data.refresh_token || previous?.refresh_token,
    expires_at: Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
  };
}

/** refresh token으로 새 토큰을 받아요. 저장과 순서 관리는 TokenStore가 해요. */
export async function refreshTokens(tokens, env) {
  const client = oauthClient(env);
  const res = await request(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
      client_id: client.id,
      client_secret: client.secret,
    }),
  });
  // invalid_grant(로그아웃·권한 취소·만료)는 400으로 와요.
  if (res.status === 400 || res.status === 401) throw new AuthExpiredError(`토큰 갱신 실패: ${await readError(res)}`);
  if (!res.ok) throw new Error(`토큰 갱신 실패: ${await readError(res)}`);
  return tokensFromResponse(await res.json(), tokens);
}

const FAMILY_ORDER = ["Gemini", "Claude·GPT"];
const CADENCE_ORDER = ["5시간", "주간"];

function familyOf(name) {
  const text = String(name || "");
  return /gemini/i.test(text) ? "Gemini" : /claude|gpt/i.test(text) ? "Claude·GPT" : null;
}

const usedOf = (left) => Math.round(Math.min(100, Math.max(0, (1 - left) * 100)) * 10) / 10;

// 초기화 시각. 1970-01-01처럼 0에 가까운 값은 "아직 안 쓴 한도"라 시각이 없는 것으로 봐요.
function resetOf(value) {
  const t = toEpochSeconds(value);
  return t && t > 86400 ? t : null;
}

export function sortWindows(windows) {
  const rank = (list, v) => (list.includes(v) ? list.indexOf(v) : list.length);
  return windows.sort((a, b) => {
    const [fa, ca] = a.label.split(" ");
    const [fb, cb] = b.label.split(" ");
    return rank(FAMILY_ORDER, fa) - rank(FAMILY_ORDER, fb) || rank(CADENCE_ORDER, ca) - rank(CADENCE_ORDER, cb);
  });
}

/** 1순위: 사용량 요약(retrieveUserQuotaSummary). 그룹(Gemini / Claude·GPT)마다 5시간·주간 한도. */
export function summaryWindows(raw) {
  const groups = raw?.response?.groups ?? raw?.groups;
  const windows = [];
  for (const group of Array.isArray(groups) ? groups : []) {
    const gname = String(group?.displayName || "");
    const family = familyOf(gname) || gname.trim() || "기타";
    for (const b of Array.isArray(group?.buckets) ? group.buckets : []) {
      if (!b || b.disabled) continue;
      const r = b.remaining || {};
      const left = typeof r.remainingFraction === "number" ? r.remainingFraction
        : r.case === "remainingFraction" && typeof r.value === "number" ? r.value
        : typeof b.remainingFraction === "number" ? b.remainingFraction : null;
      // 남은 비율이 없는 칸(설명만 있는 칸)은 알 수 없는 값이라 건너뛰어요.
      if (left === null || !Number.isFinite(left)) continue;
      const hint = `${b.window || ""} ${b.bucketId || ""} ${b.displayName || ""}`;
      const cadence = /5h|5-hour|five|session/i.test(hint) ? "5시간" : /week/i.test(hint) ? "주간" : String(b.displayName || b.bucketId || "한도");
      windows.push({
        id: String(b.bucketId || `${family}-${cadence}`),
        label: `${family} ${cadence}`,
        used_percent: usedOf(left),
        resets_at: resetOf(b.resetTime),
      });
    }
  }
  return sortWindows(windows);
}

// 모델별 한도(2·3순위)는 Gemini / Claude·GPT로 묶어서, 그룹마다 가장 많이 쓴 모델을 보여줘요.
// 초기화까지 6시간 안쪽이면 5시간 한도, 그보다 길면 주간 한도로 봐요.
function modelWindows(entries) {
  const best = {};
  const now = Date.now() / 1000;
  for (const { id, left, reset } of entries) {
    if (/image|embed|autocomplete|tab_|lite/i.test(id)) continue;
    const family = familyOf(id);
    if (!family || left === null || !Number.isFinite(left)) continue;
    const resetsAt = resetOf(reset);
    const cadence = resetsAt && resetsAt - now > 6 * 3600 ? "주간" : "5시간";
    const key = family + " " + cadence;
    if (!best[key] || left < best[key].left) best[key] = { id, left, resetsAt };
  }
  return sortWindows(Object.entries(best).map(([label, b]) => ({ id: b.id, label, used_percent: usedOf(b.left), resets_at: b.resetsAt })));
}

/** 2순위: retrieveUserQuota의 모델별 남은 비율 */
export function quotaWindows(raw) {
  const buckets = raw?.response?.buckets ?? raw?.buckets;
  return modelWindows((Array.isArray(buckets) ? buckets : []).map((b) => ({
    id: String(b?.modelId || ""), left: typeof b?.remainingFraction === "number" ? b.remainingFraction : null, reset: b?.resetTime,
  })));
}

/**
 * 3순위: fetchAvailableModels의 모델별 남은 비율.
 * 모두 100%면 실제 한도가 아니라 "쓸 수 있는 모델" 목록일 수 있어서 쓰지 않아요.
 */
export function availableModelWindows(raw) {
  const models = raw?.response?.models ?? raw?.models;
  // 한도 정보(quotaInfo)는 있는데 남은 비율이 없으면 0%(다 씀)예요. 응답에서 0은 빠져서 와요.
  const entries = Object.entries(models && typeof models === "object" ? models : {}).map(([id, m]) => ({
    id,
    left: !m?.quotaInfo ? null : typeof m.quotaInfo.remainingFraction === "number" ? m.quotaInfo.remainingFraction : 0,
    reset: m?.quotaInfo?.resetTime,
  }));
  if (entries.length && entries.every((e) => e.left === null || e.left >= 0.999)) return [];
  return modelWindows(entries);
}

/**
 * 모델별 한도에서 그룹(Gemini / Claude·GPT)마다 5시간 한도의 초기화 시각을 꺼내요.
 * 같은 그룹의 모델은 5시간 한도를 같이 쓰니, 6시간 안쪽의 가장 이른 초기화 시각을 써요.
 */
export function modelResetTimes(raw) {
  const models = raw?.response?.models ?? raw?.models;
  const now = Date.now() / 1000;
  const out = {};
  for (const [id, m] of Object.entries(models && typeof models === "object" ? models : {})) {
    if (/image|embed|autocomplete|tab_|lite/i.test(id)) continue;
    const family = familyOf(id);
    const reset = resetOf(m?.quotaInfo?.resetTime);
    if (!family || !reset || reset <= now || reset - now > 6 * 3600) continue;
    if (!out[family] || reset < out[family]) out[family] = reset;
  }
  return out;
}

/** 사용량 요약만으로 한도를 꺼내요. (없으면 오류) */
export function normalize(raw) {
  const windows = summaryWindows(raw);
  if (!windows.length) throw new Error("사용량 조회 실패: 응답에 한도 정보가 없어요 (요금제를 확인해 주세요)");
  return { windows, raw };
}

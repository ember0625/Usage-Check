// Muse 구독 사용량을 Meta 계정 로그인으로 조회해요. (쿠키 없이)
//
// Meta가 배포하는 Muse Code(터미널용 Muse)의 공식 로그인 방식과 같아요.
//  1) auth.meta.com에서 기기 코드를 받아요. 사용자는 휴대폰에서 링크를 열고 승인만 해요.
//  2) 받은 토큰으로 api.meta.ai/muse-code/key에 물어보면 구독 정보(등급, 5시간·주간 사용률)가 함께 와요.
//     Muse Code의 사용량 새로고침도 이 응답을 써요. 같이 오는 API 키는 저장하지 않고 버려요.
// 로그인 주소·클라이언트 ID는 Meta가 공개한 설치 스크립트(https://api.meta.ai/muse-launcher.sh)에 있는 값이에요.
// 비공개 클라이언트 비밀값은 없어요. 비공식 경로라 Meta가 바꾸면 갱신해야 해요.
import { AuthExpiredError } from "./util.js";

export const TITLE = "Meta";
export const CLIENT_ID = "1031625952748946";
export const ISSUER = "https://auth.meta.com";
export const MINT_URL = "https://api.meta.ai/muse-code/key";
const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";
// 토큰 응답에 만료 시각이 없으면 서버가 거부할 때까지 써요.
const NO_EXPIRY = 10 * 365 * 86400;
const MAX_TS = 4102444800; // 2100-01-01
const seconds = () => Math.floor(Date.now() / 1000);

async function request(url, options) {
  try {
    return await fetch(url, { ...options, redirect: "manual", signal: AbortSignal.timeout(15000) });
  } catch {
    throw new Error("Meta 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.");
  }
}

async function form(path, values) {
  const response = await request(ISSUER + path, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", "User-Agent": "usage-check/0.1" },
    body: new URLSearchParams({ client_id: CLIENT_ID, ...values }),
  });
  const data = await response.json().catch(() => null);
  return { response, data };
}

function verificationURL(value) {
  let u;
  try { u = new URL(value); } catch { throw new Error("Meta 인증 주소를 확인하지 못했어요."); }
  if (u.protocol !== "https:" || !["auth.meta.com", "www.meta.com", "meta.com", "accountscenter.meta.com"].includes(u.hostname) || u.username || u.password || u.port) {
    throw new Error("Meta 인증 주소를 확인하지 못했어요.");
  }
  return u.href;
}

export async function startDevice() {
  const { response, data } = await form("/oidc/device/authorization/", {});
  if (!response.ok) throw new Error(`Meta 로그인 시작 실패 (HTTP ${response.status}). 잠시 후 다시 시도해 주세요.`);
  if (!data || typeof data.device_code !== "string" || !data.device_code ||
      typeof data.user_code !== "string" || !/^[A-Za-z0-9-]{4,32}$/.test(data.user_code)) throw new Error("Meta 로그인 응답을 확인하지 못했어요.");
  const lifetime = Number.isFinite(data.expires_in) && data.expires_in > 0 ? Math.min(data.expires_in, 1800) : 600;
  // Meta는 1초 간격을 알려주지만, 너무 자주 묻지 않게 최소 3초로 해요.
  const interval = Math.max(3, Number.isFinite(data.interval) && data.interval > 0 ? Math.ceil(data.interval) : 5);
  return { device_code: data.device_code, user_code: data.user_code,
    url: verificationURL(data.verification_uri_complete || data.verification_uri),
    interval, expires_at: seconds() + lifetime, next_poll: seconds() + interval };
}

export function publicDevice(pending) {
  return { pending: true, user_code: pending.user_code, url: pending.url,
    expires_at: pending.expires_at, interval: Math.max(pending.interval, pending.next_poll - seconds()) };
}

export async function pollDevice(pending) {
  if (seconds() >= pending.expires_at) return { error: "인증 코드가 만료됐어요. 연결을 다시 시작해 주세요.", terminal: true };
  if (seconds() < pending.next_poll) return { pending };
  const { response, data } = await form("/oidc/device/token/", { grant_type: DEVICE_GRANT, device_code: pending.device_code });
  if (response.ok) return { tokens: tokensFromResponse(data) };
  const error = data?.error;
  if (error === "authorization_pending") return { pending: { ...pending, next_poll: seconds() + pending.interval } };
  if (error === "slow_down" || response.status === 429) {
    const interval = pending.interval + 5;
    return { pending: { ...pending, interval, next_poll: seconds() + interval } };
  }
  if (error === "access_denied") return { error: "Meta 로그인을 승인하지 않았어요. 다시 연결할 수 있어요.", terminal: true };
  if (error === "expired_token") return { error: "인증 코드가 만료됐어요. 연결을 다시 시작해 주세요.", terminal: true };
  return { error: `Meta 로그인 확인 실패 (HTTP ${response.status}). 잠시 후 다시 확인해 주세요.` };
}

export function tokensFromResponse(data, previous = {}) {
  if (typeof data?.access_token !== "string" || !data.access_token) throw new Error("Meta 로그인 토큰 응답을 확인하지 못했어요.");
  const life = Number.isFinite(data.expires_in) && data.expires_in > 0 ? data.expires_in : NO_EXPIRY;
  return {
    access_token: data.access_token,
    refresh_token: typeof data.refresh_token === "string" && data.refresh_token ? data.refresh_token : previous.refresh_token || null,
    expires_at: seconds() + life,
  };
}

// Muse Code는 토큰이 거부되면 다시 로그인하게 해요. 갱신용 토큰을 받았으면 한 번 시도해 봐요.
export async function refreshTokens(previous) {
  if (!previous.refresh_token) throw new AuthExpiredError("Meta 로그인이 만료됐어요");
  const { response, data } = await form("/oidc/device/token/", { grant_type: "refresh_token", refresh_token: previous.refresh_token });
  if (!response.ok) {
    if (response.status === 400 || response.status === 401) throw new AuthExpiredError(`토큰 갱신 거부: HTTP ${response.status}${data?.error ? " " + String(data.error).slice(0, 40) : ""}`);
    throw new Error(`토큰 갱신 실패: HTTP ${response.status}`);
  }
  return tokensFromResponse(data, previous);
}

export async function requestMint(tokens) {
  return request(MINT_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokens.access_token}`, Accept: "application/json", "Content-Type": "application/json",
      "x-api-version": "1.0.0", "User-Agent": "usage-check/0.1" },
    body: "{}",
  });
}

// ---- 응답 해석 ----

function resetOf(v) {
  let t = null;
  if (typeof v === "number" && Number.isFinite(v) && v > 0) t = v > 1e12 ? Math.floor(v / 1000) : Math.floor(v);
  else if (typeof v === "string" && v) {
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) return resetOf(n);
    const ms = Date.parse(v);
    if (Number.isFinite(ms)) t = Math.floor(ms / 1000);
  }
  return t && t < MAX_TS ? t : null;
}

function windowOf(raw) {
  if (!raw || typeof raw !== "object") return null;
  let pct = raw.used_percent ?? raw.usedPercent ?? raw.percent_used ?? raw.percentUsed;
  if (typeof pct === "string" && pct.trim()) pct = Number(pct);
  if (typeof pct !== "number" || !Number.isFinite(pct) || pct < 0) return null;
  const mins = raw.window_duration_mins ?? raw.windowDurationMins;
  return {
    used_percent: Math.round(Math.min(100, pct) * 10) / 10,
    resets_at: resetOf(raw.resets_at ?? raw.resetsAt ?? raw.resets_at_ms ?? raw.resetsAtMs),
    mins: typeof mins === "number" && Number.isFinite(mins) && mins > 0 ? mins : null,
  };
}

// '원본 응답'에 남길 구독 사용량의 모양. 숫자·참거짓은 그대로, 글자는 짧은 것만 남겨요. (계정 정보·API 키는 넣지 않아요)
export function shapeOf(v, depth = 0) {
  if (v === null || typeof v === "number" || typeof v === "boolean") return v;
  if (typeof v === "string") return v.length <= 40 && !v.includes("@") ? v : `<글자 ${v.length}자>`;
  if (depth > 3) return "<…>";
  if (Array.isArray(v)) return v.slice(0, 5).map((x) => shapeOf(x, depth + 1));
  if (typeof v === "object") return Object.fromEntries(Object.entries(v).slice(0, 20).map(([k, x]) => [k, shapeOf(x, depth + 1)]));
  return typeof v;
}

const cleanPlan = (v) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, 30) : null);

/** 키 발급 응답에서 사용량만 꺼내요. API 키·이름·이메일은 버려요. */
export function normalizeMint(data) {
  const fail = (message) => {
    const err = new Error(message);
    err.raw = data && typeof data === "object"
      ? { keys: Object.keys(data).slice(0, 30), is_subs_active: data.is_subs_active ?? null, subs_tier_name: shapeOf(data.subs_tier_name ?? null), subs_usage: shapeOf(data.subs_usage ?? null) }
      : { type: typeof data };
    return err;
  };
  if (!data || typeof data !== "object") throw fail("사용량 조회 실패: 응답을 해석하지 못했어요");
  const usage = data.subs_usage && typeof data.subs_usage === "object" ? data.subs_usage : null;
  if (!usage) {
    if (data.is_subs_active === false) throw fail("이 Meta 계정에 활성화된 Muse 구독이 없어요.");
    throw fail("사용량 조회 실패: 응답에 구독 사용량이 없어요");
  }
  const short = windowOf(usage.window ?? usage.five_hour ?? usage.session);
  const weekly = windowOf(usage.weekly ?? usage.week);
  const windows = [];
  if (short) {
    const hours = short.mins ? Math.round(short.mins / 60) : 5;
    windows.push({ id: "muse-short", label: hours === 5 ? "5시간" : `${hours}시간`, used_percent: short.used_percent, resets_at: short.resets_at });
  }
  if (weekly) windows.push({ id: "weekly", label: "주간", used_percent: weekly.used_percent, resets_at: weekly.resets_at });
  if (!windows.length) throw fail("사용량 조회 실패: 사용률을 찾지 못했어요");
  return { windows, plan: cleanPlan(data.subs_tier_name) };
}

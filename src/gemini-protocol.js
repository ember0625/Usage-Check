// Gemini 앱 로그인·응답 해석 (저장소와 상관없는 부분). gemini.js와 tokens.js가 같이 써요.
//
// Gemini 데스크톱 앱과 같은 Google 로그인(PKCE)을 쓰고, 앱이 쓰는 사용량 조회(RobinService/GetUsageInfo)를 불러요.
// 참고: https://github.com/ShawTim/gemini-app2api (src/gateway/quota.mjs, native-wire/oauth-loopback.mjs)
import { AuthExpiredError, request, secretValue } from "./util.js";

// 앱 로그인은 이 주소로 토큰을 바꿔요. (일반 oauth2.googleapis.com/token과 같은 규칙)
export const TOKEN_URL = "https://www.googleapis.com/oauth2/v4/token";

/**
 * Gemini 앱의 로그인 클라이언트 값이에요. 설치형 앱에 들어 있는 공개 값이지만,
 * GitHub이 비밀값으로 보고 공개 레포에 올리는 걸 막아서 Cloudflare Secret에 넣어 써요.
 * (GEMINI_CLIENT_ID, GEMINI_CLIENT_SECRET — docs/gemini-setup.md 참고)
 */
export function oauthClient(env) {
  const id = secretValue(env?.GEMINI_CLIENT_ID);
  const secret = secretValue(env?.GEMINI_CLIENT_SECRET);
  if (!id || !secret) throw new Error("Cloudflare에 GEMINI_CLIENT_ID·GEMINI_CLIENT_SECRET Secret이 없어요. docs/gemini-setup.md를 봐 주세요.");
  if (!id.endsWith(".apps.googleusercontent.com")) throw new Error("GEMINI_CLIENT_ID 값이 이상해요. '….apps.googleusercontent.com'으로 끝나는 값만 넣어 주세요.");
  if (!secret.startsWith("GOCSPX-")) throw new Error("GEMINI_CLIENT_SECRET 값이 이상해요. 'GOCSPX-'로 시작하는 값만 넣어 주세요.");
  return { id, secret };
}

export function isConfigured(env) {
  return !!(secretValue(env?.GEMINI_CLIENT_ID) && secretValue(env?.GEMINI_CLIENT_SECRET));
}

/**
 * 로그인할 때는 갱신 전용 권한(flexible-api)만 받고, 실제로 쓸 권한은 토큰을 갱신할 때 골라요.
 * 사용량 조회에 필요한 권한이 확인되지 않아서 좁은 것부터 시도하고, 권한이 모자라다는 답을 받으면 넓혀요.
 * 마지막 단계는 공식 앱이 요청하는 권한 목록 그대로예요.
 */
export const LOGIN_SCOPE = "https://www.googleapis.com/auth/flexible-api";
const G = "https://www.googleapis.com/auth/";
export const SCOPE_SETS = [
  [G + "gemini"],
  [G + "gemini", G + "assistant"],
  ["openid", G + "userinfo.email", G + "userinfo.profile", G + "assistant", G + "client_channel", G + "gemini", G + "calendar", G + "drive",
    G + "photos.image.readonly", G + "photospicker.mediaitems.readonly", G + "oauth_integrations", G + "experimentsandconfigs", G + "cclog",
    G + "supportcontent", G + "mobile_user_preferences", G + "notifications", G + "cloud-platform", G + "aicode"],
];

export function scopeLevel(tokens) {
  const n = Number(tokens?.scope_level) || 0;
  return Math.min(Math.max(0, Math.floor(n)), SCOPE_SETS.length - 1);
}

export function tokensFromResponse(data, previous, level = scopeLevel(previous)) {
  return {
    access_token: data.access_token,
    // Google은 보통 refresh token을 바꾸지 않아서, 새로 안 주면 이전 것을 계속 써요.
    refresh_token: data.refresh_token || previous?.refresh_token,
    expires_at: Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
    scope_level: level,
  };
}

/** refresh token으로 새 토큰을 받아요. 저장과 순서 관리는 TokenStore가 해요. */
export async function refreshTokens(tokens, env) {
  const client = oauthClient(env);
  // 이 단계의 권한을 거절하면(invalid_scope) 다음 단계로 넘어가요. 로그인이 풀린 것은 아니에요.
  for (let level = scopeLevel(tokens); level < SCOPE_SETS.length; level++) {
    const res = await request(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: tokens.refresh_token,
        client_id: client.id,
        client_secret: client.secret,
        scope: SCOPE_SETS[level].join(" "),
      }),
    });
    if (res.ok) return tokensFromResponse(await res.json(), tokens, level);
    const text = await res.text().catch(() => "");
    let code = "";
    try { code = JSON.parse(text)?.error || ""; } catch {}
    if (code === "invalid_scope" && level < SCOPE_SETS.length - 1) continue;
    // 토큰 응답 본문은 계정 정보가 있을 수 있어서 오류 이름만 남겨요.
    const detail = `HTTP ${res.status}${code ? " " + code : ""}`;
    // invalid_grant(로그아웃·권한 취소·만료)는 400으로 와요.
    if ((res.status === 400 || res.status === 401) && code !== "invalid_scope") throw new AuthExpiredError(`토큰 갱신 실패: ${detail}`);
    throw new Error(`토큰 갱신 실패: ${detail}`);
  }
  throw new Error("토큰 갱신 실패: 쓸 수 있는 권한이 없어요");
}

/**
 * 붙여넣은 값에서 코드를 꺼내요. 로그인 뒤 열리는 http://localhost:… 주소 전체를 붙여넣어도, 코드만 붙여넣어도 돼요.
 */
export function parsePasted(pasted) {
  const text = String(pasted || "").trim();
  if (/^https?:\/\//i.test(text) || text.includes("code=")) {
    try {
      const params = new URL(text, "http://localhost").searchParams;
      return { code: params.get("code") || "", state: params.get("state") || "", error: params.get("error") || "" };
    } catch {
      return { code: "", state: "", error: "" };
    }
  }
  return { code: text, state: "", error: "" };
}

// ---- 응답(protobuf) 해석 ----
// $rpc 주소는 일반 HTTP로 protobuf를 주고받아요. (gRPC처럼 HTTP/2가 필요하지 않아서 Cloudflare Worker에서도 돼요)

const MAX_BYTES = 256 * 1024;
const utf8 = new TextDecoder("utf-8");

function bad() {
  return new Error("사용량 응답을 해석하지 못했어요. Google이 형식을 바꿨을 수 있어요.");
}

/** protobuf 메시지를 필드 목록으로 나눠요. 각 항목: { number, wire, value(varint) | bytes } */
export function fields(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length > MAX_BYTES) throw bad();
  const out = [];
  let i = 0;
  const varint = () => {
    let n = 0, mul = 1, b;
    do {
      if (i >= bytes.length || mul > 2 ** 56) throw bad();
      b = bytes[i++];
      n += (b & 127) * mul;
      mul *= 128;
    } while (b & 128);
    return n;
  };
  const take = (len) => {
    if (i + len > bytes.length) throw bad();
    const part = bytes.subarray(i, i + len);
    i += len;
    return part;
  };
  while (i < bytes.length) {
    const key = varint();
    const number = Math.floor(key / 8), wire = key % 8;
    if (number < 1) throw bad();
    if (wire === 0) out.push({ number, wire, value: varint() });
    else if (wire === 1) out.push({ number, wire, bytes: take(8) });
    else if (wire === 2) out.push({ number, wire, bytes: take(varint()) });
    else if (wire === 5) out.push({ number, wire, bytes: take(4) });
    else throw bad();
  }
  return out;
}

const first = (list, number, wire) => list.find((f) => f.number === number && f.wire === wire);
const float32 = (b) => new DataView(b.buffer, b.byteOffset, 4).getFloat32(0, true);

// google.protobuf.Timestamp → 초. 없거나 이상하면 null
function seconds(f) {
  if (!f) return null;
  const s = first(fields(f.bytes), 1, 0)?.value;
  return Number.isSafeInteger(s) && s > 86400 && s < 253402300800 ? s : null;
}

/**
 * GetUsageInfo 응답에서 한도 줄을 꺼내요.
 * 응답: 3번 필드(반복) = 한도 그룹 { 1: 종류(1=5시간, 2=주간), 2(반복): 줄 { 1: 초기화 시각, 2: 사용률(0~1), 3: 제목 } }
 * protobuf는 0을 보내지 않아서, 사용률이 빠진 줄은 0%예요.
 */
export function usageRows(bytes) {
  const rows = [];
  for (const group of fields(bytes).filter((f) => f.number === 3 && f.wire === 2).slice(0, 16)) {
    const gf = fields(group.bytes);
    const type = first(gf, 1, 0)?.value ?? null;
    for (const row of gf.filter((f) => f.number === 2 && f.wire === 2).slice(0, 32)) {
      const rf = fields(row.bytes);
      const pct = first(rf, 2, 5);
      const used = pct ? float32(pct.bytes) : 0;
      if (!Number.isFinite(used) || used < 0 || used > 1.0001) throw bad();
      const title = first(rf, 3, 2);
      rows.push({ type, label: title ? utf8.decode(title.bytes).slice(0, 80) : "", used, resets_at: seconds(first(rf, 1, 2)) });
    }
  }
  return rows;
}

const WINDOWS = { five: { id: "GXU_FIVE_HOURLY", label: "5시간" }, week: { id: "GXU_WEEKLY", label: "주간" } };

function cadenceOf(row, now) {
  if (row.type === 1) return "five";
  if (row.type === 2) return "week";
  if (/week|주간/i.test(row.label)) return "week";
  if (/current|hour|시간|현재/i.test(row.label)) return "five";
  if (row.resets_at) return row.resets_at - now <= 6 * 3600 ? "five" : "week";
  return null;
}

/** 한도 줄을 5시간·주간 한도로 바꿔요. 같은 종류가 여럿이면 가장 많이 쓴 쪽을 보여줘요. */
export function windowsFromRows(rows, now = Math.floor(Date.now() / 1000)) {
  const best = {};
  for (const row of rows) {
    const c = cadenceOf(row, now);
    if (c && (!best[c] || row.used > best[c].used)) best[c] = row;
  }
  return ["five", "week"].filter((c) => best[c]).map((c) => ({
    ...WINDOWS[c],
    used_percent: Math.min(100, Math.round(best[c].used * 1000) / 10),
    resets_at: best[c].resets_at,
  }));
}

/** 오류 응답(google.rpc.Status)에서 메시지를 꺼내요. */
export function rpcErrorMessage(bytes) {
  try {
    const f = fields(bytes);
    const message = first(f, 2, 2);
    return message ? utf8.decode(message.bytes).slice(0, 300) : "";
  } catch {
    return "";
  }
}


// Gemini 앱(구독) 5시간·주간 한도 조회. Gemini API/CLI 한도와는 별개예요.
// Gemini 데스크톱 앱과 같은 Google 로그인(코드 붙여넣기)과 앱이 쓰는 사용량 조회를 Cloudflare가 직접 불러요.
//
// 주의: Google의 공식 공개 API가 아니라 Gemini 앱인 것처럼 조회하는 방식이에요. 읽기 전용이지만
// Google이 약관 위반으로 볼 수 있고, 이 로그인 토큰은 Gemini 말고도 여러 Google 권한을 받을 수 있어요.
import { tokenStore } from "./tokens.js";
import { AuthExpiredError, pkce, randomToken, request } from "./util.js";
import { LOGIN_SCOPE, SCOPE_SETS, TOKEN_URL, oauthClient, parsePasted, rpcErrorMessage, scopeLevel, usageRows, windowsFromRows } from "./gemini-protocol.js";

export { isConfigured, refreshTokens } from "./gemini-protocol.js";

const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/auth";
// 앱처럼 내 컴퓨터(localhost)로 돌아오는 주소예요. 휴대폰에서는 '연결할 수 없음' 화면이 뜨는데,
// 그 화면의 주소에 코드가 들어 있어서 주소를 복사해 붙여넣으면 돼요.
const REDIRECT_URI = "http://localhost:8085";
const USAGE_URL = "https://robinfrontend-pa.googleapis.com/$rpc/assistant.mobile.robin.RobinService/GetUsageInfo";
// 로그인 중인 요청(PKCE 값). KV는 지역마다 늦게 반영될 수 있어서 저장소(Durable Object)에 둬요.
const PENDING_KEY = "gemini:pending";
const PENDING_TTL = 900;
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";

export async function startLogin(env) {
  const client = oauthClient(env);
  const { verifier, challenge } = await pkce();
  const state = randomToken(24);
  await tokenStore(env).setState(PENDING_KEY, { verifier, state, exp: Math.floor(Date.now() / 1000) + PENDING_TTL });
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: client.id,
    redirect_uri: REDIRECT_URI,
    response_type: "code",
    scope: LOGIN_SCOPE,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
    // 다시 연결할 때도 refresh token을 받도록 동의 화면을 항상 띄워요.
    access_type: "offline",
    prompt: "consent",
  }).toString();
  return { url: url.toString() };
}

export async function finishLogin(env, pasted) {
  const store = tokenStore(env);
  const saved = await store.getOne(PENDING_KEY);
  const pending = saved && saved.exp > Date.now() / 1000 ? saved : null;
  if (!pending) throw new Error("로그인 시간이 지났어요. 'Google 로그인 열기'부터 다시 해주세요.");
  const { code, state, error } = parsePasted(pasted);
  if (error) throw new Error(`Google 로그인이 취소됐어요 (${error.slice(0, 40)}). 'Google 로그인 열기'부터 다시 해주세요.`);
  if (!code) throw new Error("로그인 후 열린 주소(http://localhost…)를 붙여넣어 주세요.");
  if (state && state !== pending.state) throw new Error("주소가 가장 최근 로그인 요청과 맞지 않아요. 'Google 로그인 열기'부터 다시 해주세요.");

  const client = oauthClient(env);
  const res = await request(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: client.id,
      client_secret: client.secret,
      redirect_uri: REDIRECT_URI,
      code_verifier: pending.verifier,
    }),
  });
  if (!res.ok) {
    // 오류 응답의 이름·설명만 보여줘요. (토큰 오류 설명은 "Bad Request" 같은 짧은 문구예요)
    const data = await res.json().catch(() => ({}));
    const name = typeof data?.error === "string" ? " " + data.error.slice(0, 40) : "";
    const why = typeof data?.error_description === "string" ? ` (${data.error_description.slice(0, 120)})` : "";
    throw new Error(`토큰 교환 실패: HTTP ${res.status}${name}${why}${hintFor(data?.error)}`);
  }
  const data = await res.json();
  if (!data.refresh_token) throw new Error("Google이 갱신용 토큰을 주지 않았어요. 'Google 로그인 열기'부터 다시 해주세요.");
  // 로그인 때 받은 토큰에는 갱신 권한만 있어서, 처음 조회할 때 사용량 조회 권한으로 바로 갱신하게 만료 상태로 저장해요.
  await store.put("gemini", { access_token: data.access_token, refresh_token: data.refresh_token, expires_at: 0, scope_level: 0 });
  await store.setState(PENDING_KEY, null);
}

function hintFor(error) {
  if (error === "invalid_client") return " — Cloudflare의 GEMINI_CLIENT_SECRET 값을 다시 확인해 주세요.";
  if (error === "invalid_grant") return " — 주소의 코드가 만료됐거나 이미 썼어요. '로그인 페이지 다시 열기'부터 다시 해 주세요.";
  return "";
}

// 연결을 끊을 때 Google에서도 토큰을 폐기해요. (이 토큰은 여러 Google 권한을 받을 수 있어서)
// 폐기에 실패해도 저장된 토큰은 지워요.
export async function disconnect(env) {
  const store = tokenStore(env);
  const saved = (await store.read("gemini").catch(() => null))?.refresh_token;
  if (saved) {
    await request(REVOKE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: saved }),
    }, 8000).catch(() => null);
  }
  await store.remove("gemini");
}

function ask(accessToken) {
  return request(USAGE_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/x-protobuf",
      Accept: "application/x-protobuf",
    },
    // GetUsageInfoRequest는 빈 메시지예요.
    body: new Uint8Array(0),
  });
}

async function errorText(res) {
  const bytes = new Uint8Array(await res.arrayBuffer().catch(() => new ArrayBuffer(0)));
  const type = res.headers.get("Content-Type") || "";
  if (type.includes("protobuf")) return rpcErrorMessage(bytes);
  const text = new TextDecoder().decode(bytes.subarray(0, 2000)).trim();
  return text.startsWith("<") ? "(HTML 응답)" : text.slice(0, 300);
}

export async function fetchUsage(env) {
  const store = tokenStore(env);
  let tokens = await store.fresh("gemini");
  if (!tokens) return null;

  let res = await ask(tokens.access_token);
  if (res.status === 401) {
    tokens = await store.fresh("gemini", { force: true, failedAccess: tokens.access_token });
    if (!tokens) return null;
    res = await ask(tokens.access_token);
  }
  // 권한이 모자라면 다음 단계 권한으로 갱신해서 다시 물어요. (찾은 단계는 토큰과 같이 저장돼요)
  while (res.status === 403 && scopeLevel(tokens) < SCOPE_SETS.length - 1) {
    const message = await errorText(res);
    if (!/scope/i.test(message)) throw new Error(`사용량 조회 거부: HTTP 403 ${message}`);
    await store.put("gemini", { ...tokens, scope_level: scopeLevel(tokens) + 1, expires_at: 0 });
    tokens = await store.fresh("gemini");
    if (!tokens) return null;
    res = await ask(tokens.access_token);
  }
  if (res.status === 401) throw new AuthExpiredError(`사용량 조회 거부: HTTP 401 ${await errorText(res)}`);
  if (!res.ok) throw new Error(`사용량 조회 실패: HTTP ${res.status} ${await errorText(res)}`);

  const rows = usageRows(new Uint8Array(await res.arrayBuffer()));
  const windows = windowsFromRows(rows);
  if (!windows.length) {
    const err = new Error("사용량 조회 실패: 응답에 한도 숫자가 없어요. 카드의 '원본 응답'을 열어 보여주세요.");
    // 원인을 찾을 수 있게 한도 줄만 남겨요. (토큰·계정 정보는 들어 있지 않아요)
    err.raw = { rows, scope_level: scopeLevel(tokens) };
    throw err;
  }
  return { windows };
}

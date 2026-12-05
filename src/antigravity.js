// Antigravity (Google AI Pro/Ultra) 한도 조회.
// Antigravity 공식 CLI와 같은 Google 로그인(코드 붙여넣기)과 Cloud Code의 비공개 사용량 엔드포인트를 써요.
//
// 주의: Antigravity 약관은 Antigravity가 발급한 OAuth 토큰을 공식 프로그램 밖에서 쓰는 것을 금지해요.
// 읽기 전용 조회만 하지만, 위반으로 보면 Antigravity 이용이 정지될 수 있어요. (Google 계정 전체는 아님)
import { tokenStore } from "./tokens.js";
import { AuthExpiredError, getJson, pkce, putJson, randomToken, readError, request } from "./util.js";
import { TOKEN_URL, availableModelWindows, oauthClient, parsePasted, quotaWindows, sortWindows, summaryWindows, tokensFromResponse } from "./antigravity-protocol.js";

export { isConfigured, normalize, parsePasted, refreshTokens } from "./antigravity-protocol.js";

const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
// 로그인이 끝나면 이 페이지가 코드를 보여줘요. 휴대폰에서도 복사해서 붙여넣으면 돼요.
const REDIRECT_URI = "https://antigravity.google/oauth-callback";
const SCOPES = [
  "https://www.googleapis.com/auth/cloud-platform",
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/aicode",
];
const LOAD_URL = "https://cloudcode-pa.googleapis.com/v1internal:loadCodeAssist";
const SUMMARY_URL = "https://daily-cloudcode-pa.googleapis.com/v1internal:retrieveUserQuotaSummary";
const QUOTA_URL = "https://cloudcode-pa.googleapis.com/v1internal:retrieveUserQuota";
const MODELS_URL = "https://cloudcode-pa.googleapis.com/v1internal:fetchAvailableModels";
// 사용량 엔드포인트는 Antigravity Hub 형식의 User-Agent에만 전체 한도를 알려줘요.
const USER_AGENT = "antigravity/hub/2.9.1 darwin/arm64";
// Hub 버전에 따라 Gemini 그룹을 빼고 보내는 경우가 있어서, Gemini가 없으면 최신 Hub 형식으로 한 번 더 물어봐요.
const NEW_USER_AGENT = "antigravity/hub/2.24.0 (aidev_client; os_type=darwin; arch=arm64; cl=1000335682)";
const METADATA = { ideType: "ANTIGRAVITY", platform: "PLATFORM_UNSPECIFIED", pluginType: "GEMINI" };
const PENDING_KEY = "antigravity:pending";

export async function startLogin(env) {
  const { verifier, challenge } = await pkce();
  const state = randomToken(24);
  await putJson(env.KV, PENDING_KEY, { verifier, state }, { expirationTtl: 900 });
  const client = oauthClient(env);
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: client.id,
    redirect_uri: REDIRECT_URI,
    response_type: "code",
    scope: SCOPES.join(" "),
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
  const pending = await getJson(env.KV, PENDING_KEY);
  if (!pending) throw new Error("로그인 시간이 지났어요. 'Google 로그인 열기'부터 다시 해주세요.");
  const { code, state } = parsePasted(pasted);
  if (!code) throw new Error("코드를 붙여넣어 주세요.");
  if (state && state !== pending.state) throw new Error("코드가 가장 최근 로그인 요청과 맞지 않아요. 'Google 로그인 열기'부터 다시 해주세요.");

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
  if (!res.ok) throw new Error(`토큰 교환 실패: ${await readError(res)}`);
  const tokens = tokensFromResponse(await res.json());
  if (!tokens.refresh_token) throw new Error("Google이 갱신용 토큰을 주지 않았어요. 'Google 로그인 열기'부터 다시 해주세요.");
  await tokenStore(env).put("antigravity", tokens);
  await env.KV.delete(PENDING_KEY);
}

export async function disconnect(env) {
  await tokenStore(env).remove("antigravity");
}

function post(url, accessToken, body, userAgent = USER_AGENT) {
  return request(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "User-Agent": userAgent,
      Accept: "application/json",
    },
    body: JSON.stringify(body),
  });
}

export async function fetchUsage(env) {
  const store = tokenStore(env);
  let tokens = await store.fresh("antigravity");
  if (!tokens) return null;

  let res = await post(LOAD_URL, tokens.access_token, { metadata: METADATA });
  if (res.status === 401) {
    tokens = await store.fresh("antigravity", { force: true, failedAccess: tokens.access_token });
    if (!tokens) return null;
    res = await post(LOAD_URL, tokens.access_token, { metadata: METADATA });
  }
  if (res.status === 401) throw new AuthExpiredError(`사용량 조회 거부: ${await readError(res)}`);
  if (!res.ok) throw new Error(`계정 확인 실패: ${await readError(res)}`);
  const account = await res.json();
  const project = projectOf(account);
  // 이 로그인 방식(클라이언트)을 계정이 받아주지 않으면 사용량이 모두 100%인 가짜 값이 와요. 그 전에 멈춰요.
  if (!project && !account.currentTier && (account.ineligibleTiers || []).some((t) => t?.reasonCode === "GOOGLE_TOS_NOT_SUPPORTED_BY_CLIENT")) {
    throw new Error("이 Google 계정이 이 로그인 방식을 받아주지 않아요 (GOOGLE_TOS_NOT_SUPPORTED_BY_CLIENT)");
  }

  // 사용량 요약 → 모델별 한도 → 사용 가능한 모델 순서로 물어봐요. 계정·요금제마다 숫자를 주는 곳이 달라요.
  const body = project ? { project } : {};
  const raw = { account: { project_found: !!project, plan: planOf(account) ?? null,
    ineligible: (account.ineligibleTiers || []).map((t) => t?.reasonCode).filter(Boolean) } };
  const ask = async (name, url, userAgent) => {
    const r = await post(url, tokens.access_token, body, userAgent);
    if (r.status === 401) throw new AuthExpiredError(`사용량 조회 거부: ${await readError(r)}`);
    raw[name] = r.ok ? await r.json().catch(() => "(JSON 아님)") : (await readError(r)).slice(0, 300);
    return r.ok ? raw[name] : null;
  };
  const hasGemini = (list) => list.some((w) => w.label.startsWith("Gemini "));
  let windows = summaryWindows(await ask("summary", SUMMARY_URL));
  // Gemini 그룹이 빠져 있으면: 최신 Hub 형식으로 요약을 다시 → 모델별 한도 → 사용 가능한 모델 순서로 Gemini만 채워요.
  if (!hasGemini(windows)) {
    const retry = summaryWindows(await ask("summary_new_hub", SUMMARY_URL, NEW_USER_AGENT));
    if (hasGemini(retry)) windows = retry;
  }
  for (const [name, url, parse] of [["quota", QUOTA_URL, quotaWindows], ["models", MODELS_URL, availableModelWindows]]) {
    if (hasGemini(windows) && windows.length) break;
    const found = parse(await ask(name, url));
    const extra = windows.length ? found.filter((w) => w.label.startsWith("Gemini ")) : found;
    windows = [...windows, ...extra];
  }
  windows = sortWindows(windows);
  if (!windows.length) {
    const err = new Error("사용량 조회 실패: 응답에 한도 숫자가 없어요. 카드의 '원본 응답'을 열어 보여주세요.");
    // 원인을 찾을 수 있게 받은 응답을 남겨요. (토큰·이메일은 들어 있지 않아요)
    err.raw = raw;
    throw err;
  }
  return { windows, raw, plan: planOf(account) };
}

function projectOf(account) {
  const p = account?.cloudaicompanionProject;
  if (typeof p === "string") return p.trim() || null;
  return (p?.id || p?.projectId || "").trim() || null;
}

function planOf(account) {
  const name = account?.paidTier?.name || account?.currentTier?.name;
  return typeof name === "string" && name.trim() ? name.trim() : undefined;
}


// Antigravity (Google AI Pro/Ultra) 한도 조회.
// Antigravity 공식 CLI와 같은 Google 로그인(코드 붙여넣기)과 Cloud Code의 비공개 사용량 엔드포인트를 써요.
//
// 주의: Antigravity 약관은 Antigravity가 발급한 OAuth 토큰을 공식 프로그램 밖에서 쓰는 것을 금지해요.
// 읽기 전용 조회만 하지만, 위반으로 보면 Antigravity 이용이 정지될 수 있어요. (Google 계정 전체는 아님)
import { tokenStore } from "./tokens.js";
import { AuthExpiredError, getJson, pkce, putJson, randomToken, readError, request } from "./util.js";
import {
  TOKEN_URL, availableModelWindows, modelResetTimes, oauthClient, parsePasted, quotaWindows, sortWindows, summaryWindows, tokensFromResponse,
} from "./antigravity-protocol.js";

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
const QUOTA_URL = "https://cloudcode-pa.googleapis.com/v1internal:retrieveUserQuota";
// 사용량 요약은 계정·버전에 따라 daily와 prod 중 한쪽만 Gemini 그룹을 주는 경우가 있어서 둘 다 시도해요.
const HOSTS = ["https://daily-cloudcode-pa.googleapis.com", "https://cloudcode-pa.googleapis.com"];
// 사용량 엔드포인트는 Antigravity Hub 형식의 User-Agent에만 전체 한도를 알려주고,
// 2.23.0보다 낮은 버전에는 새 모델(Gemini 그룹)을 빼고 알려줘요.
const hubAgent = (version, cl) => `antigravity/hub/${version} (aidev_client; os_type=darwin; arch=arm64${cl ? `; cl=${cl}` : ""})`;
// 빌드 번호(cl)까지 확인된 Hub 버전들 (새 것부터). 새 버전의 빌드 번호를 알게 되면 맨 앞에 추가해요.
// 출처: router-for-me/CLIProxyAPI internal/misc/antigravity_version.go
const KNOWN_HUB = [["2.37.0", "1033035865"], ["2.24.0", "1000335682"]];
// 공식 Hub 업데이트 정보. 더 새 버전이 나오면 빌드 번호 없이 그 버전으로도 시도해요. (6시간마다 확인)
const MANIFEST_URL = "https://antigravity-hub-auto-updater-974169037036.us-central1.run.app/manifest/latest-arm64-mac.yml";
const HUB_KEY = "antigravity:hub";
const HUB_CHECK = 6 * 3600;
// Gemini 그룹까지 받은 주소·버전 조합을 기억해서, 다음부터는 그것부터 한 번만 물어봐요.
const ROUTE_KEY = "antigravity:route";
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

function post(url, accessToken, body, userAgent = hubAgent(...KNOWN_HUB[0])) {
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

  const body = project ? { project } : {};
  const raw = { account: { project_found: !!project, plan: planOf(account) ?? null,
    ineligible: (account.ineligibleTiers || []).map((t) => t?.reasonCode).filter(Boolean) }, tries: [] };
  const ask = async (url, userAgent) => {
    const r = await post(url, tokens.access_token, body, userAgent);
    if (r.status === 401) throw new AuthExpiredError(`사용량 조회 거부: ${await readError(r)}`);
    return r.ok ? await r.json().catch(() => "(JSON 아님)") : (await readError(r)).slice(0, 300);
  };
  const hasGemini = (list) => list.some((w) => w.label.startsWith("Gemini "));

  // 1) 사용량 요약: 기억한 조합 → (확인된 최신 Hub, 공식 최신 Hub, 이전 Hub) × (daily, prod) 순서로, Gemini가 나올 때까지.
  const saved = await store.getOne(ROUTE_KEY);
  const routes = [];
  const addRoute = (host, ua) => { if (host && ua && !routes.some((r) => r.host === host && r.ua === ua)) routes.push({ host, ua }); };
  if (saved) addRoute(saved.host, saved.ua);
  for (const ua of await hubAgents(store)) for (const host of HOSTS) addRoute(host, ua);
  let best = null;
  for (const route of routes) {
    const reply = await ask(`${route.host}/v1internal:retrieveUserQuotaSummary`, route.ua);
    const found = summaryWindows(reply);
    raw.tries.push({ host: route.host.replace("https://", ""), ua: route.ua, groups: groupNames(reply) });
    if (!best || found.length > best.windows.length || (hasGemini(found) && !hasGemini(best.windows))) best = { route, windows: found, reply };
    if (hasGemini(found)) break;
  }
  raw.summary = best.reply;
  if (hasGemini(best.windows) && (saved?.host !== best.route.host || saved?.ua !== best.route.ua)) {
    await store.setState(ROUTE_KEY, best.route);
  }
  let windows = best.windows;
  const { host, ua } = best.route;

  // 2) 그래도 Gemini가 없으면 모델별 한도에서 Gemini만 채워요.
  let models;
  const getModels = async () => (models ??= raw.models = await ask(`${host}/v1internal:fetchAvailableModels`, ua));
  if (!hasGemini(windows)) {
    raw.quota = await ask(QUOTA_URL, ua);
    for (const found of [quotaWindows(raw.quota), availableModelWindows(await getModels())]) {
      if (hasGemini(windows) && windows.length) break;
      windows = [...windows, ...(windows.length ? found.filter((w) => w.label.startsWith("Gemini ")) : found)];
    }
  }

  // 3) 요약에 초기화 시각이 없는 5시간 한도는 모델별 한도의 초기화 시각으로 채워요. (주간은 알 수 없어요)
  if (windows.some((w) => !w.resets_at && w.label.endsWith(" 5시간"))) {
    const resets = modelResetTimes(await getModels());
    windows = windows.map((w) => (!w.resets_at && w.label.endsWith(" 5시간") && resets[w.label.split(" ")[0]]
      ? { ...w, resets_at: resets[w.label.split(" ")[0]] } : w));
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

function groupNames(reply) {
  const groups = reply?.response?.groups ?? reply?.groups;
  return Array.isArray(groups) ? groups.map((g) => g?.displayName || "?") : String(reply).slice(0, 120);
}

/** 시도할 Hub User-Agent들. 공식 최신 버전이 확인된 버전보다 새로우면 그것도 넣어요. */
async function hubAgents(store) {
  const [known, older] = KNOWN_HUB;
  const list = [hubAgent(...known)];
  const latest = await latestHubVersion(store);
  if (latest && newerVersion(latest, known[0])) list.push(hubAgent(latest));
  list.push(hubAgent(...older));
  return list;
}

async function latestHubVersion(store) {
  const now = Math.floor(Date.now() / 1000);
  const saved = await store.getOne(HUB_KEY);
  if (saved && now - saved.checked_at < HUB_CHECK) return saved.version;
  let version = saved?.version || null;
  try {
    const res = await request(MANIFEST_URL, {}, 10000);
    const m = res.ok ? (await res.text()).match(/^version:\s*(\d+\.\d+\.\d+)\s*$/m) : null;
    if (m) version = m[1];
  } catch {}
  // 실패해도 6시간 동안은 다시 묻지 않아요.
  await store.setState(HUB_KEY, { version, checked_at: now });
  return version;
}

function newerVersion(a, b) {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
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


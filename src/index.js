import * as claude from "./claude.js";
import * as codex from "./codex.js";
import * as grok from "./grok.js";
import * as antigravity from "./antigravity.js";
import { validateUsage as validateGeminiUsage, ERROR_MESSAGES as GEMINI_ERRORS, PHONE_ERROR_MESSAGES as GEMINI_PHONE_ERRORS, usageFromPhone as geminiFromPhone } from "./gemini.js";
import { validateUsage as validateMuseUsage, ERROR_MESSAGES as MUSE_ERRORS } from "./muse.js";
import { ICON_SVG, renderPage } from "./page.js";
import { widgetScript } from "./widget.js";
import { tokenStore } from "./tokens.js";
import { RELAY_SERVICES, SECRET_SERVICES, SERVICE_IDS, TOKEN_SERVICES, idsWithLogin, service } from "./services.js";
import { AuthExpiredError, randomToken } from "./util.js";

// 토큰 저장소 Durable Object (wrangler.toml의 TOKENS 바인딩)
export { TokenStore } from "./tokens.js";

// 로그인 토큰이 있는 서비스의 로그인·조회 코드 (이름은 services.js의 TOKEN_SERVICES와 같아요)
const PROVIDERS = { claude, codex, grok, antigravity };
// 붙여넣기로 로그인하는 서비스 (로그인 페이지에 코드가 나와요)
const PASTE_LOGIN = idsWithLogin("paste");
const LOGIN_PAGE = new RegExp(`^/(${PASTE_LOGIN.join("|")})/login$`);
const PROVIDER_API = new RegExp(`^/api/(${TOKEN_SERVICES.join("|")})/(start|finish|poll|disconnect)$`);
// GitHub Secret의 쿠키로 GitHub Actions가 조회하는 서비스: 중계 결과 검증과 오류 문구
const SECRET_RELAY = { gemini: { validate: validateGeminiUsage, errors: GEMINI_ERRORS }, muse: { validate: validateMuseUsage, errors: MUSE_ERRORS } };
const SECRET_RELAY_PATH = new RegExp(`^/relay/(${SECRET_SERVICES.join("|")})/usage$`);
const SESSION_COOKIE = "uc_session";
const SESSION_TTL = 60 * 60 * 24 * 30;

// 갱신 간격(초). 서비스 쪽에 너무 자주 묻지 않도록 정한 값이에요.
const WIDGET_MAX_AGE = 600; // 위젯이 다시 그려질 때 Claude·Grok·Antigravity 값이 이보다 오래됐으면 새로 조회
const RELAY_MAX_AGE = 900; // Codex·Gemini·Muse 값이 이보다 오래됐으면 GitHub Actions 중계를 요청
const RELAY_MIN_GAP = 180; // 중계 요청 사이의 최소 간격
const LOGIN_TOKEN_KEY = "claudelogin";
const LOGIN_TOKEN_TTL = 1800;

// 화면 HTML과 manifest는 요청마다 바뀌지 않아서 한 번만 만들어 둬요. (무료 플랜 CPU 시간 절약)
const PAGES = {
  setup: renderPage({ setupMissing: true }),
  login: renderPage({ authed: false }),
  dashboard: renderPage({ authed: true }),
};
const MANIFEST = JSON.stringify({
  name: "AI 사용량",
  short_name: "사용량",
  start_url: "/",
  display: "standalone",
  background_color: "#111113",
  theme_color: "#111113",
  icons: [
    {
      src: "data:image/svg+xml," + encodeURIComponent(ICON_SVG),
      sizes: "any",
      type: "image/svg+xml",
    },
  ],
});

export default {
  async fetch(request, env, ctx) {
    try {
      return await handle(request, env, ctx);
    } catch (err) {
      return json({ error: err.message || String(err) }, 500);
    }
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(snapshot(env).then((snap) => Promise.all([refreshAll(env, snap), refreshRelayIfStale(env, false, snap)])));
  },
};

async function handle(request, env, ctx) {
  const url = new URL(request.url);
  const { pathname } = url;

  if (!env.DASHBOARD_PASSWORD) {
    return html(PAGES.setup);
  }

  if (pathname === "/api/login" && request.method === "POST") {
    return login(request, env);
  }

  // 로그인 쿠키가 필요 없는 경로는 세션 확인(KV 읽기) 전에 처리해요.
  if (pathname === "/manifest.webmanifest") return manifest();
  if (pathname.startsWith("/relay/")) return relay(request, env, pathname);
  if (pathname === "/api/widget" && request.method === "GET") return widgetData(env, url);
  if (pathname === "/api/widget/gemini" && request.method === "POST") return widgetGemini(request, env, url);

  const authed = await isAuthed(request, env);

  if (pathname === "/" || pathname === "/index.html") {
    return html(authed ? PAGES.dashboard : PAGES.login);
  }
  // 예전의 Grok 전용 화면 주소. 이제 대시보드 카드에서 연결해요.
  if (pathname === "/grok") return Response.redirect(new URL("/", url), 302);

  // 로그인 페이지로 바로 보내는 링크. 비동기 처리 없이 열 수 있어서 휴대폰 팝업 차단에 걸리지 않아요.
  // 홈 화면 앱에서 연 링크는 Safari로 넘어가 쿠키가 없을 수 있어서, 1회용 토큰(t)도 받아요.
  const loginRoute = pathname.match(LOGIN_PAGE);
  if (loginRoute && request.method === "GET") {
    const t = url.searchParams.get("t");
    const saved = t ? await stateGet(env, LOGIN_TOKEN_KEY) : null;
    const viaToken = !!saved && saved.exp > now() && (await safeEqual(t, saved.t));
    if (!authed && !viaToken) return Response.redirect(new URL("/", url), 302);
    if (viaToken) await stateSet(env, LOGIN_TOKEN_KEY, null);
    const { url: target } = await PROVIDERS[loginRoute[1]].startLogin(env);
    return new Response(null, { status: 302, headers: { Location: target, "Cache-Control": "no-store" } });
  }

  if (!authed) return json({ error: "unauthorized" }, 401);
  if (request.method === "POST" && request.headers.get("Content-Type")?.includes("application/json") !== true) {
    return json({ error: "JSON 요청만 허용돼요." }, 415);
  }

  if (pathname === "/api/logout" && request.method === "POST") return logout(request, env);

  if (pathname === "/api/usage" && request.method === "GET") {
    let dispatch, out;
    if (url.searchParams.get("refresh") === "1") {
      const snap = await snapshot(env);
      [, dispatch] = await Promise.all([refreshAll(env, snap), dispatchRelay(env, snap)]);
      out = await readAll(env);
    } else {
      // 중계 요청은 사용량을 바꾸지 않아서, 처음 읽은 값을 그대로 화면에 써요.
      const snap = await snapshot(env);
      dispatch = await refreshRelayIfStale(env, false, snap);
      out = await overviewFrom(env, snap);
    }
    if (dispatch) out.codex.dispatch = dispatch;
    for (const id of SECRET_SERVICES) if (dispatch && out[id].connected) out[id].dispatch = dispatch;
    return json(out);
  }

  // 대시보드·위젯에 보여줄 서비스 고르기 (구독을 잠시 쉬는 서비스를 숨겨요)
  if (pathname === "/api/settings" && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    const hasHidden = Array.isArray(body.hidden), hasOrder = Array.isArray(body.order);
    if (!hasHidden && !hasOrder) return json({ error: "잘못된 요청" }, 400);
    const out = {};
    if (hasHidden) await stateSet(env, HIDDEN_KEY, (out.hidden = cleanHidden(body.hidden)));
    if (hasOrder) await stateSet(env, ORDER_KEY, (out.order = cleanOrder(body.order)));
    return json(out);
  }

  if (pathname === "/api/claude/diag" && request.method === "GET") {
    const [results, history] = await Promise.all([claude.diagnose(), tokenStore(env).history()]);
    // history: 토큰 갱신·거부 기록 (토큰 값은 들어 있지 않아요)
    return json({ checked_at: new Date().toISOString(), results, history });
  }

  if (pathname === "/api/widget/key" && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    return json({ key: await widgetKey(env, !!body.rotate) });
  }
  if (pathname === "/widget.js" && request.method === "GET") {
    const key = await widgetKey(env, false);
    return new Response(widgetScript(url.origin, key), {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  const m = pathname.match(PROVIDER_API);
  if (m && request.method === "POST") {
    const [, name, action] = m;
    const p = PROVIDERS[name];
    const body = await request.json().catch(() => ({}));
    if (action === "start") return json(await p.startLogin(env));
    if (action === "finish" && PASTE_LOGIN.includes(name)) {
      await p.finishLogin(env, body.code);
      ctx.waitUntil(refreshOne(env, name));
      return json({ ok: true });
    }
    if (action === "poll" && service(name).login === "device") {
      const r = await p.pollLogin(env);
      if (!r.pending && !r.error) {
        // Grok은 저장소(grokLogin)가 로그인하면서 이미 지웠어요.
        if (name !== "grok") await stateSet(env, `usage:${name}`, null);
        if (name === "grok") await refreshOne(env, name);
        else ctx.waitUntil(refreshOne(env, name));
      }
      return json(r);
    }
    if (action === "disconnect") {
      await p.disconnect(env);
      if (name !== "grok") await stateSet(env, `usage:${name}`, null);
      return json({ ok: true });
    }
  }

  return json({ error: "not found" }, 404);
}

// chatgpt.com이 Cloudflare Worker에서 오는 요청을 막아서, RELAY_SECRET이 있으면
// Codex 조회는 GitHub Actions(scripts/codex-relay.mjs)가 대신 해요.
function usesRelay(env, name) {
  return !!service(name)?.relay && !!env.RELAY_SECRET;
}

async function refreshOne(env, name) {
  if (usesRelay(env, name)) return;
  const p = PROVIDERS[name];
  let entry;
  try {
    const usage = await p.fetchUsage(env);
    if (!usage) {
      await stateSet(env, `usage:${name}`, null);
      return;
    }
    entry = { ok: true, fetched_at: now(), ...usage };
  } catch (err) {
    // 이전 값은 실패했을 때만 필요해서, 성공하면 읽지 않아요.
    const prev = await stateGet(env, `usage:${name}`);
    entry = {
      ...(prev || {}),
      ok: false,
      error: err.message || String(err),
      needs_reconnect: err instanceof AuthExpiredError,
      error_at: now(),
    };
    // 응답 형식을 해석하지 못했을 때는 받은 응답을 남겨서 '원본 응답'에서 볼 수 있게 해요.
    if (err.raw) entry.raw = err.raw;
  }
  await stateSet(env, `usage:${name}`, entry);
}

// 숨긴 서비스는 조회하지 않아요. (구독을 쉬는 동안 불필요한 요청·오류를 만들지 않게)
async function refreshAll(env, snap) {
  const hidden = hiddenOf(snap);
  await Promise.all(Object.keys(PROVIDERS).filter((n) => !hidden.has(n)).map((n) => refreshOne(env, n)));
}

// ---- 보여줄 서비스 ----
const HIDDEN_KEY = "settings:hidden";
const ORDER_KEY = "settings:order";
const SERVICES = SERVICE_IDS;

function cleanHidden(list) {
  return SERVICES.filter((name) => Array.isArray(list) && list.includes(name));
}

// 사용자가 정한 순서. 모르는 이름·중복은 빼고, 빠진 서비스는 기본 순서대로 뒤에 붙여요.
function cleanOrder(list) {
  const picked = Array.isArray(list) ? list.filter((name, i) => SERVICES.includes(name) && list.indexOf(name) === i) : [];
  return [...picked, ...SERVICES.filter((name) => !picked.includes(name))];
}

function hiddenOf(snap) {
  return new Set(cleanHidden(snap?.[HIDDEN_KEY]));
}

// 대시보드·위젯·중계 요청이 쓰는 값을 저장소에 한 번만 물어서 가져와요.
// 결과: { connected: { claude, codex }, "usage:claude": …, "usage:codex": …, … }
const SNAPSHOT_KEYS = [...SERVICE_IDS.map((id) => `usage:${id}`), "dispatch:codex", LOGIN_TOKEN_KEY, "settings:hidden", "settings:order"];

async function snapshot(env) {
  const { connected, state } = await tokenStore(env).overview(SNAPSHOT_KEYS);
  return { connected, ...state };
}

async function readAll(env, opts) {
  return overviewFrom(env, await snapshot(env), opts);
}

// 결과는 항상 같은 순서(claude → codex → gemini)로 담아요.
async function overviewFrom(env, snap, { skipLoginToken = false } = {}) {
  const out = {};
  for (const name of Object.keys(PROVIDERS)) {
    const relayMode = usesRelay(env, name);
    let usage = snap[`usage:${name}`];
    // 중계 모드에선 Worker가 직접 조회하던 시절의 오래된 결과는 보여주지 않아요.
    if (relayMode && usage && usage.via !== "relay") usage = null;
    out[name] = { connected: snap.connected[name], usage, relay: relayMode };
  }
  for (const id of SECRET_SERVICES) {
    const usage = snap[`usage:${id}`];
    out[id] = { connected: usage?.configured === true, usage, relay: true };
  }
  // Antigravity는 Cloudflare Secret(로그인 클라이언트 값)이 있어야 연결할 수 있어요.
  out.antigravity.configured = antigravity.isConfigured(env);
  // 로그인 링크에 붙는 1회용 토큰은 Claude·Antigravity가 같이 써요. (하나를 쓰면 다음 조회 때 새로 만들어요)
  const needLogin = skipLoginToken ? [] : PASTE_LOGIN.filter((name) => out[name].configured !== false && (!out[name].connected || out[name].usage?.needs_reconnect));
  if (needLogin.length) {
    const t = await claudeLoginToken(env, snap[LOGIN_TOKEN_KEY]);
    for (const name of needLogin) out[name].login_url = `/${name}/login?t=${t}`;
  }
  out.hidden = [...hiddenOf(snap)];
  out.order = cleanOrder(snap[ORDER_KEY]);
  out.now = now();
  return out;
}

// Claude 로그인 링크에 붙는 1회용 토큰이에요.
// 대시보드가 상태를 주기적으로 확인해도 쓰기가 늘지 않게, 유효 시간이 10분 넘게 남은 토큰은 다시 써요.
async function claudeLoginToken(env, saved) {
  if (saved && saved.exp - now() > 600) return saved.t;
  const t = randomToken(24);
  await stateSet(env, LOGIN_TOKEN_KEY, { t, exp: now() + LOGIN_TOKEN_TTL });
  return t;
}

// ---- 새로고침 시 Codex·Gemini·Muse 중계 즉시 실행 ----

// GITHUB_TOKEN(이 레포의 Actions 쓰기 권한만 있는 토큰)이 있으면 워크플로를 바로 실행해요.
// 연타로 워크플로가 겹치지 않게 3분에 한 번까지만 실행해요.
async function dispatchRelay(env, snap) {
  snap ??= await snapshot(env);
  const hidden = hiddenOf(snap);
  const wantCodex = snap.connected.codex && !hidden.has("codex");
  const wantSecret = SECRET_SERVICES.some((id) => snap[`usage:${id}`]?.configured && !fromPhone(snap[`usage:${id}`]) && !hidden.has(id));
  if (!env.RELAY_SECRET || (!wantCodex && !wantSecret)) return null;
  const token = (env.GITHUB_TOKEN || "").trim();
  if (!token) return { started: false, reason: "no_token" };
  const last = Number(snap["dispatch:codex"]) || 0;
  if (now() - last < RELAY_MIN_GAP) return { started: false, reason: "recent", at: last };

  // 레포 이름은 중계 워크플로가 처음 실행될 때 자동으로 저장돼요. 직접 정하고 싶으면 GITHUB_REPO 변수를 넣어요.
  const repo = env.GITHUB_REPO || (await env.KV.get("github:repo"));
  if (!repo) {
    return {
      started: false,
      reason: "error",
      error: "아직 레포 이름을 몰라요. GitHub → Actions → 'Codex·Gemini·Muse 사용량 중계' → Run workflow를 한 번 실행해 주세요.",
    };
  }
  const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/codex-usage.yml/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "usage-check",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ref: "main" }),
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (!res) return { started: false, reason: "error", error: "GitHub에 연결하지 못했어요. 저장된 사용량을 보여드려요." };
  if (res.status !== 204) {
    const hint =
      res.status === 401
        ? "GITHUB_TOKEN이 틀렸거나 만료됐어요."
        : res.status === 403 || res.status === 404
          ? "GITHUB_TOKEN에 이 레포의 Actions 쓰기 권한이 없어요."
          : (await res.text().catch(() => "")).slice(0, 200);
    return { started: false, reason: "error", error: `즉시 갱신 실패 (HTTP ${res.status}): ${hint}` };
  }
  await stateSet(env, "dispatch:codex", now());
  return { started: true, at: now() };
}

// 예약 작업·사이트·위젯이 동일한 서버 캐시의 신선도를 기준으로 중계를 요청해요.
async function refreshRelayIfStale(env, force = false, snap) {
  snap ??= await snapshot(env);
  const xu = snap["usage:codex"];
  const hidden = hiddenOf(snap);
  const staleCodex = snap.connected.codex && !hidden.has("codex") && usesRelay(env, "codex") && age(xu) >= RELAY_MAX_AGE;
  const staleSecret = SECRET_SERVICES.some((id) => {
    const u = snap[`usage:${id}`];
    return u?.configured && !fromPhone(u) && !hidden.has(id) && age(u) >= RELAY_MAX_AGE;
  });
  if (force || staleCodex || staleSecret) return dispatchRelay(env, snap);
  return null;
}

// 아이폰 위젯이 직접 조회해 올리는 값이면 GitHub 중계를 기다리거나 요청하지 않아요. (Gemini)
function fromPhone(u) {
  return u?.via === "phone";
}

// 마지막으로 조회(성공 또는 실패)한 뒤 지난 시간(초)
function age(u) {
  return now() - Math.max(u?.fetched_at || 0, u?.error_at || 0);
}

// ---- iOS 위젯 (Scriptable) ----

async function widgetKey(env, rotate) {
  let key = rotate ? null : await env.KV.get("widget:key");
  if (!key) {
    key = randomToken(24);
    await env.KV.put("widget:key", key);
  }
  return key;
}

async function widgetData(env, url) {
  const key = await env.KV.get("widget:key");
  const given = url.searchParams.get("key") || "";
  if (!key || !(await safeEqual(given, key))) return json({ error: "unauthorized" }, 401);

  // 위젯이 다시 그려질 때 오래된 값이면 새로 조회해요.
  // 너무 자주 조회하지 않게 Claude·Grok은 10분, Codex·Gemini는 15분 지난 경우에만 해요.
  // 위젯의 새로고침 버튼(force=1)은 이 간격을 무시해요. 중계 요청은 3분 제한이 따로 있어요.
  let relayRefreshing = false;
  let relayDispatch = null;
  let snap = await snapshot(env);
  if (url.searchParams.get("refresh") === "1") {
    const force = url.searchParams.get("force") === "1";
    const hidden = hiddenOf(snap);
    // Cloudflare가 직접 조회하는 서비스(중계가 아닌 것) 중 연결돼 있고, 켜져 있고, 오래된 것만 새로 조회해요.
    const direct = TOKEN_SERVICES.filter((id) => !service(id).relay && snap.connected[id] && !hidden.has(id)
      && (force || age(snap[`usage:${id}`]) >= WIDGET_MAX_AGE));
    const jobs = direct.map((id) => refreshOne(env, id));
    jobs.push(refreshRelayIfStale(env, force, snap).then((d) => { relayRefreshing = !!d?.started || d?.reason === "recent"; relayDispatch = d; }));
    await Promise.all(jobs);
    // 새로 조회했거나 중계 요청 시각이 바뀌었을 때만 다시 읽어요.
    if (direct.length || relayDispatch?.started) snap = await snapshot(env);
  }

  const all = await overviewFrom(env, snap, { skipLoginToken: true });
  const dispatchedAt = Number(snap["dispatch:codex"]) || 0;
  const pending = (p) => p.connected && now() - dispatchedAt < RELAY_MIN_GAP && dispatchedAt > Math.max(p.usage?.fetched_at || 0, p.usage?.error_at || 0);
  const pick = (p) => ({
    connected: p.connected,
    ok: p.usage?.ok ?? null,
    fetched_at: p.usage?.fetched_at ?? null,
    error_at: p.usage?.error_at ?? null,
    windows: (p.usage?.windows || []).map(({ label, used_percent, resets_at }) => ({ label, used_percent, resets_at })),
  });
  const services = {};
  for (const id of SERVICE_IDS) {
    services[id] = pick(all[id]);
    // 중계 서비스는 GitHub Actions가 조회 중인지와 중계 요청 결과도 알려줘요.
    if (id === "gemini") services[id].source = all[id].usage?.via || null;
    if (RELAY_SERVICES.includes(id) && !fromPhone(all[id].usage)) {
      services[id].refreshing = (relayRefreshing && all[id].connected) || pending(all[id]);
      services[id].dispatch = id === "codex" || all[id].connected ? relayDispatch : null;
    }
  }
  return json({
    ...services,
    hidden: all.hidden,
    order: all.order,
    now: all.now,
  });
}

// 아이폰 위젯이 Scriptable 브라우저 안에서 조회한 Gemini 사용량을 받아요. (위젯 키로 확인)
// Google 로그인 쿠키는 아이폰 밖으로 나오지 않고, 여기엔 사용률·초기화 시각 또는 정해진 오류 코드만 와요.
async function widgetGemini(request, env, url) {
  const key = await env.KV.get("widget:key");
  if (!key || !(await safeEqual(url.searchParams.get("key") || "", key))) return json({ error: "unauthorized" }, 401);
  const text = await request.text();
  if (text.length > 8192) return json({ error: "요청이 너무 커요." }, 413);
  let body;
  try { body = JSON.parse(text); } catch { return json({ error: "잘못된 요청" }, 400); }
  let entry;
  if (body?.ok === true) {
    let usage;
    try { usage = geminiFromPhone(body.pools); }
    catch (err) {
      // 풀은 왔지만 한도 값이 없으면 오류로 저장해요. 형식이 틀린 요청은 거절해요.
      if (err?.code !== "no_quota") return json({ error: "잘못된 사용량 형식" }, 400);
      body = { ok: false, code: "no_quota" };
    }
    if (usage) entry = { ...usage, configured: true, ok: true, via: "phone", fetched_at: now() };
  }
  if (!entry) {
    if (body?.ok !== false || typeof body.code !== "string" || !Object.hasOwn(GEMINI_PHONE_ERRORS, body.code)) return json({ error: "잘못된 요청" }, 400);
    const previous = await stateGet(env, "usage:gemini");
    // 오류 때는 마지막 성공값을 보존해요.
    entry = { ...(previous || {}), configured: true, ok: false, via: "phone", error: GEMINI_PHONE_ERRORS[body.code],
      needs_reconnect: body.code === "auth", error_at: now() };
  }
  await stateSet(env, "usage:gemini", entry);
  return json({ ok: true, gemini: {
    connected: true, ok: entry.ok, source: "phone",
    fetched_at: entry.fetched_at ?? null, error_at: entry.error_at ?? null,
    windows: (entry.windows || []).map(({ label, used_percent, resets_at }) => ({ label, used_percent, resets_at })),
  } });
}

// ---- GitHub Actions 중계 (Codex·Gemini·Muse) ----

async function relay(request, env, pathname) {
  if (!env.RELAY_SECRET) return json({ error: "RELAY_SECRET이 설정되지 않았어요." }, 404);
  const auth = request.headers.get("Authorization") || "";
  if (!(await safeEqual(auth.trim(), `Bearer ${env.RELAY_SECRET.trim()}`))) return json({ error: "unauthorized" }, 401);

  const secretMatch = pathname.match(SECRET_RELAY_PATH);
  if (secretMatch && request.method === "POST") {
    const id = secretMatch[1];
    const { validate, errors } = SECRET_RELAY[id];
    // 아이폰 위젯이 Gemini를 조회하기 시작하면 GitHub(쿠키 방식) 결과는 받지 않아요. 실패 메일도 보내지 않게 반복으로 알려요.
    if (fromPhone(await stateGet(env, `usage:${id}`))) {
      await request.body?.cancel();
      return json({ ok: true, repeat: true, ignored: true });
    }
    const text = await request.text();
    if (text.length > 8192) return json({ error: "요청이 너무 커요." }, 413);
    let body;
    try { body = JSON.parse(text); } catch { return json({ error: "잘못된 요청" }, 400); }
    let entry;
    let repeat = false;
    if (body?.ok === true) {
      let usage;
      try { usage = validate(body.data); } catch { return json({ error: "잘못된 사용량 형식" }, 400); }
      entry = { ...usage, configured: true, ok: true, via: "relay", fetched_at: now() };
    } else if (body?.ok === false && typeof body.code === "string" && Object.hasOwn(errors, body.code)) {
      const configured = body.code !== "not_configured";
      const previous = configured ? await stateGet(env, `usage:${id}`) : null;
      // 쿠키 삭제 시 이전 계정의 수치를 지워요. 오류 때는 마지막 성공값을 보존해요.
      entry = { ...(previous || {}), configured, ok: false, via: "relay", error: errors[body.code],
        needs_reconnect: body.code === "auth", error_at: now() };
      // 같은 오류가 이미 저장돼 있으면 중계 작업이 실행을 실패로 끝내지 않게 알려줘요. (실패 메일은 처음 한 번만)
      repeat = previous?.ok === false && previous.error === entry.error;
    } else return json({ error: "잘못된 요청" }, 400);
    await stateSet(env, `usage:${id}`, entry);
    const repo = request.headers.get("X-GitHub-Repository") || "";
    if (/^[\w.-]+\/[\w.-]+$/.test(repo) && repo !== (await env.KV.get("github:repo"))) await env.KV.put("github:repo", repo);
    return json({ ok: true, repeat });
  }

  if (pathname === "/relay/codex/token" && request.method === "GET") {
    // 중계 워크플로가 자기 레포 이름을 알려줘요. 새로고침 때 이 레포의 워크플로를 실행해요.
    // (레포를 복사해 쓰는 사람마다 레포 이름이 달라서, 코드에 박아두지 않고 이렇게 알아내요.)
    const repo = request.headers.get("X-GitHub-Repository") || "";
    if (/^[\w.-]+\/[\w.-]+$/.test(repo) && repo !== (await env.KV.get("github:repo"))) {
      await env.KV.put("github:repo", repo);
    }
    const force = new URL(request.url).searchParams.get("force") === "1";
    try {
      const t = force ? await codex.forceRefresh(env) : await codex.getAccessToken(env);
      return json(t ? { connected: true, ...t } : { connected: false });
    } catch (err) {
      await saveRelayError(env, err.message, err instanceof AuthExpiredError);
      return json({ error: err.message }, 502);
    }
  }

  if (pathname === "/relay/codex/usage" && request.method === "POST") {
    const body = await request.json().catch(() => null);
    if (!body) return json({ error: "잘못된 요청" }, 400);
    if (body.ok) {
      await stateSet(env, "usage:codex", { ok: true, via: "relay", fetched_at: now(), ...codex.normalize(body.data) });
    } else {
      await saveRelayError(env, String(body.error || "알 수 없는 오류"), body.status === 401);
    }
    return json({ ok: true });
  }

  return json({ error: "not found" }, 404);
}

async function saveRelayError(env, message, needsReconnect) {
  const prev = await stateGet(env, "usage:codex");
  await stateSet(env, "usage:codex", {
    ...(prev || {}),
    ok: false,
    via: "relay",
    error: message,
    needs_reconnect: needsReconnect,
    error_at: now(),
  });
}

// ---- 인증 ----

async function login(request, env) {
  const body = await request.json().catch(() => ({}));
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  // 시도 횟수는 저장소(Durable Object)가 비밀번호 확인 전에 먼저 세요. (동시에 보내도 10회를 넘지 못해요)
  const store = tokenStore(env);
  if (!(await store.loginAttempt(ip))) return json({ error: "시도가 너무 많아요. 15분 뒤에 다시 해주세요." }, 429);

  if (!(await safeEqual(String(body.password || ""), env.DASHBOARD_PASSWORD))) {
    return json({ error: "비밀번호가 틀렸어요." }, 401);
  }
  await store.loginSucceeded(ip);
  const token = randomToken(32);
  await env.KV.put(`session:${token}`, "1", { expirationTtl: SESSION_TTL });
  return json({ ok: true }, 200, {
    "Set-Cookie": `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_TTL}`,
  });
}

async function logout(request, env) {
  const token = getCookie(request, SESSION_COOKIE);
  if (token) await env.KV.delete(`session:${token}`);
  return json({ ok: true }, 200, {
    "Set-Cookie": `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`,
  });
}

async function isAuthed(request, env) {
  const token = getCookie(request, SESSION_COOKIE);
  return !!token && !!(await env.KV.get(`session:${token}`));
}

function getCookie(request, name) {
  const header = request.headers.get("Cookie") || "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

async function safeEqual(a, b) {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const x = new Uint8Array(ha);
  const y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// ---- 자주 바뀌는 값 저장 (Durable Object, tokens.js) ----

async function stateGet(env, key) {
  return tokenStore(env).getOne(key);
}

async function stateSet(env, key, value) {
  await tokenStore(env).setState(key, value);
}

// ---- 응답 헬퍼 ----

function now() {
  return Math.floor(Date.now() / 1000);
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

// 페이지 안의 스크립트·스타일, data: 아이콘·로고, jsDelivr의 Pretendard 글꼴만 허용해요.
// 외부 스크립트를 불러오거나 다른 곳으로 데이터를 보내는 건 막혀요.
const CSP = [
  "default-src 'self'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline' https://cdn.jsdelivr.net",
  "font-src https://cdn.jsdelivr.net",
  "img-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

function html(body) {
  return new Response(body, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": CSP,
    },
  });
}

function manifest() {
  return new Response(MANIFEST, { headers: { "Content-Type": "application/manifest+json" } });
}


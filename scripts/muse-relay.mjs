// Muse 앱 사용량 중계. 쿠키는 GitHub Secret(MUSE_COOKIE)에서만 읽고 muse.ai로만 보내요.
// Worker에는 정규화된 사용량(주간 %, 초기화 시각, 플랜, 추가 토큰) 또는 정해진 오류 코드만 보내요.
//
// muse.ai 설정 화면은 Next.js 서버 액션 fetchSubscriptionAction으로 사용량을 받아요.
// 액션 ID는 배포마다 바뀔 수 있어서, 배포 ID별로 .muse-cache/action.json에 기억해 두고
// 모르는 배포면 로그인된 설정 화면의 공개 스크립트에서 다시 찾아요.
import { pathToFileURL } from "node:url";
import { readFileSync, writeFileSync, mkdirSync, appendFileSync } from "node:fs";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { ERROR_MESSAGES, MuseError, normalize, parseActionResponse, parseMuseCookies } from "../src/muse.js";

const ORIGIN = "https://muse.ai";
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const CACHE_DIR = ".muse-cache";
const CACHE_FILE = CACHE_DIR + "/action.json";
// Muse는 로그인 후 7일쯤 지나면 세션을 끝내요. 브라우저처럼 응답이 새로 준 로그인 쿠키를 받아 두고 다음 실행에 써요.
// 새 쿠키는 MUSE_COOKIE에서 만든 키로 암호화해서 캐시에 둬요. (쿠키를 새로 등록하면 키가 바뀌어 예전 캐시는 버려져요)
export const COOKIE_FILE = CACHE_DIR + "/cookie.json";
const TOUCH_AFTER = 6 * 3600; // 저장한 쿠키가 이보다 오래되면 설정 화면을 한 번 열어 새 쿠키를 받아요.
const ACTION_RE = /createServerReference\)\("([0-9a-f]{40,44})",[^;]{0,160}?"fetchSubscriptionAction"\)/;
const CHUNK_RE = /\/_next\/static\/[A-Za-z0-9/_.-]+\.js/g;
const NESTED_RE = /static\/immutable\/chunks\/[A-Za-z0-9_-]+\.js/g;

export function readCache() {
  try {
    const c = JSON.parse(readFileSync(CACHE_FILE, "utf8"));
    if (typeof c?.deploymentId === "string" && /^[0-9a-f]{40,44}$/.test(c?.actionId || "")) return c;
  } catch {}
  return null;
}

function writeCache(c) {
  try { mkdirSync(CACHE_DIR, { recursive: true }); writeFileSync(CACHE_FILE, JSON.stringify(c)); return true; } catch { return false; }
}

// 로그인 만료로 판단한 이유(단계·HTTP 상태). 쿠키·계정 정보는 넣지 않아요.
function authError(reason) {
  return Object.assign(new MuseError("auth"), { reason });
}

// 실패 응답에서 원인 코드처럼 생긴 짧은 값만 꺼내요. (메시지 본문은 계정 정보가 있을 수 있어서 남기지 않아요)
function failureHint(result) {
  const keys = Object.keys(result || {}).filter((k) => /^[A-Za-z_]{1,30}$/.test(k)).slice(0, 8).join(",");
  const code = [result?.error, result?.code, result?.errorCode, result?.reason].find((v) => typeof v === "string" && /^[A-Za-z0-9_.-]{2,60}$/.test(v));
  return `keys=${keys}` + (code ? ` code=${code}` : "");
}

async function get(fetchImpl, path, cookie, accept = "text/html", jar = null) {
  let res;
  try {
    res = await fetchImpl(ORIGIN + path, { headers: { ...(cookie ? { Cookie: cookie } : {}), Accept: accept, "User-Agent": UA }, redirect: "manual", signal: AbortSignal.timeout(20000) });
  } catch { throw new MuseError("unavailable"); }
  absorb(jar, res);
  return res;
}

// ---- 응답이 새로 준 쿠키 ----
// 성공한 응답(200)의 Set-Cookie만 받아요. 로그아웃 응답은 쿠키를 지우는 값을 주기 때문에 받지 않아요.
function absorb(jar, res, now = Date.now() / 1000) {
  if (!jar || res.status !== 200) return;
  const list = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  for (const line of list) {
    const [pair, ...attrs] = String(line).split(";");
    const at = pair.indexOf("=");
    if (at < 1) continue;
    const name = pair.slice(0, at).trim(), value = pair.slice(at + 1).trim();
    if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name) || !/^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]+$/.test(value) || value === "deleted") continue;
    let gone = false;
    for (const attr of attrs) {
      const [k, ...rest] = attr.split("=");
      const key = k.trim().toLowerCase(), v = rest.join("=").trim();
      if (key === "max-age" && Number(v) <= 0) gone = true;
      if (key === "expires" && Date.parse(v) <= now * 1000) gone = true;
      if (key === "domain" && v.toLowerCase().replace(/^\./, "") !== "muse.ai") gone = true;
    }
    if (!gone) jar.set(name, value);
  }
}

/** 쿠키 헤더에 새 값을 덮어써요. */
export function mergeCookies(header, jar) {
  const map = new Map(header.split(";").map((p) => p.trim()).filter(Boolean).map((p) => [p.slice(0, p.indexOf("=")), p.slice(p.indexOf("=") + 1)]));
  for (const [name, value] of jar) map.set(name, value);
  return [...map].map(([n, v]) => n + "=" + v).join("; ");
}

const cookieKey = (secret) => createHash("sha256").update("usage-check muse cookie cache v1\n").update(secret.trim()).digest();

export function sealCookie(secret, header, at) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", cookieKey(secret), iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify({ header, at }), "utf8"), cipher.final()]);
  return { v: 1, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), ct: ct.toString("base64") };
}

export function openCookie(secret, box) {
  try {
    if (box?.v !== 1) return null;
    const decipher = createDecipheriv("aes-256-gcm", cookieKey(secret), Buffer.from(box.iv, "base64"));
    decipher.setAuthTag(Buffer.from(box.tag, "base64"));
    const value = JSON.parse(Buffer.concat([decipher.update(Buffer.from(box.ct, "base64")), decipher.final()]).toString("utf8"));
    return typeof value?.header === "string" && Number.isFinite(value.at) ? value : null;
  } catch { return null; }
}

async function deploymentIdOf(fetchImpl) {
  const res = await get(fetchImpl, "/api/client-version", null, "application/json");
  if (res.status >= 500) throw new MuseError("unavailable");
  const body = await res.json().catch(() => null);
  return typeof body?.deploymentId === "string" && body.deploymentId.length < 200 ? body.deploymentId : "";
}

// 설정 화면의 공개 스크립트를 따라가며 액션 ID를 찾아요. (동시에 여러 개씩 받아요)
async function discoverActionId(fetchImpl, cookie, jar) {
  const res = await get(fetchImpl, "/settings", cookie, "text/html", jar);
  if ([301, 302, 303, 307, 308, 401, 403].includes(res.status)) throw authError(`settings_${res.status}`);
  if (res.status === 429) throw new MuseError("rate_limit");
  if (res.status >= 500) throw new MuseError("unavailable");
  if (res.status !== 200) throw new MuseError("schema");
  const html = await res.text();
  const queue = [...new Set(html.match(CHUNK_RE) || [])];
  const seen = new Set(queue);
  while (queue.length && seen.size < 1500) {
    const batch = queue.splice(0, 16);
    const texts = await Promise.all(batch.map((path) =>
      fetchImpl(ORIGIN + path, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) }).then((r) => (r.ok ? r.text() : "")).catch(() => "")));
    for (const js of texts) {
      const m = js.match(ACTION_RE);
      if (m) return m[1];
      for (const more of js.match(NESTED_RE) || []) {
        const path = "/_next/" + more;
        if (!seen.has(path)) { seen.add(path); queue.push(path); }
      }
    }
  }
  throw new MuseError("schema");
}

async function callAction(fetchImpl, cookie, actionId, deploymentId, jar) {
  let res;
  try {
    res = await fetchImpl(ORIGIN + "/settings", {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(20000),
      headers: {
        Cookie: cookie, Accept: "text/x-component", "Content-Type": "text/plain;charset=UTF-8", "User-Agent": UA,
        "Next-Action": actionId,
        "Next-Router-State-Tree": encodeURIComponent(JSON.stringify(["", { children: ["settings", { children: ["__PAGE__", {}] }] }, null, null, true])),
        ...(deploymentId ? { "x-deployment-id": deploymentId } : {}),
        Origin: ORIGIN, Referer: ORIGIN + "/settings",
        "Sec-Fetch-Site": "same-origin", "Sec-Fetch-Mode": "cors", "Sec-Fetch-Dest": "empty",
      },
      body: JSON.stringify([{ includeAgreement: false }]),
    });
  } catch { throw new MuseError("unavailable"); }
  absorb(jar, res);
  // 배포가 바뀌어 액션 ID가 사라졌으면 다시 찾아요.
  if (res.headers.get("x-nextjs-action-not-found") === "1" || res.status === 404) return { stale: true };
  if ([301, 302, 303, 307, 308, 401].includes(res.status)) throw authError(`action_${res.status}`);
  if (res.status === 429) throw new MuseError("rate_limit");
  if (res.status >= 500) throw new MuseError("unavailable");
  // 403은 요청 헤더 검사에서 막힌 경우예요(로그아웃은 401). Meta가 검사를 바꾼 것으로 봐요.
  if (res.status !== 200) throw new MuseError("schema");
  let text;
  try { text = await res.text(); } catch { throw new MuseError("unavailable"); }
  const result = parseActionResponse(text);
  // 로그아웃된 쿠키는 success:false로 와요.
  if (result.success !== true) throw authError(`action_unsuccessful ${failureHint(result)}`);
  return { data: normalize(result) };
}

// jar: 응답이 새로 준 쿠키를 담을 Map. touch: 액션 ID를 알아도 설정 화면을 열어 새 쿠키를 받을지
export async function fetchUsage(rawCookie, { fetchImpl = fetch, cache = readCache(), onCache = () => {}, jar = null, touch = false } = {}) {
  let cookie;
  try { cookie = parseMuseCookies(rawCookie); } catch { throw new MuseError("cookie_format"); }
  const deploymentId = await deploymentIdOf(fetchImpl);
  let actionId = cache && cache.deploymentId === deploymentId ? cache.actionId : null;
  if (actionId && touch) {
    const res = await get(fetchImpl, "/settings", cookie, "text/html", jar);
    if ([301, 302, 303, 307, 308, 401, 403].includes(res.status)) throw authError(`settings_${res.status}`);
    await res.body?.cancel();
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!actionId) {
      actionId = await discoverActionId(fetchImpl, cookie, jar);
      onCache({ deploymentId, actionId });
    }
    const r = await callAction(fetchImpl, cookie, actionId, deploymentId, jar);
    if (!r.stale) return r.data;
    actionId = null;
  }
  throw new MuseError("schema");
}

function readCookieCache() { try { return JSON.parse(readFileSync(COOKIE_FILE, "utf8")); } catch { return null; } }
function writeCookieCache(box) { try { mkdirSync(CACHE_DIR, { recursive: true }); writeFileSync(COOKIE_FILE, JSON.stringify(box), { mode: 0o600 }); return true; } catch { return false; } }

/**
 * 저장해 둔 새 쿠키 → (로그인 거부면) MUSE_COOKIE 순서로 조회해요.
 * 성공하면 새로 받은 쿠키를 저장해요. 결과: { data, saved, renewed(Muse가 새 쿠키를 줬는지) }
 */
export async function fetchWithSavedCookie(secret, { fetchImpl = fetch, cache = readCache(), onCache = () => {}, box = readCookieCache(), save = writeCookieCache, now = Math.floor(Date.now() / 1000) } = {}) {
  const saved = box ? openCookie(secret, box) : null;
  const tries = saved ? [saved, null] : [null];
  let lastError;
  for (const t of tries) {
    const base = t ? t.header : parseMuseCookies(secret);
    const jar = new Map();
    const touch = !t || now - t.at >= TOUCH_AFTER;
    try {
      const data = await fetchUsage(base, { fetchImpl, cache, onCache, jar, touch });
      const header = mergeCookies(base, jar);
      // 쿠키가 바뀌었거나, 설정 화면을 열어 확인한 경우에만 새로 저장해요.
      const stored = (header !== base || touch) && save(sealCookie(secret, header, now));
      return { data, saved: !!stored, renewed: header !== base };
    } catch (err) {
      lastError = err;
      if (!(err instanceof MuseError) || err.code !== "auth") throw err;
    }
  }
  throw lastError;
}

// 검사 전용 실행에서 쿠키 이름과 만료 시각만 보여줘요. (값은 보여주지 않아요)
export function cookieSummary(raw, now = Date.now() / 1000) {
  const text = String(raw || "").trim();
  if (!text.startsWith("[")) return "형식: Header String · 이름: " + text.split(";").map((p) => p.split("=")[0].trim()).filter((n) => /^[\w.-]{1,60}$/.test(n)).join(", ");
  let items = [];
  try { items = JSON.parse(text); } catch { return "형식: JSON (읽기 실패)"; }
  return "형식: JSON · " + items.filter((c) => String(c?.domain || "").toLowerCase().replace(/^\./, "") === "muse.ai").map((c) => {
    const name = /^[\w.-]{1,60}$/.test(c.name) ? c.name : "?";
    if (c.session === true || c.expirationDate == null) return name + "(세션)";
    const left = c.expirationDate - now;
    return `${name}(${new Date(c.expirationDate * 1000).toISOString().slice(0, 16)}${left <= 0 ? " 만료됨" : ""})`;
  }).join(", ");
}

export async function runRelay(env = process.env, { fetchImpl = fetch, log = console.log, error = console.error } = {}) {
  const cookie = env.MUSE_COOKIE || "";
  let cacheChanged = false;
  const onCache = (c) => { cacheChanged = writeCache(c) || cacheChanged; };
  const finish = (code) => {
    if (env.GITHUB_OUTPUT) { try { appendFileSync(env.GITHUB_OUTPUT, `cache_changed=${cacheChanged}\n`); } catch {} }
    return code;
  };
  // PR 브랜치에서는 실제 서버 조회만 확인하고 대시보드에 보내지 않아요.
  if (env.MUSE_CHECK_ONLY === "true") {
    if (!cookie.trim()) { log("Muse가 설정되지 않아 건너뜀."); return finish(0); }
    log("Muse 쿠키 " + cookieSummary(cookie));
    try {
      const { data } = await fetchWithSavedCookie(cookie, { fetchImpl, onCache, save: () => false });
      log("Muse 서버 조회 성공 (검사 전용: 대시보드 변경 없음)");
      log(`주간: ${Number(data.windows[0].used_percent.toFixed(2))}% 사용` + (data.plan ? ` · 플랜 ${data.plan}` : "") + (data.topup_tokens ? ` · 추가 토큰 ${data.topup_tokens}` : ""));
      return finish(0);
    } catch (err) {
      if (err?.reason) log(`Muse 로그인 확인 실패 (원인: ${err.reason})`);
      error(ERROR_MESSAGES[err instanceof MuseError ? err.code : "unavailable"]);
      return finish(1);
    }
  }
  const secret = (env.RELAY_SECRET || "").trim();
  let origin;
  try {
    const url = new URL((env.WORKER_URL || "").trim());
    if (url.protocol !== "https:" || url.username || url.password) throw new Error();
    origin = url.origin;
  } catch {
    if (!cookie.trim()) { log("Muse가 설정되지 않아 건너뜀."); return finish(0); }
    error("WORKER_URL에 올바른 https 주소를 설정해 주세요."); return finish(1);
  }
  if (!secret) {
    if (!cookie.trim()) { log("Muse가 설정되지 않아 건너뜀."); return finish(0); }
    error("RELAY_SECRET을 설정해 주세요."); return finish(1);
  }
  let payload;
  if (!cookie.trim()) {
    payload = { ok: false, code: "not_configured" };
  } else {
    try {
      const r = await fetchWithSavedCookie(cookie, { fetchImpl, onCache });
      if (r.saved) cacheChanged = true;
      if (r.renewed) log("Muse가 새 로그인 쿠키를 줘서 다음 실행부터 그것을 써요.");
      payload = { ok: true, data: r.data };
    }
    catch (err) {
      if (err?.reason) log(`Muse 로그인 확인 실패 (원인: ${err.reason})`);
      payload = { ok: false, code: err instanceof MuseError ? err.code : "unavailable" };
    }
  }
  let result;
  try {
    const response = await fetchImpl(`${origin}/relay/muse/usage`, {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json", "X-GitHub-Repository": env.GITHUB_REPOSITORY || "" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) { error(`Muse 결과 전송 실패 (HTTP ${response.status}). Worker 배포와 RELAY_SECRET을 확인해 주세요.`); return finish(1); }
    result = await response.json().catch(() => ({}));
  } catch { error("Worker에 Muse 결과를 전송하지 못했어요."); return finish(1); }
  if (payload.ok) { log("Muse 사용량을 올렸어요."); return finish(0); }
  if (payload.code === "not_configured") { log("Muse가 설정되지 않았어요."); return finish(0); }
  // 같은 오류가 이미 대시보드에 표시돼 있으면 실행을 실패로 끝내지 않아요. (GitHub 실패 메일은 처음 한 번만)
  if (result?.repeat === true) { log(`::warning::${ERROR_MESSAGES[payload.code]} (이미 알린 오류라 실행은 성공으로 끝내요)`); return finish(0); }
  error(ERROR_MESSAGES[payload.code]);
  return finish(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await runRelay();

// 쿠키는 GitHub Secret에서만 읽고 Google로만 전송해요.
// Worker에는 정규화된 사용량 또는 정해진 오류 코드만 보냅니다.
import { pathToFileURL } from "node:url";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { GeminiError, ERROR_MESSAGES, normalize, usageUrl } from "../src/gemini.js";
import { parseGeminiCookies } from "../src/gemini-cookies.js";

export const CACHE_FILE = ".gemini-cache/cookie.json";
const ROTATE_URL = "https://accounts.google.com/RotateCookies";
const REFRESH_AFTER = 2 * 3600; // 갱신한 쿠키가 이보다 오래되면 미리 한 번 더 갱신해요. (브라우저는 훨씬 자주 갱신해요)
const COOKIE_VALUE = /^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]+$/;

export async function fetchUsage(cookie, { fetchImpl = fetch, signature } = {}) {
  let value;
  try { value = parseGeminiCookies(cookie); } catch { throw new GeminiError("cookie_format"); }
  let response;
  try {
    response = await fetchImpl(usageUrl(signature), {
      headers: { Cookie: value, Accept: "application/json", Referer: "https://gemini.google.com/usage" },
      redirect: "manual", signal: AbortSignal.timeout(20000),
    });
  } catch { throw new GeminiError("unavailable"); }
  if ([301, 302, 303, 307, 308, 401, 403].includes(response.status)) throw withReason(new GeminiError("auth"), `http_${response.status}`);
  if (response.status === 429) throw new GeminiError("rate_limit");
  if (response.status >= 500) throw new GeminiError("unavailable");
  if (response.status !== 200) throw withShape(new GeminiError("schema"), { status: response.status });
  let text;
  try { text = await response.text(); } catch { throw new GeminiError("unavailable"); }
  if (text.trimStart().startsWith("<")) throw withReason(new GeminiError("auth"), "html");
  try { return normalize(text); }
  catch (err) {
    if (err instanceof GeminiError && err.code === "auth") withReason(err, "graphql");
    throw withShape(err, describeShape(text));
  }
}

function withShape(err, shape) { err.shape = shape; return err; }
// 인증 거부가 어떤 모양이었는지(정해진 짧은 코드)만 남겨요. 응답 내용은 넣지 않아요.
function withReason(err, reason) { err.reason = reason; return err; }

// 해석 실패 원인을 보기 위한 응답 '모양'만 만들어요. 값(계정·사용량·메시지 문장)은 넣지 않고
// 키 이름, 자료형, 숫자·대문자 상태 코드만 남겨요.
export function describeShape(text) {
  const safeKey = (k) => (/^[A-Za-z_][A-Za-z0-9_]{0,40}$/.test(k) ? k : "?");
  const code = (v, depth = 0) => {
    if (typeof v === "number" || (typeof v === "string" && /^[A-Za-z0-9_.]{1,60}$/.test(v) && !v.includes("@"))) return v;
    if (v && typeof v === "object" && !Array.isArray(v) && depth < 2) return Object.fromEntries(Object.entries(v).slice(0, 8).map(([k, x]) => [safeKey(k), code(x, depth + 1)]));
    return v === null ? "null" : typeof v;
  };
  const kind = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
  let parsed;
  try { parsed = JSON.parse(text.trim().replace(/^\)\]\}'\s*/, "")); }
  catch { return { length: text.length, json: false }; }
  if (!Array.isArray(parsed)) return { json: true, top: kind(parsed), keys: parsed && typeof parsed === "object" ? Object.keys(parsed).map(safeKey) : [] };
  const infos = [];
  const walk = (node, depth = 0) => {
    if (!node || typeof node !== "object" || depth > 10) return;
    for (const [k, v] of Object.entries(node)) {
      if (k === "getUsageInfo" && v && typeof v === "object" && !Array.isArray(v)) infos.push(v); else walk(v, depth + 1);
    }
  };
  walk(parsed);
  return { json: true, usageInfo: infos.slice(0, 4).map((i) => ({ keys: Object.keys(i).map(safeKey),
    pools: Array.isArray(i.pools) ? i.pools.slice(0, 8).map((p) => ({ type: code(p?.poolType), keys: p && typeof p === "object" ? Object.keys(p).map(safeKey) : kind(p) })) : kind(i.pools) })),
  items: parsed.slice(0, 5).map((r) => {
    if (!r || typeof r !== "object") return kind(r);
    const viewer = r.data?.viewer;
    return {
      keys: Object.keys(r).map(safeKey),
      path: Array.isArray(r.path) ? r.path.map((x) => (typeof x === "number" ? x : safeKey(String(x)))) : undefined,
      dataKeys: r.data && typeof r.data === "object" ? Object.keys(r.data).map(safeKey) : kind(r.data),
      viewer: kind(viewer),
      rpcs: viewer?.rpcs && typeof viewer.rpcs === "object" ? Object.fromEntries(Object.entries(viewer.rpcs).map(([k, v]) => [safeKey(k), kind(v)])) : kind(viewer?.rpcs),
      pools: Array.isArray(viewer?.rpcs?.getUsageInfo?.pools) ? viewer.rpcs.getUsageInfo.pools.map((p) => code(p?.poolType)) : kind(viewer?.rpcs?.getUsageInfo?.pools),
      errors: Array.isArray(r.errors) ? r.errors.slice(0, 5).map((e) => ({
        path: Array.isArray(e?.path) ? e.path.map((x) => (typeof x === "number" ? x : safeKey(String(x)))) : undefined,
        ext: e?.extensions && typeof e.extensions === "object" ? Object.fromEntries(Object.entries(e.extensions).slice(0, 8).map(([k, v]) => [safeKey(k), code(v)])) : undefined,
      })) : kind(r.errors),
    };
  }) };
}

// 일시적인 오류(형식·네트워크)는 3초 뒤 한 번 다시 시도해요. 인증 거부는 기다려도 같아서
// 여기서는 다시 시도하지 않고, 아래 fetchFreshUsage가 로그인 쿠키를 갱신해 다시 시도해요. 429는 재시도하지 않아요.
export async function fetchUsageWithRetry(cookie, { fetchImpl = fetch, signature, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), log = console.log } = {}) {
  try { return await fetchUsage(cookie, { fetchImpl, signature }); }
  catch (err) {
    // 원본 응답/오류에는 개인정보가 있을 수 있어 출력하지 않아요.
    if (!(err instanceof GeminiError) || !["schema", "unavailable"].includes(err.code)) throw err;
    log("Gemini 응답 확인 실패. 3초 뒤 한 번 재시도합니다.");
    await sleep(3000);
    return fetchUsage(cookie, { fetchImpl, signature });
  }
}

// ---- 로그인 쿠키 갱신 ----
// Google은 로그인 세션 쿠키(__Secure-1PSIDTS)를 브라우저에서 주기적으로 새로 발급해요.
// GitHub Secret에 넣은 쿠키는 새로 발급받지 못해 며칠 뒤부터 401로 거부돼요.
// 그래서 브라우저처럼 RotateCookies로 새 값을 받아 쓰고, 다음 실행을 위해 암호화해서 Actions 캐시에 둬요.

export function cookieValue(header, name) {
  for (const part of header.split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return null;
}

export function withCookie(header, name, value) {
  let found = false;
  const parts = header.split(";").map((part) => part.trim()).filter(Boolean).map((part) => {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at) === name) { found = true; return `${name}=${value}`; }
    return part;
  });
  if (!found) parts.push(`${name}=${value}`);
  return parts.join("; ");
}

export async function rotateCookie(header, { fetchImpl = fetch, mask = () => {} } = {}) {
  const psid = cookieValue(header, "__Secure-1PSID");
  if (!psid) throw withReason(new GeminiError("auth"), "rotate_no_psid");
  const ts = cookieValue(header, "__Secure-1PSIDTS");
  let response;
  try {
    response = await fetchImpl(ROTATE_URL, {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(20000),
      // 갱신에 필요한 두 쿠키만 보내요.
      headers: { "Content-Type": "application/json", Cookie: `__Secure-1PSID=${psid}` + (ts ? `; __Secure-1PSIDTS=${ts}` : "") },
      body: '[000,"-0000000000000000000"]',
    });
  } catch { throw withReason(new GeminiError("unavailable"), "rotate_network"); }
  if (response.status === 429) throw withReason(new GeminiError("rate_limit"), "rotate_429");
  if (response.status !== 200) throw withReason(new GeminiError(response.status >= 500 ? "unavailable" : "auth"), `rotate_${response.status}`);
  const fresh = new Map();
  for (const line of response.headers.getSetCookie?.() ?? []) {
    const pair = line.split(";")[0];
    const at = pair.indexOf("=");
    if (at > 0) fresh.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim());
  }
  const value = fresh.get("__Secure-1PSIDTS");
  if (!value || !COOKIE_VALUE.test(value)) throw withReason(new GeminiError("auth"), "rotate_no_cookie");
  mask(value);
  let next = withCookie(header, "__Secure-1PSIDTS", value);
  const value3 = fresh.get("__Secure-3PSIDTS");
  if (value3 && COOKIE_VALUE.test(value3) && cookieValue(header, "__Secure-3PSIDTS") !== null) { mask(value3); next = withCookie(next, "__Secure-3PSIDTS", value3); }
  return next;
}

// 캐시 암호화 키는 GEMINI_COOKIE Secret에서 만들어요. Secret이 없는 곳(포크 PR 등)에선 풀 수 없고,
// 사용자가 쿠키를 새로 등록하면 키가 바뀌어 예전 캐시는 자동으로 버려져요.
const cacheKey = (secret) => createHash("sha256").update("usage-check gemini cookie cache v1\n").update(secret.trim()).digest();

export function sealCookie(secret, header, at) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", cacheKey(secret), iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify({ header, at }), "utf8"), cipher.final()]);
  return { v: 1, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), ct: ct.toString("base64") };
}

export function openCookie(secret, box) {
  try {
    if (box?.v !== 1) return null;
    const decipher = createDecipheriv("aes-256-gcm", cacheKey(secret), Buffer.from(box.iv, "base64"));
    decipher.setAuthTag(Buffer.from(box.tag, "base64"));
    const value = JSON.parse(Buffer.concat([decipher.update(Buffer.from(box.ct, "base64")), decipher.final()]).toString("utf8"));
    return typeof value?.header === "string" && Number.isFinite(value.at) ? value : null;
  } catch { return null; }
}

// 캐시의 갱신된 쿠키 → (거부되면) 갱신 → Secret 쿠키 → (거부되면) 갱신 순서로 조회해요.
// 반환값 fresh: 새로 갱신해 다음 실행에 쓸 쿠키(없으면 null)
export async function fetchFreshUsage(raw, { fetchImpl = fetch, signature, sleep, log = console.log, cache = null, mask, now = Math.floor(Date.now() / 1000) } = {}) {
  let base;
  try { base = parseGeminiCookies(raw); } catch { throw new GeminiError("cookie_format"); }
  const cached = cache ? openCookie(raw, cache) : null;
  const tries = cached && cached.header !== base ? [cached, { header: base, at: null }] : [{ header: base, at: null }];
  let lastErr;
  for (const { header, at } of tries) {
    try {
      const data = await fetchUsageWithRetry(header, { fetchImpl, signature, sleep, log });
      // 오래된 쿠키는 거부되기 전에 미리 갱신해요. 실패해도 이번 조회 결과는 그대로 써요.
      if (at === null || now - at > REFRESH_AFTER) {
        try { return { data, fresh: await rotateCookie(header, { fetchImpl, mask }) }; }
        catch (err) { log(`Gemini 로그인 쿠키 미리 갱신 실패 (원인: ${err.reason || err.code}). 다음 실행에 다시 시도해요.`); }
      }
      return { data, fresh: null };
    } catch (err) {
      if (!(err instanceof GeminiError) || err.code !== "auth") throw err;
      lastErr = err;
      // 갱신은 낡은 세션 쿠키(401·리다이렉트·로그인 화면)에만 효과가 있어요.
      // 요청은 받아들였지만 로그인 안 된 계정으로 답한 경우(graphql)엔 갱신하지 않아요.
      if (err.reason === "graphql") { log(`Gemini가 로그인되지 않은 계정으로 응답했어요 (원인: graphql${at === null ? "" : ", 갱신해 둔 쿠키"}).`); continue; }
      log(`Gemini 요청이 거부됐어요 (원인: ${err.reason || "auth"}${at === null ? "" : ", 갱신해 둔 쿠키"}). 로그인 쿠키를 갱신해 다시 시도합니다.`);
    }
    let rotated;
    try { rotated = await rotateCookie(header, { fetchImpl, mask }); }
    catch (err) {
      log(`Gemini 로그인 쿠키 갱신 실패 (원인: ${err.reason || err.code}).`);
      if (!(err instanceof GeminiError) || !["auth"].includes(err.code)) lastErr = err;
      continue;
    }
    try {
      const data = await fetchUsageWithRetry(rotated, { fetchImpl, signature, sleep, log });
      log("로그인 쿠키를 갱신해서 조회했어요.");
      return { data, fresh: rotated };
    } catch (err) {
      if (!(err instanceof GeminiError) || err.code !== "auth") throw err;
      lastErr = err;
      log(`갱신한 쿠키도 거부됐어요 (원인: ${err.reason || "auth"}).`);
    }
  }
  throw lastErr;
}

function readCache(file) { try { return JSON.parse(readFileSync(file, "utf8")); } catch { return null; } }
function writeCache(file, box) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(box), { mode: 0o600 }); }

export async function runRelay(env = process.env, { fetchImpl = fetch, log = console.log, error = console.error, sleep, cacheFile = CACHE_FILE, now } = {}) {
  const cookie = env.GEMINI_COOKIE || "";
  let cacheChanged = false;
  const finish = (code) => {
    if (env.GITHUB_OUTPUT) { try { appendFileSync(env.GITHUB_OUTPUT, `cache_changed=${cacheChanged}\n`); } catch {} }
    return code;
  };
  // 새로 받은 쿠키 값은 Secret처럼 Actions 로그에서 가려지도록 등록해요. (값 자체는 출력하지 않아요)
  const mask = (value) => { if (env.GITHUB_ACTIONS === "true") process.stdout.write(`::add-mask::${value}\n`); };
  const fetchAndCache = async () => {
    const { data, fresh } = await fetchFreshUsage(cookie, { fetchImpl, signature: env.GEMINI_QUERY_SIGNATURE || undefined, log, sleep, cache: readCache(cacheFile), mask, now });
    if (fresh) {
      try { writeCache(cacheFile, sealCookie(cookie, fresh, now ?? Math.floor(Date.now() / 1000))); cacheChanged = true; }
      catch { log("갱신한 쿠키를 캐시에 저장하지 못했어요."); }
    }
    return data;
  };
  // PR 브랜치에서는 실제 서버 조회만 확인하고 기존 대시보드에 전송하지 않아요.
  if (env.GEMINI_CHECK_ONLY === "true") {
    if (!cookie.trim()) { error(ERROR_MESSAGES.not_configured); return finish(1); }
    try {
      const data = await fetchAndCache();
      log("Gemini 서버 조회 성공 (검사 전용: 대시보드 변경 없음)");
      for (const window of data.windows) log(`${window.label}: ${Number(window.used_percent.toFixed(2))}% 사용`);
      return finish(0);
    } catch (err) {
      error(ERROR_MESSAGES[err instanceof GeminiError ? err.code : "unavailable"]);
      if (err?.shape) error("응답 모양: " + JSON.stringify(err.shape));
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
    if (!cookie.trim()) { log("Gemini가 설정되지 않아 건너뜀."); return finish(0); }
    error("WORKER_URL에 올바른 https 주소를 설정해 주세요."); return finish(1);
  }
  if (!secret) {
    if (!cookie.trim()) { log("Gemini가 설정되지 않아 건너뜀."); return finish(0); }
    error("RELAY_SECRET을 설정해 주세요."); return finish(1);
  }
  let payload;
  if (!cookie.trim()) {
    payload = { ok: false, code: "not_configured" };
  } else {
    try { payload = { ok: true, data: await fetchAndCache() }; }
    catch (err) { payload = { ok: false, code: err instanceof GeminiError ? err.code : "unavailable" }; }
  }
  let result;
  try {
    const response = await fetchImpl(`${origin}/relay/gemini/usage`, {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json", "X-GitHub-Repository": env.GITHUB_REPOSITORY || "" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) { error(`Gemini 결과 전송 실패 (HTTP ${response.status}). Worker 배포와 RELAY_SECRET을 확인해 주세요.`); return finish(1); }
    result = await response.json().catch(() => ({}));
  } catch { error("Worker에 Gemini 결과를 전송하지 못했어요."); return finish(1); }
  if (payload.ok) { log("Gemini 앱 사용량을 올렸어요."); return finish(0); }
  if (payload.code === "not_configured") { log("Gemini가 설정되지 않았어요. GEMINI_COOKIE 등록 후 다시 실행해 주세요."); return finish(0); }
  return finish(reportFailure(ERROR_MESSAGES[payload.code], result, { log, error }));
}

// 같은 오류가 이미 대시보드에 표시돼 있으면 실행을 실패로 끝내지 않아요. (GitHub 실패 메일은 처음 한 번만)
export function reportFailure(message, result, { log = console.log, error = console.error } = {}) {
  if (result?.repeat === true) { log(`::warning::${message} (이미 알린 오류라 실행은 성공으로 끝내요)`); return 0; }
  error(message);
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await runRelay();

// 쿠키는 GitHub Secret에서만 읽고 Google로만 전송해요.
// Worker에는 정규화된 사용량 또는 정해진 오류 코드만 보냅니다.
import { pathToFileURL } from "node:url";
import { GeminiError, ERROR_MESSAGES, normalize, usageUrl } from "../src/gemini.js";
import { parseGeminiCookies } from "../src/gemini-cookies.js";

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

// 일시적인 오류는 한 번(3초 뒤), 인증 거부는 두 번(5초·20초 뒤)까지 다시 시도해요.
// Google이 멀쩡한 쿠키를 가끔 한 번씩 거부해서, 바로 실패로 처리하면 실패 메일이 와요.
// 쿠키가 정말 만료됐다면 다시 시도해도 계속 거부되므로 그대로 실패로 알려요. 429는 재시도하지 않아요.
const RETRY_WAITS = { schema: [3000], unavailable: [3000], auth: [5000, 20000] };

export async function fetchUsageWithRetry(cookie, { fetchImpl = fetch, signature, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), log = console.log } = {}) {
  for (let attempt = 0; ; attempt++) {
    try { return await fetchUsage(cookie, { fetchImpl, signature }); }
    catch (err) {
      const waits = err instanceof GeminiError ? RETRY_WAITS[err.code] : undefined;
      // 원본 응답/오류에는 개인정보가 있을 수 있어 정해진 문구와 짧은 원인 코드만 출력해요.
      const why = err?.reason ? ` (원인: ${err.reason})` : "";
      if (!waits || attempt >= waits.length) {
        if (attempt > 0) log(`Gemini 재시도도 실패했어요${why}.`);
        throw err;
      }
      const label = err.code === "auth" ? "요청이 거부됐어요" : "응답을 확인하지 못했어요";
      log(`Gemini ${label}${why}. ${waits[attempt] / 1000}초 뒤 다시 시도합니다.`);
      await sleep(waits[attempt]);
    }
  }
}

export async function runRelay(env = process.env, { fetchImpl = fetch, log = console.log, error = console.error, sleep } = {}) {
  const cookie = env.GEMINI_COOKIE || "";
  // PR 브랜치에서는 실제 서버 조회만 확인하고 기존 대시보드에 전송하지 않아요.
  if (env.GEMINI_CHECK_ONLY === "true") {
    if (!cookie.trim()) { error(ERROR_MESSAGES.not_configured); return 1; }
    try {
      const data = await fetchUsageWithRetry(cookie, { fetchImpl, signature: env.GEMINI_QUERY_SIGNATURE || undefined, log, sleep });
      log("Gemini 서버 조회 성공 (검사 전용: 대시보드 변경 없음)");
      for (const window of data.windows) log(`${window.label}: ${Number(window.used_percent.toFixed(2))}% 사용`);
      return 0;
    } catch (err) {
      error(ERROR_MESSAGES[err instanceof GeminiError ? err.code : "unavailable"]);
      if (err?.shape) error("응답 모양: " + JSON.stringify(err.shape));
      return 1;
    }
  }
  const secret = (env.RELAY_SECRET || "").trim();
  let origin;
  try {
    const url = new URL((env.WORKER_URL || "").trim());
    if (url.protocol !== "https:" || url.username || url.password) throw new Error();
    origin = url.origin;
  } catch {
    if (!cookie.trim()) { log("Gemini가 설정되지 않아 건너뜀."); return 0; }
    error("WORKER_URL에 올바른 https 주소를 설정해 주세요."); return 1;
  }
  if (!secret) {
    if (!cookie.trim()) { log("Gemini가 설정되지 않아 건너뜀."); return 0; }
    error("RELAY_SECRET을 설정해 주세요."); return 1;
  }
  let payload;
  if (!cookie.trim()) {
    payload = { ok: false, code: "not_configured" };
  } else {
    try {
      const data = await fetchUsageWithRetry(cookie, { fetchImpl, signature: env.GEMINI_QUERY_SIGNATURE || undefined, log, sleep });
      payload = { ok: true, data };
    } catch (err) {
      payload = { ok: false, code: err instanceof GeminiError ? err.code : "unavailable" };
    }
  }
  try {
    const response = await fetchImpl(`${origin}/relay/gemini/usage`, {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json", "X-GitHub-Repository": env.GITHUB_REPOSITORY || "" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) { error(`Gemini 결과 전송 실패 (HTTP ${response.status}). Worker 배포와 RELAY_SECRET을 확인해 주세요.`); return 1; }
  } catch { error("Worker에 Gemini 결과를 전송하지 못했어요."); return 1; }
  if (payload.ok) { log("Gemini 앱 사용량을 올렸어요."); return 0; }
  if (payload.code === "not_configured") { log("Gemini가 설정되지 않았어요. GEMINI_COOKIE 등록 후 다시 실행해 주세요."); return 0; }
  error(ERROR_MESSAGES[payload.code]);
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await runRelay();

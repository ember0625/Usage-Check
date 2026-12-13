// Muse 앱 사용량 조회 방법을 찾기 위한 일회성 검사 (브랜치 전용, main에는 넣지 않아요).
// 쿠키는 GitHub Secret(MUSE_COOKIE)에서만 읽고 muse.ai로만 보내요.
// 출력: 상태 코드, 공개 스크립트 경로(/_next/static/...), JSON 응답의 키 이름과 자료형만. 값은 출력하지 않아요.
const ORIGIN = "https://muse.ai";

function parseCookies(raw) {
  const text = (raw || "").trim();
  if (!text) return "";
  if (!text.startsWith("[")) return text.replace(/^cookie\s*:\s*/i, "").split(/\r?\n/)[0];
  const items = JSON.parse(text);
  return items
    .filter((c) => c && typeof c.domain === "string" && /(^|\.)muse\.ai$/.test(c.domain.toLowerCase().replace(/^\./, "")))
    .filter((c) => !(c.expirationDate && c.expirationDate <= Date.now() / 1000))
    .map((c) => `${c.name}=${c.value}`)
    .join("; ");
}

const kind = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
function shape(v, depth = 0) {
  if (v && typeof v === "object" && depth < 3) {
    if (Array.isArray(v)) return v.length ? [shape(v[0], depth + 1)] : [];
    return Object.fromEntries(Object.entries(v).slice(0, 40).map(([k, x]) => [/^[A-Za-z_][\w-]{0,40}$/.test(k) ? k : "?", shape(x, depth + 1)]));
  }
  return kind(v);
}

const cookie = parseCookies(process.env.MUSE_COOKIE);
if (!cookie) { console.log("MUSE_COOKIE가 비어 있거나 muse.ai 쿠키가 없어요."); process.exit(0); }
console.log("쿠키 개수:", cookie.split(";").length);

const seen = new Set();
for (const path of ["/", "/settings", "/app", "/api/auth/check", "/api/client-version"]) {
  let res;
  try {
    res = await fetch(ORIGIN + path, { headers: { Cookie: cookie, Accept: path.startsWith("/api/") ? "application/json" : "text/html" }, redirect: "manual", signal: AbortSignal.timeout(20000) });
  } catch (e) { console.log(path, "요청 실패"); continue; }
  const type = res.headers.get("content-type") || "";
  const loc = res.headers.get("location");
  const text = await res.text();
  console.log(`${path} → ${res.status} ${type.split(";")[0]} ${text.length}B${loc ? " redirect:" + new URL(loc, ORIGIN).pathname : ""}`);
  if (type.includes("json")) { try { console.log("  모양:", JSON.stringify(shape(JSON.parse(text)))); } catch {} }
  if (type.includes("html")) {
    const chunks = [...new Set(text.match(/\/_next\/static\/[A-Za-z0-9/_.-]+\.js/g) || [])].filter((c) => !seen.has(c));
    chunks.forEach((c) => seen.add(c));
    console.log("  새 스크립트:", chunks.length);
    for (const c of chunks) console.log("  CHUNK " + c);
    const apis = [...new Set(text.match(/["'`](\/api\/[A-Za-z0-9/_-]{2,80})/g) || [])].map((s) => s.slice(1));
    if (apis.length) console.log("  API 경로:", apis.join(" "));
  }
}

// ---- 2단계: 사용량 서버 액션(fetchSubscriptionAction) 호출 ----
// 액션 ID는 배포마다 바뀔 수 있어서 공개 스크립트에서 찾아요.
const html = await (await fetch(ORIGIN + "/settings", { headers: { Cookie: cookie, Accept: "text/html" }, redirect: "manual" })).text();
const chunks = [...new Set(html.match(/\/_next\/static\/[A-Za-z0-9/_.-]+\.js/g) || [])];
let actionId = null;
const queue = [...chunks], done = new Set();
while (queue.length && !actionId && done.size < 800) {
  const c = queue.shift();
  if (done.has(c)) continue;
  done.add(c);
  let js;
  try { js = await (await fetch(ORIGIN + c)).text(); } catch { continue; }
  const m = js.match(/createServerReference\)\("([0-9a-f]{40,44})",[^;]{0,120}?"fetchSubscriptionAction"\)/);
  if (m) actionId = m[1];
  for (const more of js.match(/static\/immutable\/chunks\/[a-z0-9_-]+\.js/g) || []) if (!done.has("/_next/" + more)) queue.push("/_next/" + more);
}
console.log("액션 ID 찾음:", !!actionId, "검사한 스크립트:", done.size);
const safeShape = (v, depth = 0) => {
  if (typeof v === "number" || typeof v === "boolean") return v;
  if (typeof v === "string") return /^[A-Z][A-Z0-9_]{0,40}$/.test(v) ? v : `string(${v.length})`;
  if (v && typeof v === "object" && depth < 6) {
    if (Array.isArray(v)) return v.slice(0, 3).map((x) => safeShape(x, depth + 1));
    return Object.fromEntries(Object.entries(v).slice(0, 60).map(([k, x]) => [/^[A-Za-z_][\w-]{0,40}$/.test(k) ? k : "?", safeShape(x, depth + 1)]));
  }
  return v === null ? null : typeof v;
};
let deploymentId = "";
try { deploymentId = (await (await fetch(ORIGIN + "/api/client-version", { headers: { Cookie: cookie } })).json()).deploymentId || ""; } catch {}
console.log("배포 ID 있음:", !!deploymentId);
const tree = (page) => encodeURIComponent(JSON.stringify(["", { children: page === "/" ? ["__PAGE__", {}] : [page.slice(1), { children: ["__PAGE__", {}] }] }, null, null, true]));
if (actionId) {
  for (const page of ["/settings", "/"]) {
    const res = await fetch(ORIGIN + page, {
      method: "POST", redirect: "manual",
      headers: { Cookie: cookie, Accept: "text/x-component", "Content-Type": "text/plain;charset=UTF-8", "Next-Action": actionId, "Next-Router-State-Tree": tree(page), ...(deploymentId ? { "x-deployment-id": deploymentId } : {}), "Sec-Fetch-Site": "same-origin", "Sec-Fetch-Mode": "cors", "Sec-Fetch-Dest": "empty", Origin: ORIGIN, Referer: ORIGIN + page, "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" },
      body: JSON.stringify([{ includeAgreement: false }]),
    });
    const text = await res.text();
    console.log(`액션 호출 ${page} → ${res.status} ${(res.headers.get("content-type") || "").split(";")[0]} ${text.length}B`);
    if (res.status !== 200 && text.length < 200 && !text.includes("@")) console.log("  오류 본문:", text.replace(/[{}]/g, " "));
    for (const line of text.split("\n")) {
      const at = line.indexOf(":");
      if (at < 0) continue;
      const body = line.slice(at + 1);
      try { console.log("  행", line.slice(0, at), JSON.stringify(safeShape(JSON.parse(body)))); }
      catch { console.log("  행", line.slice(0, at), `(JSON 아님 ${body.length}B)`); }
    }
    if (res.status === 200) break;
  }
}

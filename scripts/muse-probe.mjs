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

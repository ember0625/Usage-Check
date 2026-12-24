// GitHub Actions에서 Codex 사용량을 대신 조회해서 Worker에 올려요.
// chatgpt.com이 Cloudflare Worker에서 오는 요청을 막기 때문에 필요해요.
// 필요한 환경변수: WORKER_URL (예: https://usage-check.xxx.workers.dev), RELAY_SECRET
const USAGE_URL = "https://chatgpt.com/backend-api/wham/usage";

// 휴대폰에서 붙여넣으면 공백·줄바꿈이 섞이거나 https://가 빠지기 쉬워서 정리해요.
function cleanWorkerUrl(raw) {
  let v = (raw || "").replace(/\s+/g, "");
  if (!v) return "";
  if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
  try {
    return new URL(v).origin;
  } catch {
    console.error("WORKER_URL 형식이 이상해요. https://usage-check.xxx.workers.dev 처럼 넣어 주세요.");
    process.exit(1);
  }
}
const workerUrl = cleanWorkerUrl(process.env.WORKER_URL);
const secret = (process.env.RELAY_SECRET || "").trim();
if (!workerUrl || !secret) {
  console.error("WORKER_URL 또는 RELAY_SECRET이 설정되지 않았어요.");
  process.exit(1);
}
const auth = { Authorization: `Bearer ${secret}` };
// 새로고침 때 Worker가 이 레포의 워크플로를 실행할 수 있게 레포 이름을 알려줘요. (Actions가 자동으로 넣어주는 값)
const repoHeader = process.env.GITHUB_REPOSITORY ? { "X-GitHub-Repository": process.env.GITHUB_REPOSITORY } : {};
// 응답이 멈춰도 워크플로가 끝까지 기다리지 않게 모든 요청에 시간 제한을 둬요.
const TIMEOUT = 20000;

// Worker가 알려준 repeat: 같은 오류가 이미 대시보드에 표시돼 있어요. (GitHub 실패 메일은 처음 한 번만 오게 해요)
function failure(message, body) {
  return Object.assign(new Error(message), { repeat: body?.repeat === true });
}

async function getToken(force) {
  const res = await fetch(`${workerUrl}/relay/codex/token${force ? "?force=1" : ""}`, { headers: { ...auth, ...repoHeader }, signal: AbortSignal.timeout(TIMEOUT) });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) throw new Error("Worker가 RELAY_SECRET을 거부했어요. Cloudflare와 GitHub의 RELAY_SECRET 값이 같은지 확인해 주세요.");
  if (res.status === 404 && /RELAY_SECRET/.test(body.error || "")) throw new Error("Cloudflare Worker에 RELAY_SECRET Secret이 없어요.");
  if (!res.ok) throw failure(`Worker 토큰 요청 실패: HTTP ${res.status} ${body.error || ""}`, body);
  if (body.access_token) console.log(`::add-mask::${body.access_token}`);
  return body;
}

async function callUsage(t) {
  const headers = { Authorization: `Bearer ${t.access_token}`, "User-Agent": "codex-cli", Accept: "application/json" };
  if (t.account_id) headers["ChatGPT-Account-Id"] = t.account_id;
  try {
    const res = await fetch(USAGE_URL, { headers, signal: AbortSignal.timeout(TIMEOUT) });
    return { status: res.status, ok: res.ok, text: await res.text() };
  } catch (err) {
    // 연결 실패·시간 초과도 대시보드에 알려요.
    return { status: 0, ok: false, text: err?.name === "TimeoutError" ? "응답 시간 초과" : "chatgpt.com에 연결하지 못했어요" };
  }
}

async function report(payload) {
  const res = await fetch(`${workerUrl}/relay/codex/usage`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!res.ok) throw new Error(`Worker 보고 실패: HTTP ${res.status}`);
  return res.json().catch(() => ({}));
}

async function main() {
  let t = await getToken(false);
  if (!t.connected) return console.log("Codex가 아직 연결되지 않았어요. 건너뜀.");

  let res = await callUsage(t);
  if (res.status === 401) {
    t = await getToken(true);
    if (!t.connected) return console.log("Codex 연결이 해제됐어요. 건너뜀.");
    res = await callUsage(t);
  }

  // 200 OK인데 차단 페이지(HTML) 같은 게 오는 경우도 있어서, 읽을 수 없으면 실패로 보고해요.
  let data = null;
  if (res.ok) {
    try { data = JSON.parse(res.text); } catch {}
  }
  if (data && typeof data === "object") {
    await report({ ok: true, data });
    return console.log("Codex 사용량을 올렸어요.");
  }
  const http = res.status ? `HTTP ${res.status} ` : "";
  const detail = res.text.trim().startsWith("<") ? "(HTML 응답 — 봇 차단 페이지일 가능성)" : res.text.slice(0, 300);
  const reason = res.ok ? `응답을 읽을 수 없어요 ${detail}` : http + detail;
  const result = await report({ ok: false, status: res.status, error: `사용량 조회 실패 (GitHub Actions): ${reason}` });
  throw failure(`사용량 조회 실패: ${res.ok ? "응답이 JSON이 아님" : http.trim() || detail}`, result);
}

try {
  await main();
} catch (err) {
  const code = err?.cause?.code;
  const message = code === "ENOTFOUND" ? "주소를 찾을 수 없음(ENOTFOUND). WORKER_URL을 확인해 주세요." : err.message + (code ? ` (${code})` : "");
  if (err.repeat) console.log(`::warning::${message} (이미 알린 오류라 실행은 성공으로 끝내요)`);
  else {
    console.error(message);
    process.exitCode = 1;
  }
}

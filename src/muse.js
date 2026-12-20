// Muse 앱(Meta의 개인 에이전트, muse.ai)의 구독 사용량.
// muse.ai 설정 → 사용량 화면이 부르는 Next.js 서버 액션(fetchSubscriptionAction)의 응답을 써요.
// 비공식 경로라 Meta가 바꾸면 갱신해야 해요. 조회는 GitHub Actions(scripts/muse-relay.mjs)가 해요.
export const ERROR_MESSAGES = {
  not_configured: "GitHub Actions Secret에 MUSE_COOKIE를 등록하고 중계를 한 번 실행해 주세요.",
  auth: "Muse 로그인이 만료됐어요. muse.ai에 다시 로그인한 뒤 MUSE_COOKIE를 갱신해 주세요.",
  rate_limit: "Muse 조회가 너무 잦아요. 다음 자동 갱신을 기다려 주세요.",
  unavailable: "Muse 서버에 연결할 수 없어요. 다음 갱신 때 다시 시도해요.",
  schema: "Muse 응답을 해석하지 못했어요. Meta가 사용량 화면을 바꿨을 수 있어요. 다음 갱신에도 계속되면 확인이 필요해요.",
  no_quota: "이 Muse 계정에서는 사용 한도 정보가 제공되지 않았어요.",
  cookie_format: "MUSE_COOKIE 형식을 확인해 주세요. Safari 확장 프로그램에서 muse.ai 사이트를 JSON 또는 Header String으로 내보내 그대로 등록하세요.",
};

export class MuseError extends Error {
  constructor(code) {
    super(ERROR_MESSAGES[code] || ERROR_MESSAGES.unavailable);
    this.code = code in ERROR_MESSAGES ? code : "unavailable";
  }
}

const MAX_TS = 4102444800; // 2100-01-01
const cleanPlan = (v) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, 30) : null);
const cleanReset = (v) => (Number.isSafeInteger(v) && v > 0 && v < MAX_TS ? v : null);
const cleanTokens = (v) => (Number.isFinite(v) && v >= 0 && v < 1e15 ? Math.floor(v) : null);

const TOKENS_PER_TOPUP_UNIT = 25;

// 서버 액션 응답(RSC 텍스트)에서 { success, subscription } 행을 찾아요.
export function parseActionResponse(text) {
  if (typeof text !== "string") throw new MuseError("schema");
  for (const line of text.split("\n")) {
    const at = line.indexOf(":");
    if (at < 1) continue;
    let value;
    try { value = JSON.parse(line.slice(at + 1)); } catch { continue; }
    if (value && typeof value === "object" && !Array.isArray(value) && "success" in value) return value;
  }
  throw new MuseError("schema");
}

// 구독 정보에서 사용량에 필요한 값만 꺼내요. (계정·결제 정보는 버려요)
export function normalize(result) {
  if (!result || result.success !== true || !result.subscription || typeof result.subscription !== "object") throw new MuseError("schema");
  const sub = result.subscription;
  const usage = sub.usage;
  if (!usage || typeof usage !== "object") throw new MuseError("no_quota");
  const pct = usage.percentUsed;
  // 웹 화면도 METERED일 때만 막대를 그려요. 실제 0은 유효해요.
  if (usage.state !== "METERED" || typeof pct !== "number" || !Number.isFinite(pct) || pct < 0) throw new MuseError("no_quota");
  const out = {
    windows: [{ id: "weekly", label: "주간", used_percent: Math.min(100, pct), resets_at: cleanReset(usage.resetsAt) }],
    plan: cleanPlan(sub.tier?.name),
  };
  // 웹 화면은 topupBalance에 25를 곱해 토큰 수로 보여줘요. (muse.ai 스크립트의 변환과 같아요)
  const balance = cleanTokens(sub.topupBalance);
  const topup = balance ? cleanTokens(balance * TOKENS_PER_TOPUP_UNIT) : null;
  if (topup) out.topup_tokens = topup;
  return out;
}

// 중계 서버가 보낸 자료도 다시 검증하고 허용한 필드만 저장해요.
export function validateUsage(data) {
  const w = Array.isArray(data?.windows) && data.windows.length === 1 ? data.windows[0] : null;
  if (!w || w.id !== "weekly" || typeof w.used_percent !== "number" || !Number.isFinite(w.used_percent) || w.used_percent < 0 || w.used_percent > 100) throw new MuseError("schema");
  if (w.resets_at !== null && cleanReset(w.resets_at) === null) throw new MuseError("schema");
  if (data.plan !== null && data.plan !== undefined && cleanPlan(data.plan) === null) throw new MuseError("schema");
  if (data.topup_tokens !== undefined && cleanTokens(data.topup_tokens) === null) throw new MuseError("schema");
  const out = {
    windows: [{ id: "weekly", label: "주간", used_percent: w.used_percent, resets_at: w.resets_at }],
    plan: cleanPlan(data.plan),
  };
  if (data.topup_tokens) out.topup_tokens = cleanTokens(data.topup_tokens);
  return out;
}

// muse.ai 쿠키만 골라요. (내보낸 JSON에 다른 사이트 쿠키가 섞여 있어도 보내지 않아요)
export function parseMuseCookies(raw, now = Date.now() / 1000) {
  const fail = () => { throw new MuseError("cookie_format"); };
  if (typeof raw !== "string" || raw.length > 64000) return fail();
  const text = raw.trim();
  const validName = (name) => typeof name === "string" && /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name);
  const validValue = (value) => typeof value === "string" && /^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]*$/.test(value);
  if (!text) return fail();
  if (!text.startsWith("[")) {
    if (/[\r\n]/.test(text) || /^cookie\s*:/i.test(text)) return fail();
    const parts = text.split(";").map((part) => part.trim()).filter(Boolean);
    for (const part of parts) {
      const at = part.indexOf("=");
      if (at < 1 || !validName(part.slice(0, at)) || !validValue(part.slice(at + 1))) return fail();
    }
    return withDisplayCookies(parts).join("; ");
  }
  let items;
  try { items = JSON.parse(text); } catch { return fail(); }
  if (!Array.isArray(items) || !items.length || items.length > 300) return fail();
  const selected = [];
  for (const cookie of items) {
    if (!cookie || typeof cookie !== "object" || typeof cookie.domain !== "string") return fail();
    const domain = cookie.domain.toLowerCase().replace(/^\./, "");
    if (domain !== "muse.ai") continue;
    if (cookie.partitionKey) continue;
    if (cookie.session !== true && cookie.expirationDate != null) {
      if (typeof cookie.expirationDate !== "number" || !Number.isFinite(cookie.expirationDate)) return fail();
      if (cookie.expirationDate <= now) continue;
    }
    if (!validName(cookie.name) || !validValue(cookie.value)) return fail();
    selected.push(cookie.name + "=" + cookie.value);
  }
  if (!selected.length) return fail();
  return withDisplayCookies(selected).join("; ");
}

// dpr(화면 배율)·wd(창 크기)는 브라우저가 스스로 다시 만드는 화면 정보 쿠키예요. 내보낸 뒤 7일이면 만료되는데,
// 이 둘이 없으면 Muse가 로그인 요청을 401로 거절해요. 그래서 없으면 아이폰 Safari와 같은 값으로 채워요.
const DISPLAY_COOKIES = [["dpr", "3"], ["wd", "390x844"]];
function withDisplayCookies(list) {
  const names = new Set(list.map((c) => c.slice(0, c.indexOf("="))));
  return [...list, ...DISPLAY_COOKIES.filter(([name]) => !names.has(name)).map(([name, value]) => name + "=" + value)];
}

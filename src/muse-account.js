import { tokenStore } from "./tokens.js";
import { AuthExpiredError } from "./util.js";
import { requestMint, normalizeMint, shapeOf } from "./muse-account-protocol.js";

// Muse를 Meta 계정으로 연결해요. 로그인 대기와 토큰 갱신은 저장소(Durable Object)가 한 줄로 처리해요.
export const startLogin = (env) => tokenStore(env).deviceLogin("muse", "start");
export const pollLogin = (env) => tokenStore(env).deviceLogin("muse", "poll");
export const disconnect = (env) => tokenStore(env).deviceLogin("muse", "disconnect");

export async function fetchUsage(env) {
  const store = tokenStore(env);
  let tokens = await store.fresh("muse");
  if (!tokens) return null;
  let response = await requestMint(tokens);
  if (response.status === 401) {
    tokens = await store.fresh("muse", { force: true, failedAccess: tokens.access_token });
    if (!tokens) return null;
    response = await requestMint(tokens);
  }
  if (response.status === 401) throw new AuthExpiredError("Meta 로그인이 만료됐어요 (HTTP 401)");
  if (response.status === 429) throw new Error("Muse 조회가 너무 잦아요. 다음 자동 갱신을 기다려 주세요.");
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    // 결제수단·구독이 없다는 거절(403)에도 구독 사용량이 같이 오면 그 값을 써요.
    if (data && typeof data === "object" && data.subs_usage) return normalizeMint(data);
    const text = typeof data?.detail === "string" ? data.detail : typeof data?.title === "string" ? data.title : "";
    const err = new Error(`사용량 조회 실패: HTTP ${response.status}${text ? " " + text.replace(/\s+/g, " ").slice(0, 80) : ""}`);
    // '원본 응답'에서 거절 응답의 모양을 볼 수 있게 남겨요. (긴 글자와 이메일 같은 값은 가려요)
    err.raw = { status: response.status, body: shapeOf(data) };
    throw err;
  }
  return normalizeMint(data);
}

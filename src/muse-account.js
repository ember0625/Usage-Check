import { tokenStore } from "./tokens.js";
import { AuthExpiredError } from "./util.js";
import { requestMint, normalizeMint } from "./muse-account-protocol.js";

// Muse를 Meta 계정으로 연결해요. 로그인 대기와 토큰 갱신은 저장소(Durable Object)가 한 줄로 처리해요.
export const startLogin = (env) => tokenStore(env).deviceLogin("muse", "start");
export const pollLogin = (env) => tokenStore(env).deviceLogin("muse", "poll");
export const disconnect = (env) => tokenStore(env).deviceLogin("muse", "disconnect");

async function detail(response) {
  const data = await response.json().catch(() => null);
  const text = typeof data?.detail === "string" ? data.detail : typeof data?.title === "string" ? data.title : "";
  return text ? " " + text.replace(/\s+/g, " ").slice(0, 80) : "";
}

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
  if (!response.ok) throw new Error(`사용량 조회 실패: HTTP ${response.status}${await detail(response)}`);
  return normalizeMint(await response.json().catch(() => null));
}

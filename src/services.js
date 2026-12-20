// 서비스 목록. 서비스를 새로 붙이거나 뺄 때는 여기부터 고쳐요.
// 서버(index.js), 토큰 저장소(tokens.js), 대시보드(page.js), 위젯(widget.js)이 모두 이 목록을 써요.
// 배열 순서가 기본 표시 순서예요. (사용자는 대시보드의 '표시할 서비스'에서 바꿀 수 있어요)
//
// login  연결 방식
//   "paste"  새 탭의 로그인 페이지에 나온 코드(또는 주소)를 붙여넣어요 (claude.js, gemini.js, antigravity.js)
//   "device" 화면의 코드를 서비스 페이지에서 승인해요 (codex.js, grok.js, muse-account.js)
// relay  GitHub Actions 중계로 조회해요. (Codex는 RELAY_SECRET이 있을 때만)
//        중계가 아닌 서비스는 Cloudflare가 직접 조회해요.
// cookie 예전 방식: GitHub Secret에 쿠키를 넣고 GitHub Actions가 조회해요 (muse.js, scripts/muse-relay.mjs)
//        계정을 연결하지 않았을 때만 이 값을 보여줘요. 연결하면 이 값의 추가 토큰만 더해요.
// weeklyOnly  5시간 한도 없이 주간 한도만 있어요. 위젯에서 5시간 칸을 비워 둬요.
// widgetGroup 한도 그룹이 여럿인 서비스에서 위젯에 보여줄 그룹이에요. (대시보드에는 모두 나와요)
// color  로고를 못 불러올 때 대신 보여줄 점 색이에요.
export const SERVICES = [
  { id: "claude", title: "Claude", color: "#D97757", login: "paste" },
  { id: "codex", title: "Codex", color: "#2DC8A8", login: "device", relay: true },
  // Gemini 앱 구독 한도. Gemini 데스크톱 앱과 같은 Google 로그인으로 Cloudflare가 직접 조회해요 (gemini.js)
  { id: "gemini", title: "Gemini", color: "#8AB4F8", login: "paste" },
  { id: "grok", title: "Grok", color: "#F2F3F5", login: "device", weeklyOnly: true },
  // Antigravity는 Gemini와 Claude·GPT 한도가 따로 있어요. 위젯에는 Gemini만 보여줘요.
  { id: "antigravity", title: "Antigravity", color: "#4285F4", login: "paste", widgetGroup: "Gemini" },
  // Muse 앱(Meta의 개인 에이전트)은 주간 한도만 있어요. Meta 계정으로 연결해요 (muse-account.js)
  { id: "muse", title: "Muse", color: "#0064E0", login: "device", cookie: "MUSE_COOKIE", weeklyOnly: true },
];

export const SERVICE_IDS = SERVICES.map((s) => s.id);

export function service(id) {
  return SERVICES.find((s) => s.id === id);
}

/** 연결 방식이 kind인 서비스 이름들 */
export function idsWithLogin(kind) {
  return SERVICES.filter((s) => s.login === kind).map((s) => s.id);
}

/** 로그인 토큰을 저장소(Durable Object)에 두는 서비스 */
export const TOKEN_SERVICES = SERVICES.map((s) => s.id);

/** 중계를 쓰는 서비스 */
export const RELAY_SERVICES = SERVICES.filter((s) => s.relay).map((s) => s.id);

/** GitHub Secret의 쿠키로 GitHub Actions가 조회할 수도 있는 서비스 (Muse) */
export const SECRET_SERVICES = SERVICES.filter((s) => s.cookie).map((s) => s.id);

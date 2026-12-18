// iPhone Scriptable용 확인 도구: 쿠키를 내보내지 않고 Scriptable 안의 브라우저(WebView)에
// Google 로그인을 해 두고, 그 페이지 안에서 Gemini 사용량을 조회해 봐요.
// npm run build:webviewcheck로 단일 파일(mobile/Gemini-WebView-Check.js)을 생성합니다.
// 로그인 정보는 Scriptable 앱의 브라우저 저장소에만 남고, 어디에도 전송하거나 출력하지 않아요.
import { GeminiError, normalize, usageUrl } from "../src/gemini.js";

const USAGE_PAGE = "https://gemini.google.com/usage";
const LOGIN_PAGE = "https://accounts.google.com/ServiceLogin?continue=" + encodeURIComponent(USAGE_PAGE);

async function show(title, message, actions = ["확인"]) {
  const alert = new Alert();
  alert.title = title;
  alert.message = message;
  for (const action of actions) alert.addAction(action);
  return alert.presentAlert();
}

// Gemini 페이지 안에서(같은 출처) 조회해요. 브라우저가 로그인 쿠키를 모두 직접 붙여요.
async function queryInPage() {
  const wv = new WebView();
  await wv.loadURL(USAGE_PAGE);
  const raw = await wv.evaluateJavaScript(`(async () => {
    const host = location.hostname;
    try {
      const r = await fetch(${JSON.stringify(usageUrl())}, { credentials: "same-origin", headers: { Accept: "application/json" } });
      completion(JSON.stringify({ host, status: r.status, text: await r.text() }));
    } catch (e) {
      completion(JSON.stringify({ host, status: 0, text: "" }));
    }
  })();
  0;`, true); // 마지막 값이 Promise면 Scriptable이 받을 수 없어서 숫자로 끝내요. 결과는 completion()으로 받아요.
  try { return JSON.parse(raw); } catch { return { host: "", status: 0, text: "" }; }
}

function describe(result) {
  if (result.host !== "gemini.google.com") return { ok: false, why: "로그인 화면으로 이동했어요 (로그인 안 됨)" };
  if (result.status !== 200) return { ok: false, why: "Google 응답 HTTP " + (result.status || "알 수 없음") };
  try { return { ok: true, usage: normalize(result.text) }; }
  catch (error) {
    if (error instanceof GeminiError && error.code === "auth") return { ok: false, why: "Google이 로그인 안 된 계정으로 응답했어요" };
    return { ok: false, why: error instanceof GeminiError ? error.message : "사용량 응답을 해석하지 못했어요" };
  }
}

async function success(usage, intro) {
  const lines = usage.windows.map((w) => w.label + ": " + Math.round(w.used_percent) + "% 사용" +
    (w.resets_at ? "\n초기화: " + new Date(w.resets_at * 1000).toLocaleString("ko-KR") : ""));
  await show("Scriptable 조회 성공", intro + "\n\n" + lines.join("\n\n") + "\n\nGemini 사용량 화면의 수치와 같은지 비교해 주세요.");
}

async function main() {
  let result = describe(await queryInPage());
  if (result.ok) return success(result.usage, "이미 로그인돼 있어요.");

  const go = await show("Google 로그인 필요",
    "다음 화면에서 Gemini에 쓰는 Google 계정으로 로그인해 주세요.\n\n로그인 후 Gemini 사용량 화면이 보이면 왼쪽 위 '닫기'를 눌러 주세요. 그러면 바로 조회해 볼게요.\n\n(" + result.why + ")",
    ["로그인하기", "취소"]);
  if (go !== 0) return;
  const login = new WebView();
  await login.loadURL(LOGIN_PAGE);
  await login.present(true);

  result = describe(await queryInPage());
  if (result.ok) return success(result.usage, "로그인을 확인했어요.");
  await show("조회 실패", result.why + "\n\n로그인 화면에서 Google이 '안전하지 않은 브라우저' 같은 문구를 보여줬다면 그 문구도 알려주세요.");
}

await main();
Script.complete();

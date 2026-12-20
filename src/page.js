import { BRAND_LOGOS } from "./brand-logos.js";
import { SERVICES as SERVICE_LIST } from "./services.js";

export const ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#111113"/><rect x="14" y="34" width="9" height="18" rx="3" fill="#D97757"/><rect x="28" y="22" width="9" height="30" rx="3" fill="#2DC8A8"/><rect x="42" y="12" width="9" height="40" rx="3" fill="#8B8E96"/></svg>';

// 다크 대시보드 테마: 한 가지 회색 계열과 파란 강조색 하나, 테두리 대신 더 밝은 면으로 깊이를 줘요.
// 캔버스 #111113 → 카드 #1a1a1d → 올라온 면 #26262a → 안쪽 우물 #0c0c0e.
// 사용량 색은 iOS 배터리 위젯과 같은 시스템 색(다크 모드)이에요: 초록·노랑·빨강.
// 막대 바탕은 systemGray4(#3A3A3C), 지나간 기간 음영은 systemGray3(#48484A)예요. (위젯 색은 src/widget.js의 C와 같아요.)
const STYLE = `
:root {
  color-scheme: dark;
  --canvas: #111113; --surface: #1a1a1d; --raised: #26262a; --well: #0c0c0e;
  --ink-1: rgba(255,255,255,.05); --ink-2: rgba(255,255,255,.07); --ink-3: rgba(255,255,255,.1); --ink-4: rgba(255,255,255,.13);
  --line: rgba(255,255,255,.08); --line-faint: rgba(255,255,255,.05);
  --text-strong: #ececee; --text-body: #c4c4c8; --text: #9d9da1; --text-faint: #808086;
  --accent: #3b82f6; --accent-hover: #2f74e6; --accent-soft: rgba(59,130,246,.18); --accent-text: #7fb0fa;
  --track: #3A3A3C; --shade: #48484A; --ok: #30D158; --warn: #FFD60A; --bad: #FF453A;
  --danger: #E8857A; --danger-text: #F09A8F;
  --font: 'Pretendard Variable', Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", "Segoe UI", Roboto, sans-serif;
  --mono: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace;
}
* { box-sizing: border-box; }
html, body { margin: 0; background: var(--canvas); }
body { -webkit-font-smoothing: antialiased; -webkit-text-size-adjust: 100%; word-break: keep-all; overflow-wrap: anywhere; }
a { color: var(--accent-text); text-underline-offset: 3px; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes fadein { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
main {
  min-height: 100vh; max-width: 56rem; margin: 0 auto;
  padding: max(32px, calc(env(safe-area-inset-top) + 16px)) 16px max(48px, calc(env(safe-area-inset-bottom) + 24px));
  font-family: var(--font); color: var(--text-body); font-variant-numeric: tabular-nums;
}
button { font-family: inherit; cursor: pointer; }
button:disabled { cursor: default; }

/* 헤더: 글자 워드마크와 회색 면 버튼 */
.top { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 20px; padding-bottom: 16px; border-bottom: 1px solid var(--line); }
.top-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
h1 { margin: 0; font-size: 24px; font-weight: 650; letter-spacing: -0.02em; line-height: 1.25; color: var(--text-strong); }
.subtitle { margin: 0; font-size: 12px; font-weight: 500; color: var(--text-faint); }
.refresh {
  flex: none; display: flex; align-items: center; gap: 7px; height: 36px; padding: 0 12px;
  background: var(--ink-2); border: 0; border-radius: 8px; color: var(--text);
  font-size: 13px; font-weight: 550; line-height: 1; transition: background .15s;
}
.refresh:hover { background: var(--ink-3); color: var(--text-strong); }
.refresh:active { background: var(--ink-4); }
.spinner {
  width: 12px; height: 12px; border-radius: 50%; display: inline-block;
  border: 1.5px solid rgba(255,255,255,.2); border-top-color: var(--text-body); animation: spin .7s linear infinite;
}

/* 카드: 채움만, 테두리·그라데이션 없음 */
.cards { display: flex; flex-direction: column; gap: 8px; }
.card { background: var(--surface); border-radius: 12px; padding: 16px; }
.card-head { display: flex; align-items: center; gap: 8px; }
.dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
.logo { width: 22px; height: 22px; border-radius: 6px; flex: none; display: block; }
h2 { margin: 0; font-size: 16px; font-weight: 600; letter-spacing: -0.01em; color: var(--text-strong); flex: 1; }
.badge {
  display: inline-flex; align-items: center; height: 22px; padding: 0 8px; border-radius: 999px;
  background: var(--ink-2); color: var(--text); font-size: 12px; font-weight: 550; line-height: 1; white-space: nowrap;
}

.windows { display: flex; flex-direction: column; gap: 20px; margin-top: 16px; }
.win { display: flex; flex-direction: column; gap: 8px; }
.win-top { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.win-label { font-size: 13px; font-weight: 550; color: var(--text); }
.pct { display: flex; align-items: baseline; gap: 1px; transition: color .3s; }
.pct-num { font-size: 28px; font-weight: 650; letter-spacing: -0.03em; line-height: 1; }
.pct-sign { font-size: 15px; font-weight: 550; }
.bar { position: relative; height: 6px; border-radius: 3px; background: var(--track); overflow: hidden; }
.shade { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 3px; background: var(--shade); }
.fill { position: relative; height: 100%; border-radius: 3px; transition: width .6s cubic-bezier(.2,.7,.2,1); }
.period-elapsed { color: var(--text-faint); font-size: 12px; text-align: right; }
.win-bottom { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; }
.win-left { color: var(--text-body); }
.win-at { color: var(--text-faint); }

.foot { margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--line-faint); display: flex; flex-direction: column; gap: 8px; }
.meta { font-size: 12px; color: var(--text-faint); }
.foot-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 32px; }
.text-btn {
  display: flex; align-items: center; gap: 7px; padding: 6px 0; background: none; border: 0;
  color: var(--text); font-size: 13px; font-weight: 550;
}
.text-btn:hover { color: var(--text-strong); }
/* 펼치기 셰브런 (SVG 마스크) */
.tri {
  display: inline-block; flex: none; width: 16px; height: 16px; background: currentColor;
  -webkit-mask: var(--chev) center / 16px no-repeat; mask: var(--chev) center / 16px no-repeat;
  --chev: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none'%3E%3Cpath d='M4 6l4 4 4-4' stroke='black' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  transition: transform .15s ease;
}
.tri.open { transform: rotate(180deg); }
.disc-btn {
  min-height: 32px; padding: 0 12px; background: var(--ink-2); border: 0; border-radius: 8px;
  color: var(--text); font-size: 13px; font-weight: 550;
}
.disc-btn:hover { color: var(--danger); background: rgba(232,133,122,.12); }
.confirm { display: flex; align-items: center; gap: 6px; animation: fadein .18s ease-out; }
.confirm-q { font-size: 13px; color: var(--text); margin-right: 4px; }
.chip { height: 30px; padding: 0 11px; border: 0; border-radius: 8px; font-size: 13px; font-weight: 550; }
.chip.cancel { background: var(--ink-2); color: var(--text-body); }
.chip.cancel:hover { background: var(--ink-3); }
.chip.danger { background: rgba(232,133,122,.16); color: var(--danger-text); font-weight: 600; }
pre.raw {
  margin: 0 0 6px; padding: 12px; background: var(--well); border-radius: 8px;
  font: 11.5px/1.6 var(--mono); color: var(--text); overflow: auto; max-height: 220px;
  animation: fadein .18s ease-out;
}

.status-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 14px; padding-bottom: 6px; }
.status-text { font-size: 14px; color: var(--text-faint); }
.primary-sm {
  height: 34px; padding: 0 14px; background: var(--accent); border: 0; border-radius: 8px; color: #fff;
  font-size: 13px; font-weight: 600; text-decoration: none; display: inline-flex; align-items: center; flex: none;
}
.primary {
  width: 100%; height: 46px; background: var(--accent); border: 0; border-radius: 8px; color: #fff;
  font-size: 15px; font-weight: 600; text-decoration: none; display: flex; align-items: center; justify-content: center;
}
.primary:hover, .primary-sm:hover { background: var(--accent-hover); }
.primary:disabled { opacity: .5; }
.secondary {
  width: 100%; height: 46px; background: var(--ink-2); border: 0; border-radius: 8px; color: var(--text-body);
  font-size: 15px; font-weight: 550; text-decoration: none; display: flex; align-items: center; justify-content: center;
}
.secondary:hover { background: var(--ink-3); color: var(--text-strong); }

.panel { margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 12px; animation: fadein .18s ease-out; }
.steps { margin: 0; padding-left: 20px; font-size: 14px; line-height: 1.55; color: var(--text-body); }
.steps li + li { margin-top: 4px; }
/* 글자 입력칸만. 스위치(체크박스)는 빼요: 최소 높이가 걸리면 스위치가 세로로 늘어나요. */
textarea, input:not([type="checkbox"]) {
  width: 100%; min-height: 44px; font: inherit; font-size: 16px; padding: 12px 14px; border-radius: 8px;
  border: 1px solid var(--line); background: var(--surface); color: var(--text-strong); outline: none;
}
textarea:focus, input:not([type="checkbox"]):focus { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
.code {
  font: 600 28px/1.2 var(--mono); letter-spacing: .12em; text-align: center; color: var(--text-strong);
  padding: 14px; background: var(--well); border-radius: 8px; user-select: all;
}
.note { font-size: 13px; color: var(--text-faint); }
.err { font-size: 13px; color: var(--bad); word-break: break-word; }
.empty { margin-top: 18px; font-size: 14px; color: var(--text-faint); }

.toggle-list { display: flex; flex-direction: column; }
.toggle-row { display: flex; align-items: center; gap: 10px; min-height: 52px; }
.toggle-row + .toggle-row { border-top: 1px solid var(--line-faint); }
.toggle-row .logo, .toggle-row .toggle-name { transition: opacity .25s ease; }
.toggle-row.off .logo, .toggle-row.off .toggle-name { opacity: .4; }
.slot { width: 18px; flex: none; text-align: center; font-size: 13px; font-weight: 600; color: var(--text-faint); }
.toggle-name { flex: 1; min-width: 0; font-size: 15px; font-weight: 600; color: var(--text-strong); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.order-btn {
  width: 34px; height: 34px; flex: none; border: 0; border-radius: 8px; padding: 0;
  background: var(--ink-2); color: var(--text); font-size: 15px; line-height: 1;
}
.order-btn:hover { background: var(--ink-3); color: var(--text-strong); }
.order-btn:active { background: var(--ink-4); }
.order-btn:disabled { opacity: .25; }
/* iOS 설정 앱 같은 켜기/끄기 스위치 (기본 체크박스는 아이폰에서 검은 네모로 보여요)
   동그라미는 살짝 튕기듯 미끄러지고, 누르고 있는 동안은 옆으로 늘어나요. (아이폰 스위치와 같은 동작) */
.switch {
  -webkit-appearance: none; appearance: none; position: relative; flex: none; margin: 0 0 0 4px; padding: 0; border: 0;
  width: 51px; height: 31px; min-height: 0; border-radius: 999px; background: var(--track); cursor: pointer;
  transition: background-color .3s ease; -webkit-tap-highlight-color: transparent;
}
.switch::before {
  content: ""; position: absolute; top: 2px; left: 2px; width: 27px; height: 27px; border-radius: 999px;
  background: #fff; box-shadow: 0 3px 8px rgba(0,0,0,.15), 0 3px 1px rgba(0,0,0,.06);
  transition: transform .35s cubic-bezier(.3,1.3,.5,1), width .2s ease;
}
.switch:checked { background: var(--ok); }
.switch:checked::before { transform: translateX(20px); }
.switch:active::before { width: 33px; }
.switch:checked:active::before { transform: translateX(14px); }
@media (prefers-reduced-motion: reduce) { .switch, .switch::before, .toggle-row .logo, .toggle-row .toggle-name { transition: none; } }
.widget-head { display: flex; align-items: center; gap: 8px; width: 100%; background: none; border: 0; padding: 0; color: inherit; text-align: left; }
.widget-head .tri { color: var(--text-faint); }

.bottom { display: flex; justify-content: center; margin-top: 24px; }
.bottom .text-btn { min-height: 36px; padding: 0 12px; border-radius: 8px; background: var(--ink-2); }
.bottom .text-btn:hover { background: var(--ink-3); }
.login { display: flex; flex-direction: column; gap: 12px; }

/* 넓은 화면: 서비스 카드 2열, 설정 카드는 한 줄 전체 */
@media (min-width: 760px) {
  .cards { display: grid; grid-template-columns: 1fr 1fr; align-items: start; }
  .card:has(.widget-head) { grid-column: 1 / -1; }
  main > .card { max-width: 28rem; }
}
`;

const SCRIPT = `
const $ = (s) => document.querySelector(s);
const BRAND_LOGOS = ${JSON.stringify(BRAND_LOGOS)};
// 서비스 목록은 services.js 한 곳에서 와요. (이름·색·연결 방식)
const SERVICE_LIST = ${JSON.stringify(SERVICE_LIST)};
const PROVIDERS = Object.fromEntries(SERVICE_LIST.map((s) => [s.id, { ...s, logo: BRAND_LOGOS[s.id] }]));
// GitHub Actions 결과를 기다릴 수 있는 서비스 (Codex, 쿠키로 조회하는 Muse)
const RELAY_SERVICES = SERVICE_LIST.filter((s) => s.relay || s.cookie).map((s) => s.id);
let state = null;

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== "/api/login") { location.reload(); throw new Error("로그인이 필요해요"); }
  if (!res.ok) throw new Error(data.error || ("HTTP " + res.status));
  return data;
}

function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k === "style") n.setAttribute("style", v);
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) n.append(c);
  return n;
}

// 화면에 보이는 숫자(반올림)와 같은 값으로 색을 정해요. (49.6%가 "50%"로 보이면서 초록이 되지 않게)
function levelColor(p) {
  const shown = Math.round(p);
  if (shown >= 80) return "var(--bad)";
  if (shown >= 50) return "var(--warn)";
  return "var(--ok)";
}

function fmtLeft(sec) {
  const m = Math.max(0, Math.round(sec / 60)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d) return d + "일 " + h + "시간";
  if (h) return h + "시간 " + mm + "분";
  return mm + "분";
}

function fmtAt(ts) {
  return new Date(ts * 1000).toLocaleString("ko-KR", { month: "numeric", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit" });
}

function ago(ts) {
  const m = Math.floor((Date.now() / 1000 - ts) / 60);
  if (m < 1) return "방금 전";
  if (m < 60) return m + "분 전";
  return Math.floor(m / 60) + "시간 전";
}

// 한도 주기 길이(초). 라벨로 알아내요: "5시간", "주간", "주간 (Opus)" 등.
function period(label) {
  const s = String(label || "");
  if (s.includes("주간")) return 7 * 86400;
  const m = s.match(/(\\d+)(일|시간|분)/);
  return m ? Number(m[1]) * { 일: 86400, 시간: 3600, 분: 60 }[m[2]] : null;
}

function renderWindow(w) {
  const p = Math.max(0, Math.min(100, w.used_percent));
  const color = levelColor(p);
  return el("div", { class: "win" },
    el("div", { class: "win-top" },
      el("span", { class: "win-label" }, w.label),
      el("span", { class: "pct", style: "color:" + color },
        el("span", { class: "pct-num" }, String(Math.round(w.used_percent))),
        el("span", { class: "pct-sign" }, "%"))),
    el("div", { class: "bar" },
      el("div", { class: "shade", "data-label": w.label, "data-until": w.resets_at || "" }),
      el("div", { class: "fill", style: "width:" + (p ? "max(" + p + "%, 6px)" : "0%") + ";background:" + color })),
    el("div", { class: "win-bottom" },
      el("span", { class: "win-left", "data-reset": w.resets_at || "" }),
      el("span", { class: "win-at" }, w.resets_at ? fmtAt(w.resets_at) : "")),
    el("span", { class: "period-elapsed", hidden: true }));
}

function tickResets() {
  const now = Date.now() / 1000;
  document.querySelectorAll(".shade").forEach((shade) => {
    const length = period(shade.dataset.label);
    const left = Number(shade.dataset.until) - now;
    const elapsed = length && left > 0 ? Math.max(0, 1 - left / length) : null;
    shade.style.width = elapsed === null ? "0%" : (elapsed * 100).toFixed(2) + "%";
    const caption = shade.closest(".win").querySelector(".period-elapsed");
    caption.hidden = elapsed === null;
    caption.textContent = elapsed === null ? "" : "기간 " + Math.round(elapsed * 100) + "% 지남";
  });
  document.querySelectorAll("[data-reset]").forEach((n) => {
    const t = Number(n.dataset.reset);
    n.textContent = t ? (t - now <= 0 ? "곧 초기화" : fmtLeft(t - now) + " 후 초기화") : "초기화 시각 정보 없음";
  });
}

// ---- 화면 상태 ----
// 다시 그려도 입력값·열림 상태가 유지되도록 여기에 보관해요.
const ui = { raw: {}, confirm: null, refreshing: false, widgetOpen: false, servicesOpen: false, servicesMsg: "" };
const SERVICES = SERVICE_LIST.map((s) => s.id);
const flows = { paste: {}, device: {} };

// ---- Claude·Gemini·Antigravity 연결 (코드 붙여넣기 방식) ----
// 새 탭에서 로그인하면 그 페이지에 코드가 나와요. 그 코드를 이 화면에 붙여넣어요.
// (Gemini는 코드 대신 로그인 뒤 열리는 http://localhost… 주소 전체를 붙여넣어요)

const PASTE = {
  claude: {
    site: "Claude",
    steps: ["새 탭에서 Claude에 로그인하고 승인하세요.", "화면에 나오는 코드를 복사하세요.", "이 탭으로 돌아와 붙여넣고 '연결 완료'를 누르세요."],
  },
  gemini: {
    site: "Google",
    steps: ["새 탭에서 Gemini 구독에 쓰는 Google 계정으로 로그인하고 허용하세요.", "마지막에 '사이트에 연결할 수 없음' 화면이 나오면 정상이에요. 주소창을 눌러 http://localhost로 시작하는 주소 전체를 복사하세요.", "이 탭으로 돌아와 붙여넣고 '연결 완료'를 누르세요."],
    placeholder: "여기에 http://localhost… 주소를 붙여넣기",
    note: "참고: Gemini 앱인 것처럼 조회하는 비공식 방식이라 Google 약관 위반으로 볼 수 있어요. 또 이 로그인 토큰은 Gemini 말고도 여러 Google 권한을 받을 수 있어요. 토큰은 Cloudflare에만 저장되고, '연결 해제'를 누르면 Google에서도 폐기돼요.",
  },
  antigravity: {
    site: "Google",
    steps: ["새 탭에서 Antigravity에 쓰는 Google 계정으로 로그인하고 허용하세요.", "Antigravity 페이지에 나오는 코드를 복사하세요. (코드가 안 보이면 주소창의 주소 전체를 복사해도 돼요)", "이 탭으로 돌아와 붙여넣고 '연결 완료'를 누르세요."],
    note: "참고: Antigravity 약관은 이 방식(로그인 토큰을 다른 도구에서 쓰기)을 허용하지 않아요. 조회만 하지만 Antigravity 이용이 정지될 수 있어요.",
  },
};
for (const name of Object.keys(PASTE)) {
  flows.paste[name] = { open: false, draft: "", msg: "", busy: false };
  try { flows.paste[name].open = sessionStorage.getItem("pasteOpen:" + name) === "1"; } catch (e) {}
}
const anyPaste = (key) => Object.values(flows.paste).some((f) => f[key]);

function setPasteOpen(name, v) {
  flows.paste[name].open = v;
  try { sessionStorage.setItem("pasteOpen:" + name, v ? "1" : "0"); } catch (e) {}
}

function loginUrl(name) {
  return (state[name] && state[name].login_url) || "/" + name + "/login";
}

function pasteButton(name, label) {
  return el("a", {
    class: "primary-sm", href: loginUrl(name), target: "_blank", rel: "noopener",
    onclick: () => { setPasteOpen(name, true); setTimeout(render, 0); },
  }, label);
}

function pastePanel(name) {
  const f = flows.paste[name];
  if (!f.open) return null;
  const input = el("textarea", { rows: "3", placeholder: PASTE[name].placeholder || "여기에 코드를 붙여넣기" });
  input.value = f.draft;
  input.addEventListener("input", () => { f.draft = input.value; });
  return el("div", { class: "panel" },
    el("ol", { class: "steps" }, PASTE[name].steps.map((t) => el("li", {}, t))),
    input,
    el("button", { class: "primary", disabled: f.busy, onclick: () => finishPaste(name) }, f.busy ? "연결 중…" : "연결 완료"),
    el("a", { class: "secondary", href: loginUrl(name), target: "_blank", rel: "noopener" }, "로그인 페이지 다시 열기"),
    PASTE[name].note ? el("span", { class: "note" }, PASTE[name].note) : null,
    f.msg ? el("div", { class: "err" }, f.msg) : null);
}

async function finishPaste(name) {
  const f = flows.paste[name];
  const code = f.draft.trim();
  if (!code) { f.msg = "코드를 붙여넣어 주세요."; render(); return; }
  f.busy = true; f.msg = ""; render();
  try {
    await api("/api/" + name + "/finish", { method: "POST", body: JSON.stringify({ code }) });
    f.draft = "";
    f.busy = false;
    setPasteOpen(name, false);
    await new Promise((r) => setTimeout(r, 1500));
    await load(false);
  } catch (e) {
    f.busy = false;
    f.msg = e.message;
    render();
  }
}

// ---- Codex·Grok·Muse 연결 (기기 코드 방식) ----
// 화면에 코드를 보여주고, 각 서비스의 로그인 페이지에서 승인하면 자동으로 연결돼요.

const DEVICE = {
  codex: {
    site: "OpenAI",
    steps: ["아래 코드를 복사하세요.", "OpenAI 페이지를 열고 로그인한 뒤 코드를 입력하세요.", "승인이 끝나면 이 화면이 자동으로 바뀌어요."],
  },
  grok: {
    site: "Grok",
    steps: ["Grok 페이지를 열고 로그인하세요.", "화면의 코드가 아래 코드와 같은지 확인하고 개인 계정으로 승인하세요.", "승인이 끝나면 이 화면이 자동으로 바뀌어요."],
  },
  muse: {
    site: "Meta",
    steps: ["Meta 페이지를 열고 Muse에 쓰는 Meta 계정으로 로그인하세요.", "화면의 코드가 아래 코드와 같은지 확인하고 승인하세요.", "승인이 끝나면 이 화면이 자동으로 바뀌어요."],
    note: "참고: Meta의 Muse Code(터미널용 Muse) 로그인을 빌려 쓰는 비공식 방식이라 Meta 약관 위반으로 볼 수 있어요. 로그인 토큰은 Cloudflare에만 저장되고, '연결 해제'를 누르면 지워져요.",
  },
};

// 탭이 다시 로드돼도 승인 대기를 이어가도록 표시해 둬요. (Grok은 서버가 대기 중인 코드를 기억해요)
function rememberDevice(name, on) {
  try { if (on) sessionStorage.setItem("device:" + name, "1"); else sessionStorage.removeItem("device:" + name); } catch (e) {}
}

function devicePanel(name) {
  const f = flows.device[name];
  if (!f) return null;
  return el("div", { class: "panel" },
    el("ol", { class: "steps" }, DEVICE[name].steps.map((t) => el("li", {}, t))),
    f.user_code ? el("div", { class: "code" }, f.user_code) : null,
    f.url ? el("a", { class: "primary", href: f.url, target: "_blank", rel: "noopener noreferrer" }, DEVICE[name].site + " 로그인 열기") : null,
    el("div", { class: f.error ? "err" : "note" }, f.error || f.status),
    f.error ? el("button", { class: "secondary", onclick: () => startDevice(name) }, "다시 시도") : null,
    DEVICE[name].note ? el("span", { class: "note" }, DEVICE[name].note) : null);
}

function showDevice(name, r) {
  const f = { user_code: r.user_code, url: r.url, interval: r.interval, status: "승인을 기다리는 중…",
    started: Date.now(), expires: r.expires_at ? r.expires_at * 1000 : Date.now() + 15 * 60 * 1000 };
  flows.device[name] = f;
  rememberDevice(name, true);
  render();
  setTimeout(() => pollDevice(name, f), Math.max(3, f.interval || 5) * 1000);
}

async function startDevice(name) {
  const f = { status: "준비 중…" };
  flows.device[name] = f;
  render();
  try {
    const r = await api("/api/" + name + "/start", { method: "POST", body: "{}" });
    if (r.error) throw new Error(r.error);
    if (flows.device[name] === f) showDevice(name, r);
  } catch (e) {
    if (flows.device[name] === f) { flows.device[name] = { error: e.message }; render(); }
  }
}

// f: 이 확인을 시작한 연결 시도. 그 사이 다시 시작했거나 해제했으면 그만둬요.
async function pollDevice(name, f) {
  if (flows.device[name] !== f || f.error) return;
  if (Date.now() > f.expires) { f.error = "시간이 지났어요. 다시 시도해 주세요."; rememberDevice(name, false); render(); return; }
  try {
    const p = await api("/api/" + name + "/poll", { method: "POST", body: "{}" });
    if (flows.device[name] !== f) return;
    if (p.error && p.terminal) { f.error = p.error; rememberDevice(name, false); render(); return; }
    if (p.error) { f.status = p.error; render(); }
    else if (!p.pending) {
      delete flows.device[name];
      rememberDevice(name, false);
      await new Promise((r) => setTimeout(r, 1500));
      await load(false);
      return;
    } else {
      if (p.interval) f.interval = p.interval;
      if (f.status !== "승인을 기다리는 중…") { f.status = "승인을 기다리는 중…"; render(); }
    }
  } catch (e) { f.error = e.message; render(); return; }
  setTimeout(() => pollDevice(name, f), Math.max(3, f.interval || 5) * 1000);
}

// 탭이 다시 로드됐을 때, 승인을 기다리던 Grok·Muse 연결이 있으면 이어서 확인해요.
async function resumeDevice(name) {
  let waiting = false;
  try { waiting = sessionStorage.getItem("device:" + name) === "1"; } catch (e) {}
  if (!waiting || flows.device[name]) return;
  try {
    const p = await api("/api/" + name + "/poll", { method: "POST", body: "{}" });
    if (p.pending && p.user_code) return showDevice(name, p);
    rememberDevice(name, false);
    if (p.ok) load(false);
  } catch (e) { rememberDevice(name, false); }
}

function connectButton(name, label) {
  if (PASTE[name]) return pasteButton(name, label);
  return el("button", { class: "primary-sm", onclick: () => startDevice(name) }, label);
}

function connectPanel(name) {
  return PASTE[name] ? pastePanel(name) : devicePanel(name);
}

// ---- 카드 ----

function renderFoot(name, s) {
  const u = s.usage || {};
  const meta = [];
  if (u.fetched_at) meta.push("최근 갱신: " + ago(u.fetched_at));
  if (s.relay) meta.push("GitHub Actions로 갱신");
  const foot = el("div", { class: "foot" });
  // Muse는 주간 한도와 따로 쓰는 추가 토큰(만료 없음)이 있어요. (쿠키 중계 값이 있을 때만)
  if (u.topup_tokens > 0) foot.append(el("span", { class: "meta" }, "추가 토큰 " + tokenCount(u.topup_tokens) + " 남음"));
  if (meta.length) foot.append(el("span", { class: "meta" }, meta.join(" · ")));

  if (name === "codex") {
    const n = relayWaitNote();
    if (n) foot.append(n);
    const stale = s.relay && relayStaleNote(u);
    if (stale) foot.append(stale);
  }
  if (s.usage && !u.ok && u.error) {
    foot.append(el("span", { class: "err" }, u.needs_reconnect ? "로그인이 만료됐어요. 다시 연결해 주세요. (" + u.error + ")" : "갱신 실패: " + u.error));
    if (name === "codex" && !s.relay) {
      foot.append(el("span", { class: "note" }, "Codex는 Cloudflare에서 직접 조회하면 막혀요. Worker에 Secret RELAY_SECRET을 등록하면 GitHub Actions 중계로 바뀌어요."));
    }
  }

  const open = !!ui.raw[name];
  const row = el("div", { class: "foot-row" });
  row.append(u.raw
    ? el("button", { class: "text-btn", onclick: () => { ui.raw[name] = !open; render(); } },
        el("span", { class: "tri" + (open ? " open" : ""), "aria-hidden": "true" }), "원본 응답")
    : el("span"));
  if (u.needs_reconnect) {
    row.append(connectButton(name, "다시 연결"));
  } else if (ui.confirm === name) {
    row.append(el("div", { class: "confirm" },
      el("span", { class: "confirm-q" }, "해제할까요?"),
      el("button", { class: "chip cancel", onclick: () => { ui.confirm = null; render(); } }, "취소"),
      el("button", { class: "chip danger", onclick: () => disconnect(name) }, "해제")));
  } else {
    row.append(el("button", { class: "disc-btn", onclick: () => { ui.confirm = name; render(); } }, "연결 해제"));
  }
  foot.append(row);
  if (open && u.raw) foot.append(el("pre", { class: "raw" }, JSON.stringify(u.raw, null, 2)));
  if (u.needs_reconnect) { const p = connectPanel(name); if (p) foot.append(p); }
  return foot;
}

// GitHub Actions가 갱신하는 서비스(Codex·Muse)의 값이 45분 넘게 그대로일 때 알려줘요.
function relayStaleNote(u) {
  const last = Math.max(u.fetched_at || 0, u.error_at || 0);
  if (!last || Date.now() / 1000 - last <= 45 * 60) return null;
  return el("span", { class: "err" }, "GitHub Actions가 " + ago(last) + " 이후로 실행되지 않았어요. 레포의 Actions 탭을 확인해 주세요.");
}

function logoEl(meta) {
  const img = el("img", { class: "logo", src: meta.logo, alt: "", referrerpolicy: "no-referrer" });
  // 로고를 못 받아오면 디자인 시안의 색 점으로 대신해요.
  img.addEventListener("error", () => img.replaceWith(el("span", { class: "dot", style: "background:" + meta.color })));
  return img;
}

// 로그인 클라이언트 값(Cloudflare Secret)이 있어야 연결할 수 있는 서비스
const SETUP_HINT = {
  gemini: { secrets: "GEMINI_CLIENT_ID와 GEMINI_CLIENT_SECRET", docs: "https://github.com/ember0625/Usage-Check/blob/main/docs/gemini-setup.md", label: "Gemini 설정 방법" },
  antigravity: { secrets: "ANTIGRAVITY_CLIENT_ID와 ANTIGRAVITY_CLIENT_SECRET", docs: "https://github.com/ember0625/Usage-Check#antigravity-연결", label: "Antigravity 설정 방법" },
};

function renderCard(name) {
  const meta = PROVIDERS[name];
  const s = state[name] || { connected: false, usage: null };
  const u = s.usage;
  const card = el("section", { class: "card" },
    el("div", { class: "card-head" },
      logoEl(meta),
      el("h2", {}, meta.title),
      u && u.plan ? el("span", { class: "badge" }, u.plan) : null));

  // Muse를 Meta 계정으로 연결하지 않았으면 예전 쿠키 방식 카드와 계정 연결 버튼을 보여줘요.
  if (SECRET_INFO[name] && !s.account) return renderSecretCard(name, card, s);

  if (!s.connected && s.configured === false) {
    const hint = SETUP_HINT[name];
    card.append(el("div", { class: "status-row" }, el("span", { class: "status-text" }, "설정 필요")));
    card.append(el("p", { class: "note" }, "Cloudflare → 이 Worker → Settings → Variables and Secrets에 " + hint.secrets + "을 Secret으로 넣으면 연결할 수 있어요."));
    card.append(el("a", { class: "text-btn", href: hint.docs, target: "_blank", rel: "noopener noreferrer" }, hint.label));
    return card;
  }
  if (!s.connected) {
    card.append(el("div", { class: "status-row" },
      el("span", { class: "status-text" }, "연결 안 됨"),
      connectButton(name, PASTE[name] && flows.paste[name].open ? "로그인 열기" : "연결하기")));
    const p = connectPanel(name);
    if (p) card.append(p);
    return card;
  }

  if (u && u.windows && u.windows.length) {
    card.append(el("div", { class: "windows" }, u.windows.map(renderWindow)));
  } else if (!u) {
    card.append(el("p", { class: "empty" }, s.relay
      ? "GitHub Actions의 첫 갱신을 기다리는 중이에요. 레포 → Actions → 'Codex·Muse 사용량 중계' → Run workflow로 바로 실행할 수 있어요."
      : "아직 사용량이 없어요. 새로고침을 눌러보세요."));
  } else {
    card.append(el("p", { class: "empty" }, "사용량 정보가 없어요."));
  }
  card.append(renderFoot(name, s));
  return card;
}

// Muse 인증은 GitHub Secret에서만 관리해요. 화면에는 쿠키 입력란을 만들지 않아요.
const SECRET_INFO = {
  muse: {
    note: "Muse 앱 · 주간 한도", secret: "MUSE_COOKIE",
    docs: "https://github.com/ember0625/Usage-Check/blob/main/docs/muse-setup.md", docsLabel: "Muse 연결·해제 방법",
    site: "https://muse.ai/settings", siteLabel: "muse.ai에서 사용량 확인",
  },
};

// 120000000 → "1.2억", 35000 → "3.5만"
function tokenCount(n) {
  const short = (v, unit) => (Math.round(v * 10) / 10).toLocaleString("ko-KR") + unit;
  if (n >= 1e8) return short(n / 1e8, "억");
  if (n >= 1e4) return short(n / 1e4, "만");
  return n.toLocaleString("ko-KR");
}

function renderSecretCard(name, card, s) {
  const info = SECRET_INFO[name];
  const u = s.usage;
  card.append(el("p", { class: "note" }, info.note));
  // 쿠키 없이 Meta 계정으로 연결하는 방법 (권장)
  card.append(el("div", { class: "status-row" },
    el("span", { class: "status-text" }, s.connected ? "쿠키로 조회 중" : "연결 안 됨"),
    connectButton(name, "Meta 계정으로 연결")));
  const p = connectPanel(name);
  if (p) card.append(p);
  if (s.connected && u && u.windows && u.windows.length) {
    card.append(el("div", { class: "windows" }, u.windows.map(renderWindow)));
  } else if (s.connected) {
    card.append(el("p", { class: "empty" }, "아직 사용량이 없어요."));
  }
  const foot = el("div", { class: "foot" });
  // Muse는 주간 한도와 따로 쓰는 추가 토큰(만료 없음)이 있어요.
  if (s.connected && u && u.topup_tokens > 0) foot.append(el("span", { class: "meta" }, "추가 토큰 " + tokenCount(u.topup_tokens) + " 남음"));
  const meta = [];
  if (u && u.fetched_at) meta.push("최근 갱신: " + ago(u.fetched_at));
  if (s.connected) meta.push("GitHub Actions로 갱신");
  if (meta.length) foot.append(el("span", { class: "meta" }, meta.join(" · ")));
  // 로그인 만료 안내는 쿠키를 바꾸는 방법까지 담고 있어서 그대로 보여줘요.
  if (u && !u.ok && s.connected) foot.append(el("span", { class: "err" }, u.needs_reconnect ? u.error : "갱신 실패: " + (u.error || "")));
  const stale = s.connected && u && relayStaleNote(u);
  if (stale) foot.append(stale);
  const waiting = relayWaitNote(name);
  if (waiting) foot.append(waiting);
  if (s.connected && u && u.needs_reconnect) {
    foot.append(el("p", { class: "note" }, "Meta 계정으로 연결하면 쿠키를 다시 등록하지 않아도 돼요. 쿠키를 계속 쓰려면 GitHub의 " + info.secret + "를 갱신하세요. 로그인 쿠키는 채팅에 보내지 마세요."));
  }
  foot.append(el("a", { class: "text-btn", href: info.docs, target: "_blank", rel: "noopener noreferrer" }, info.docsLabel));
  foot.append(el("a", { class: "text-btn", href: info.site, target: "_blank", rel: "noopener noreferrer" }, info.siteLabel));
  card.append(foot);
  return card;
}

// ---- 보여줄 서비스 ----
// 구독을 잠시 쉬는 서비스는 꺼 두면 대시보드와 위젯에서 숨고, 자동 조회도 하지 않아요.

// 사용자가 정한 순서 (서버에 저장). 모르는 이름은 빼고, 빠진 서비스는 뒤에 붙여요.
function serviceOrder() {
  const saved = (state.order || []).filter((name, i, list) => SERVICES.includes(name) && list.indexOf(name) === i);
  return [...saved, ...SERVICES.filter((name) => !saved.includes(name))];
}

function shownServices() {
  const hidden = new Set(state.hidden || []);
  return serviceOrder().filter((name) => !hidden.has(name));
}

function renderServicesCard() {
  const hidden = new Set(state.hidden || []);
  const order = serviceOrder();
  const card = el("section", { id: "services", class: "card", style: ui.servicesOpen ? null : "padding-bottom:20px" },
    el("button", { class: "widget-head", onclick: () => { ui.servicesOpen = !ui.servicesOpen; render(); } },
      el("h2", {}, "표시할 서비스"),
      el("span", { class: "badge" }, (SERVICES.length - hidden.size) + "/" + SERVICES.length),
      el("span", { class: "tri" + (ui.servicesOpen ? " open" : ""), "aria-hidden": "true" })));
  if (!ui.servicesOpen) return card;
  let slot = 0;
  const list = el("div", { class: "toggle-list" }, order.map((name, i) => {
    const on = !hidden.has(name);
    const title = PROVIDERS[name].title;
    return el("div", { class: "toggle-row" + (on ? "" : " off") },
      // 켜진 서비스의 위젯 자리 번호 (작은 위젯은 1~4번)
      el("span", { class: "slot" }, on ? String(++slot) : ""),
      logoEl(PROVIDERS[name]),
      el("span", { class: "toggle-name" }, title),
      el("button", { class: "order-btn", disabled: i === 0, "aria-label": title + " 위로", onclick: () => moveService(name, -1) }, "↑"),
      el("button", { class: "order-btn", disabled: i === order.length - 1, "aria-label": title + " 아래로", onclick: () => moveService(name, 1) }, "↓"),
      el("input", { type: "checkbox", role: "switch", class: "switch", checked: on, "aria-label": title + " 표시",
        onchange: (e) => setHidden(name, !e.target.checked, e.target) }));
  }));
  card.append(el("div", { class: "panel" }, list,
    el("span", { class: ui.servicesMsg ? "err" : "note" }, ui.servicesMsg ||
      "↑↓로 순서를 바꾸면 대시보드와 위젯에 그 순서로 나와요. 작은·중간 위젯은 켜진 서비스 중 1~4번, 큰 위젯은 5번까지 보여줘요. 끈 서비스는 숨고 자동 조회도 멈춰요 (연결은 그대로).")));
  card.append(el("div", { style: "height:6px" }));
  return card;
}

// 위쪽 카드가 사라지거나 생겨도 '표시할 서비스' 카드가 화면에서 같은 자리에 있게 해요.
function keepServicesInPlace() {
  const before = document.getElementById("services");
  const top = before ? before.getBoundingClientRect().top : null;
  return () => {
    const now = document.getElementById("services");
    if (now && top !== null) window.scrollBy(0, now.getBoundingClientRect().top - top);
  };
}

async function saveSettings(change, undo) {
  ui.servicesMsg = "";
  const restore = keepServicesInPlace();
  render();
  restore();
  try {
    const saved = await api("/api/settings", { method: "POST", body: JSON.stringify(change) });
    if (saved.hidden) state.hidden = saved.hidden;
    if (saved.order) state.order = saved.order;
    return true;
  } catch (e) {
    undo();
    ui.servicesMsg = "저장하지 못했어요: " + e.message;
    const again = keepServicesInPlace();
    render();
    again();
    return false;
  }
}

// 스위치가 끝까지 움직인 뒤에 화면을 다시 그려요. 바로 다시 그리면 새 스위치로 바뀌어서 움직임이 안 보여요.
const SWITCH_MS = 320;

async function setHidden(name, hide, input) {
  if (input) {
    input.closest(".toggle-row")?.classList.toggle("off", hide);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) await new Promise((r) => setTimeout(r, SWITCH_MS));
  }
  const before = state.hidden || [];
  const next = SERVICES.filter((n) => (n === name ? hide : before.includes(n)));
  state.hidden = next;
  // 다시 켠 서비스는 오래된 값일 수 있어서 새로 받아와요.
  if (await saveSettings({ hidden: next }, () => { state.hidden = before; }) && !hide) load(true);
}

async function moveService(name, step) {
  const before = serviceOrder();
  const i = before.indexOf(name), j = i + step;
  if (j < 0 || j >= before.length) return;
  const next = before.slice();
  [next[i], next[j]] = [next[j], next[i]];
  state.order = next;
  await saveSettings({ order: next }, () => { state.order = before; });
}

// ---- iOS 위젯 ----

function renderWidgetCard() {
  const card = el("section", { class: "card", style: ui.widgetOpen ? null : "padding-bottom:20px" },
    el("button", { class: "widget-head", onclick: () => { ui.widgetOpen = !ui.widgetOpen; render(); } },
      el("h2", {}, "iOS 위젯"),
      el("span", { class: "tri" + (ui.widgetOpen ? " open" : ""), "aria-hidden": "true" })));
  if (!ui.widgetOpen) return card;
  const msg = el("div", { class: "note" });
  card.append(el("div", { class: "panel" },
    el("ol", { class: "steps" },
      el("li", {}, "App Store에서 무료 앱 'Scriptable'을 설치하세요."),
      el("li", {}, "아래 '위젯 스크립트 복사'를 누르세요."),
      el("li", {}, "Scriptable에서 오른쪽 위 + → 붙여넣기 → 맨 위 제목을 'AI 사용량'으로 바꾸고 Done."),
      el("li", {}, "홈 화면을 길게 눌러 + → Scriptable 위젯(작게/중간) 추가."),
      el("li", {}, "위젯을 길게 눌러 '위젯 편집' → Script를 'AI 사용량'으로 고르세요.")),
    el("button", { class: "primary", onclick: () => copyWidget(msg) }, "위젯 스크립트 복사"),
    el("button", { class: "secondary", onclick: () => rotateWidgetKey(msg) }, "위젯 키 새로 만들기"),
    msg,
    el("span", { class: "note" }, "스크립트에는 위젯 전용 키가 들어 있어요. 누군가에게 보여줬다면 '위젯 키 새로 만들기'를 누르고 다시 복사하세요.")));
  card.append(el("div", { style: "height:6px" }));
  return card;
}

async function copyWidget(msg) {
  msg.className = "note";
  msg.textContent = "복사 중…";
  const text = fetch("/widget.js", { credentials: "same-origin" }).then((r) => {
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.text();
  });
  try {
    // iOS Safari는 버튼을 누른 순간에 클립보드 쓰기를 시작해야 해서 Promise를 그대로 넘겨요.
    if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((t) => new Blob([t], { type: "text/plain" })) })]);
    } else {
      await navigator.clipboard.writeText(await text);
    }
    msg.textContent = "복사했어요! Scriptable에 붙여넣으세요.";
  } catch (e) {
    const area = el("textarea", { rows: "6", readonly: true });
    area.value = await text.catch(() => "");
    msg.replaceChildren("자동 복사가 안 돼요. 아래 글을 길게 눌러 전체 선택 → 복사하세요.", area);
  }
}

async function rotateWidgetKey(msg) {
  if (!confirm("위젯 키를 새로 만들까요? 기존 위젯은 스크립트를 다시 복사해야 동작해요.")) return;
  await api("/api/widget/key", { method: "POST", body: JSON.stringify({ rotate: true }) });
  msg.className = "note";
  msg.textContent = "새 키를 만들었어요. '위젯 스크립트 복사'를 다시 눌러 Scriptable에 붙여넣으세요.";
}

// ---- 그리기 ----

function renderRefresh() {
  const btn = $("#refresh");
  const busy = ui.refreshing || Object.values(relayWait).some((w) => !w.error);
  btn.disabled = ui.refreshing;
  btn.replaceChildren(busy ? el("span", { class: "spinner" }) : "", busy ? "갱신 중" : "새로고침");
}

function render() {
  renderRefresh();
  if (!state) return;
  const active = document.activeElement;
  const wasTyping = active && active.tagName === "TEXTAREA" && !active.readOnly;
  const shown = shownServices();
  $("#cards").replaceChildren(
    ...(shown.length ? shown.map(renderCard) : [el("section", { class: "card" }, el("p", { class: "empty", style: "margin:0" }, "보여줄 서비스가 없어요. 아래 '표시할 서비스'에서 켜 주세요."))]),
    renderServicesCard(), renderWidgetCard());
  if (wasTyping) { const t = document.querySelector(".panel textarea"); if (t) t.focus(); }
  tickResets();
}

// 두 서비스의 완료 시점은 다를 수 있어 각각 새 결과를 기다려요.
const relayWait = {};
let loading = false;

async function load(refresh) {
  if (loading) return;
  loading = true;
  if (refresh) { ui.refreshing = true; renderRefresh(); }
  try {
    state = await api("/api/usage" + (refresh ? "?refresh=1" : ""));
    for (const name of RELAY_SERVICES) {
      const p = state[name];
      const d = p && p.dispatch;
      if (!p || !p.connected) { delete relayWait[name]; continue; }
      if (d && d.started) relayWait[name] = { since: d.at, until: Date.now() + 150000 };
      else if (d && d.reason === "recent" && d.at > (relayWait[name]?.since || 0)) relayWait[name] = { since: d.at, until: Date.now() + 90000 };
      else if (d && d.reason === "error") relayWait[name] = { error: d.error };
    }
  } catch (e) {
    $("#cards").replaceChildren(el("div", { class: "card err" }, e.message));
    ui.refreshing = false;
    renderRefresh();
    loading = false;
    return;
  } finally {
    loading = false;
    if (refresh) ui.refreshing = false;
  }
  scheduleRelayCheck();
  render();
}

function scheduleRelayCheck() {
  clearTimeout(scheduleRelayCheck.t);
  let pending = false;
  for (const [name, wait] of Object.entries(relayWait)) {
    const u = state && state[name] && state[name].usage;
    if (wait.since && u && Math.max(u.fetched_at || 0, u.error_at || 0) >= wait.since) {
      delete relayWait[name];
      continue;
    }
    if (wait.error) continue;
    if (Date.now() > wait.until) wait.error = "갱신 결과가 아직 도착하지 않았어요. 잠시 뒤 다시 확인해 주세요.";
    else pending = true;
  }
  if (pending) scheduleRelayCheck.t = setTimeout(() => load(false), 8000);
}

function relayWaitNote(name = "codex") {
  const wait = relayWait[name];
  if (!wait) return null;
  if (wait.error) return el("span", { class: "err" }, wait.error);
  return el("span", { class: "note" }, "GitHub Actions로 갱신하는 중… (보통 1~2분)");
}

async function disconnect(name) {
  ui.confirm = null;
  ui.raw[name] = false;
  delete flows.device[name];
  rememberDevice(name, false);
  await api("/api/" + name + "/disconnect", { method: "POST", body: "{}" });
  load(false);
}

async function logout() {
  await api("/api/logout", { method: "POST", body: "{}" });
  location.reload();
}

$("#refresh").addEventListener("click", () => load(true));
$("#logout").addEventListener("click", logout);
// 다른 탭에서 돌아왔을 때 숫자만 새로 받아와요. 입력 중인 코드와 진행 상태는 flows에 남아 있어요.
document.addEventListener("visibilitychange", () => { if (!document.hidden && !anyPaste("busy")) load(false); });
setInterval(tickResets, 15000);
// 최신 서버 상태를 읽고, 중계 데이터가 오래됐으면 서버가 조회를 요청해요.
setInterval(() => { if (!document.hidden && !anyPaste("busy") && !anyPaste("open") && !Object.keys(flows.device).length) load(false); }, 60000);
// 위젯의 새로고침 아이콘은 /?refresh=1로 열려요. 바로 새로 조회하고 주소는 원래대로 돌려놔요.
const fromWidget = new URLSearchParams(location.search).get("refresh") === "1";
if (fromWidget) history.replaceState(null, "", "/");
load(fromWidget).then(() => { resumeDevice("grok"); resumeDevice("muse"); });
`;

const LOGIN_SCRIPT = `
document.querySelector("#login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = document.querySelector("#err");
  err.textContent = "";
  const res = await fetch("/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: document.querySelector("#pw").value }),
  });
  if (res.ok) location.reload();
  else err.textContent = (await res.json().catch(() => ({}))).error || "로그인 실패";
});
`;

function shell(body, script = "") {
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#111113">
<meta name="color-scheme" content="dark">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="AI 사용량">
<meta name="robots" content="noindex">
<title>AI 사용량</title>
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(ICON_SVG)}">
<link rel="apple-touch-icon" href="data:image/svg+xml,${encodeURIComponent(ICON_SVG)}">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<style>${STYLE}</style>
</head>
<body><main>${body}</main>${script ? `<script>${script}</script>` : ""}</body>
</html>`;
}

const TITLE = `<div class="top-text"><h1>AI 사용량</h1><p class="subtitle">${SERVICE_LIST.map((s) => s.title).join("·")} 사용량</p></div>`;

export function renderPage({ authed, setupMissing }) {
  if (setupMissing) {
    return shell(`
<header class="top">${TITLE}</header>
<section class="card">
  <div class="card-head"><h2>설정이 하나 남았어요</h2></div>
  <p class="steps" style="padding:0;margin:14px 0 6px">Cloudflare 대시보드 → 이 Worker → <b>Settings → Variables and Secrets</b>에서
  <b>Secret</b> 타입으로 <code>DASHBOARD_PASSWORD</code>를 추가해 주세요. 저장하면 바로 적용돼요.</p>
</section>`);
  }
  if (!authed) {
    return shell(
      `
<header class="top">${TITLE}</header>
<form id="login" class="card login">
  <div class="card-head"><h2>로그인</h2></div>
  <span class="note">대시보드 비밀번호를 입력하세요.</span>
  <input id="pw" type="password" autocomplete="current-password" required>
  <button type="submit" class="primary">들어가기</button>
  <div id="err" class="err"></div>
  <div style="height:6px"></div>
</form>`,
      LOGIN_SCRIPT
    );
  }
  return shell(
    `
<header class="top">
  ${TITLE}
  <button id="refresh" class="refresh">새로고침</button>
</header>
<div id="cards" class="cards"><p class="empty">불러오는 중…</p></div>
<div class="bottom"><button id="logout" class="text-btn">로그아웃</button></div>`,
    SCRIPT
  );
}


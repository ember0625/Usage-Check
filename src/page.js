import { BRAND_LOGOS } from "./brand-logos.js";
import { SERVICES as SERVICE_LIST } from "./services.js";

export const ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#111113"/><rect x="14" y="34" width="9" height="18" rx="3" fill="#D97757"/><rect x="28" y="22" width="9" height="30" rx="3" fill="#2DC8A8"/><rect x="42" y="12" width="9" height="40" rx="3" fill="#8B8E96"/></svg>';

// Apple HIG를 따른 다크 화면이에요. 내용은 불투명한 묶음 목록(#000 → #1c1c1e), 떠 있는 버튼만 유리 느낌을 줘요.
// 크기는 rem이라 글자를 키우면 '5시간 | 주간' 두 칸이 알아서 위아래로 바뀌어요.
// 사용량 색은 iOS 배터리 위젯과 같은 시스템 색(다크 모드)이에요: 초록·노랑·빨강. (위젯 색은 src/widget.js의 C와 같아요.)
const STYLE = `
:root {
  color-scheme: dark;
  --bg: #000000; --cell: #1c1c1e; --sheet-bg: #1c1c1e; --sheet-cell: #2c2c2e;
  --label: #ffffff; --label-2: rgba(235,235,245,.62); --chev-c: rgba(235,235,245,.36); --separator: rgba(120,120,128,.36);
  --fill: rgba(120,120,128,.24); --track: rgba(120,120,128,.36); --tick: #ffffff;
  --ok: #30D158; --warn: #FFD60A; --bad: #FF453A; --red-text: #ff6b61;
  --accent: #0a84ff; --accent-fill: #0974df; --accent-text: #4da5ff;
  --glass: rgba(58,58,62,.6); --glass-edge: rgba(255,255,255,.16); --glass-shadow: 0 2px 14px rgba(0,0,0,.4);
  --font: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", "Segoe UI", Roboto, sans-serif;
  --mono: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace;
  --ease: cubic-bezier(.32,.72,0,1);
}
@media (prefers-contrast: more) { :root { --label-2: var(--label); --separator: var(--label-2); } }
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; font-size: 100%; }
html, body { margin: 0; background: var(--bg); }
body { font-family: var(--font); color: var(--label); font-size: 1.0625rem; line-height: 1.3; -webkit-font-smoothing: antialiased; word-break: keep-all; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; text-align: inherit; cursor: pointer; }
a { color: var(--accent-text); text-decoration: none; }
h1, h2, p { margin: 0; }
:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; border-radius: 8px; }
[hidden] { display: none !important; }
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes up { from { transform: translateY(100%); } to { transform: none; } }
@keyframes fade { from { opacity: 0; } to { opacity: 1; } }
main { max-width: 56rem; margin: 0 auto; min-height: 100vh; padding: 0 1rem calc(env(safe-area-inset-bottom) + 2.5rem); }

/* 기능 층: 떠 있는 버튼만 유리. 내용이 닿는 곳은 색 띠 대신 흐려지게 */
.top { position: sticky; top: 0; z-index: 10; display: flex; align-items: center; justify-content: flex-end; min-height: 60px; padding: calc(env(safe-area-inset-top) + 8px) 0 8px; pointer-events: none; }
.top::before { content: ""; position: absolute; inset: 0 -1rem -14px; z-index: -1; background: linear-gradient(var(--bg) 62%, transparent); opacity: 0; transition: opacity .2s; }
.top-title { position: absolute; left: 50%; transform: translateX(-50%); font-weight: 600; opacity: 0; transition: opacity .2s; }
.scrolled .top::before, .scrolled .top-title { opacity: 1; }
.glass { pointer-events: auto; width: 44px; height: 44px; flex: none; border-radius: 50%; display: grid; place-items: center; background: var(--glass); -webkit-backdrop-filter: blur(24px) saturate(1.5); backdrop-filter: blur(24px) saturate(1.5); box-shadow: inset 0 0 0 .5px var(--glass-edge), var(--glass-shadow); transition: transform .15s; }
.glass:active { transform: scale(.94); }
/* 아이콘은 SVG 마스크라 글자색을 따라가요 */
.i { display: block; flex: none; background: currentColor; -webkit-mask: var(--i) center / contain no-repeat; mask: var(--i) center / contain no-repeat; }
.i-refresh { width: 21px; height: 21px; --i: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M19.5 12a7.5 7.5 0 1 1-2.3-5.4'/%3E%3Cpath d='M19.9 3.2v4.4h-4.4'/%3E%3C/svg%3E"); }
.i-close { width: 21px; height: 21px; --i: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.2' stroke-linecap='round'%3E%3Cpath d='M6.5 6.5l11 11M17.5 6.5l-11 11'/%3E%3C/svg%3E"); }
.i-up, .i-down { width: 14px; height: 14px; --i: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 14 14' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 5l4 4 4-4'/%3E%3C/svg%3E"); }
.i-up { transform: rotate(180deg); }
.chev { width: 8px; height: 13px; color: var(--chev-c); --i: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 13' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M1.5 1.5l5 5-5 5'/%3E%3C/svg%3E"); }
.busy .i { animation: spin .9s linear infinite; }
.hero { padding: 0 .25rem 1rem; }
h1 { font-size: 2.125rem; line-height: 1.2; font-weight: 700; letter-spacing: -.02em; }
.subtitle { font-size: .9375rem; color: var(--label-2); margin-top: .125rem; }

/* 내용 층: 불투명한 묶음 목록 */
.cards { display: grid; gap: .75rem; }
.card { background: var(--cell); border-radius: 22px; overflow: hidden; }
.card-head { display: flex; align-items: center; gap: .625rem; width: 100%; min-height: 48px; padding: .625rem 1rem .25rem; }
.card-head:active { background: var(--fill); }
.logo { width: 24px; height: 24px; flex: none; display: block; }
.dot { width: 10px; height: 10px; border-radius: 50%; flex: none; }
h2 { font-size: 1.0625rem; line-height: 1.3; font-weight: 600; flex: 1 0 auto; }
.plan { flex: 0 1 auto; min-width: 0; font-size: .9375rem; color: var(--label-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.windows { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(8.5rem, 100%), 1fr)); gap: 1rem 1.25rem; padding: .25rem 1rem 1rem; }
.win { display: flex; flex-direction: column; min-width: 0; }
.win-label { font-size: .8125rem; color: var(--label-2); }
.pct { font-size: 1.75rem; line-height: 1.2; font-weight: 700; letter-spacing: -.02em; }
.pct small { font-size: 1.0625rem; font-weight: 600; margin-left: 1px; }
.bar { position: relative; height: 8px; border-radius: 4px; background: var(--track); margin: .375rem 0 .4375rem; }
.fill { height: 100%; border-radius: 4px; transition: width .4s var(--ease); }
.now { position: absolute; top: -3px; bottom: -3px; width: 3px; margin-left: -1.5px; border-radius: 2px; background: var(--tick); box-shadow: 0 0 0 2px var(--cell); }
.win-left { font-size: .8125rem; color: var(--label-2); }
.win.none p { font-size: 1.0625rem; line-height: 2.1rem; color: var(--label-2); }
.foot-note, .head-note { font-size: .8125rem; line-height: 1.4; color: var(--label-2); padding: 0 1rem; }
.foot-note { margin: .625rem 0 1.75rem; }
.head-note { margin: 1.25rem 0 .4375rem; }
.card > .err, .card > .note, .card > .empty { display: block; padding: 0 1rem 1rem; }
.card > .text-link { display: block; padding: 0 1rem 1rem; font-size: .9375rem; }
.card > .err:first-child, .card > .empty:first-child { padding-top: 1rem; }
.err { font-size: .9375rem; line-height: 1.4; color: var(--red-text); }
.note, .empty { font-size: .9375rem; line-height: 1.4; color: var(--label-2); }
.status-row { display: flex; align-items: center; justify-content: space-between; gap: .75rem; padding: 0 1rem .75rem; }
.status-text { color: var(--label-2); font-size: .9375rem; }

.group { background: var(--cell); border-radius: 22px; overflow: hidden; }
.row { position: relative; display: flex; align-items: center; gap: .75rem; width: 100%; min-height: 52px; padding: .625rem 1rem; }
.row + .row::before { content: ""; position: absolute; top: 0; left: 1rem; right: 1rem; height: .5px; background: var(--separator); }
button.row:active { background: var(--fill); }
.row-main { flex: 1; min-width: 0; }
.row-main small { display: block; font-size: .8125rem; color: var(--label-2); margin-top: 1px; }
.row-value { color: var(--label-2); text-align: right; }
.row-value small { display: block; font-size: .8125rem; margin-top: 1px; }
.row.danger { justify-content: center; color: var(--red-text); }
.group + .group { margin-top: 1.25rem; }

/* 시트 */
.backdrop { position: fixed; inset: 0; z-index: 20; background: rgba(0,0,0,.45); display: flex; align-items: flex-end; justify-content: center; }
.backdrop.opening { animation: fade .25s; }
.backdrop.opening .sheet { animation: up .35s var(--ease); }
.sheet { --cell: var(--sheet-cell); width: 100%; max-width: 36rem; max-height: 92vh; overflow: auto; background: var(--sheet-bg); border-radius: 34px 34px 0 0; padding: 1rem 1rem calc(env(safe-area-inset-bottom) + 1.75rem); overscroll-behavior: contain; }
.sheet-head { display: grid; grid-template-columns: 44px 1fr 44px; align-items: center; margin-bottom: 1rem; }
.sheet-head h2 { text-align: center; }
body.locked { overflow: hidden; }
.off .logo, .off .toggle-name { opacity: .4; }
.slot { width: 1rem; flex: none; text-align: center; color: var(--label-2); font-size: .9375rem; }
.toggle-name { flex: 1; min-width: 0; }
.order { display: flex; border-radius: 10px; background: var(--fill); }
.order button { width: 36px; height: 44px; display: grid; place-items: center; }
.order button:disabled { opacity: .3; }
.switch { -webkit-appearance: none; appearance: none; position: relative; flex: none; margin: 0; width: 51px; height: 31px; border-radius: 99px; background: var(--track); cursor: pointer; transition: background-color .25s; }
.switch::before { content: ""; position: absolute; top: 2px; left: 2px; width: 27px; height: 27px; border-radius: 50%; background: #fff; box-shadow: 0 2px 6px rgba(0,0,0,.2); transition: transform .3s var(--ease); }
.switch::after { content: ""; position: absolute; inset: -7px 0; }
.switch:checked { background: var(--ok); }
.switch:checked::before { transform: translateX(20px); }

.primary, .secondary { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 50px; border-radius: 25px; font-weight: 600; text-align: center; }
.primary { background: var(--accent-fill); color: #fff; }
.secondary { background: var(--fill); color: var(--accent-text); }
.primary-sm { display: inline-flex; align-items: center; min-height: 44px; padding: 0 1.125rem; border-radius: 22px; background: var(--accent-fill); color: #fff; font-size: .9375rem; font-weight: 600; }
.panel { display: flex; flex-direction: column; gap: .75rem; padding: 0 1rem 1rem; }
.sheet > .panel { padding: 0; }
.steps { margin: 0; padding-left: 1.5rem; line-height: 1.45; }
.steps li + li { margin-top: .5rem; }
textarea, input:not([type="checkbox"]) { width: 100%; min-height: 48px; font: inherit; padding: .75rem 1rem; border: 0; border-radius: 14px; background: var(--fill); color: var(--label); }
.code { font: 600 1.75rem/1.2 var(--mono); letter-spacing: .1em; text-align: center; padding: 1rem; background: var(--fill); border-radius: 14px; user-select: all; }
pre.raw { margin: 0; padding: .75rem 1rem 1rem; font: .75rem/1.6 var(--mono); color: var(--label-2); overflow: auto; max-height: 240px; }
.confirm { display: grid; grid-template-columns: 1fr 1fr; gap: .75rem; }
.confirm p { grid-column: 1 / -1; font-size: .9375rem; color: var(--label-2); text-align: center; }
.confirm .secondary.danger { color: var(--red-text); }
.plain-page { padding-top: calc(env(safe-area-inset-top) + 60px); }
.plain-page > .card { max-width: 28rem; }
.setup { padding: 0 1rem 1rem; line-height: 1.5; }
.login .card-head, .login > .note, .login > .err { padding: 0; min-height: 0; }
.login { display: flex; flex-direction: column; gap: .75rem; padding: 1rem; }

@media (min-width: 760px) {
  main { padding-left: 1.5rem; padding-right: 1.5rem; }
  .cards { grid-template-columns: 1fr 1fr; align-items: start; }
  .backdrop { align-items: center; }
  .sheet { border-radius: 34px; padding-bottom: 1.25rem; }
  .backdrop.opening .sheet { animation-name: fade; }
  .card-head:hover, button.row:hover { background: var(--fill); }
}
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: .01ms !important; transition-duration: .01ms !important; } }
@media (prefers-reduced-transparency: reduce) { .glass { background: var(--cell); -webkit-backdrop-filter: none; backdrop-filter: none; } }
`;

const SCRIPT = `
const $ = (s) => document.querySelector(s);
const BRAND_LOGOS = ${JSON.stringify(BRAND_LOGOS)};
// 서비스 목록은 services.js 한 곳에서 와요. (이름·색·연결 방식)
const SERVICE_LIST = ${JSON.stringify(SERVICE_LIST)};
const PROVIDERS = Object.fromEntries(SERVICE_LIST.map((s) => [s.id, { ...s, logo: BRAND_LOGOS[s.id] }]));
const RELAY_SERVICES = SERVICE_LIST.filter((s) => s.relay).map((s) => s.id);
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

function icon(name) { return el("span", { class: "i i-" + name, "aria-hidden": "true" }); }
function chevron() { return el("span", { class: "i chev", "aria-hidden": "true" }); }

// 막대의 색은 사용률, 세로선은 초기화 주기에서 지금 위치예요.
function renderWindow(w) {
  const p = Math.max(0, Math.min(100, w.used_percent)), shown = String(Math.round(w.used_percent));
  return el("div", { class: "win" },
    el("span", { class: "win-label" }, w.label),
    el("div", { class: "pct" }, shown, el("small", {}, "%")),
    el("div", { class: "bar", role: "meter", "aria-label": w.label + " 사용률", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.round(p)) },
      el("div", { class: "fill", style: "width:" + (p ? "max(" + p + "%, 8px)" : "0%") + ";background:" + levelColor(p) }),
      el("span", { class: "now", hidden: true, "data-label": w.label, "data-until": w.resets_at || "" })),
    el("span", { class: "win-left", "data-reset": w.resets_at || "" }));
}

// 주간 한도만 있는 서비스도 '주간'이 다른 카드와 같은 자리에 오게 왼쪽 칸을 채워요.
function renderWindows(name, list) {
  return el("div", { class: "windows" },
    PROVIDERS[name].weeklyOnly ? el("div", { class: "win none" }, el("span", { class: "win-label" }, "5시간"), el("p", {}, "한도 없음")) : null,
    list.map(renderWindow));
}

// 초기화 주기가 몇 % 지났는지. 초기화 시각이나 주기를 모르면 null이에요.
function elapsedOf(label, resetsAt) {
  const length = period(label), left = resetsAt - Date.now() / 1000;
  return length && left > 0 ? Math.max(0, 1 - left / length) * 100 : null;
}

function tickResets() {
  const now = Date.now() / 1000;
  document.querySelectorAll(".now").forEach((n) => {
    const passed = elapsedOf(n.dataset.label, Number(n.dataset.until));
    n.hidden = passed === null;
    if (passed !== null) n.style.left = "clamp(2px, " + passed.toFixed(2) + "%, calc(100% - 2px))";
  });
  document.querySelectorAll("[data-reset]").forEach((n) => {
    const t = Number(n.dataset.reset);
    n.textContent = t ? (t - now <= 0 ? "곧 초기화" : fmtLeft(t - now) + " 후 초기화") : "초기화 시각 정보 없음";
  });
}

// ---- 화면 상태 ----
// 다시 그려도 입력값·열림 상태가 유지되도록 여기에 보관해요.
// sheet: 열려 있는 시트 (null, 서비스 이름, "services", "widget")
const ui = { sheet: null, opener: null, raw: {}, confirm: null, refreshing: false, servicesMsg: "", loadError: "" };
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
    await load(false);
  } catch (e) {
    f.busy = false;
    f.msg = e.message;
    render();
  }
}

// ---- Codex·Grok 연결 (기기 코드 방식) ----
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
    f.error ? el("button", { class: "secondary", onclick: () => startDevice(name) }, "다시 시도") : null);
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
      await load(false);
      return;
    } else {
      if (p.interval) f.interval = p.interval;
      if (f.status !== "승인을 기다리는 중…") { f.status = "승인을 기다리는 중…"; render(); }
    }
  } catch (e) {
    // 승인하러 다른 앱에 간 사이 연결이 잠깐 끊긴 것(TypeError)이면 계속 확인해요.
    if (!(e instanceof TypeError)) { f.error = e.message; render(); return; }
  }
  setTimeout(() => pollDevice(name, f), Math.max(3, f.interval || 5) * 1000);
}

// 탭이 다시 로드됐을 때, 승인을 기다리던 Grok 연결이 있으면 이어서 확인해요.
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

// 카드에는 지금 손볼 일(오류·갱신 중)만 보여주고, 나머지는 카드를 눌러 여는 시트에 둬요.
function renderNotices(name, s) {
  const u = s.usage || {}, secret = SECRET_INFO[name], out = [];
  if (s.relay || secret) out.push(relayWaitNote(name), s.usage && relayStaleNote(u));
  if (s.usage && !u.ok && (u.error || secret)) {
    // Muse의 로그인 만료 안내는 쿠키를 바꾸는 방법까지 담고 있어서 그대로 보여줘요.
    out.push(el("span", { class: "err" }, !u.needs_reconnect ? "갱신 실패: " + (u.error || "")
      : secret ? u.error : "로그인이 만료됐어요. 다시 연결해 주세요. (" + u.error + ")"));
    if (name === "codex" && !s.relay) out.push(el("span", { class: "note" }, "Codex는 Cloudflare에서 직접 조회하면 막혀요. Worker에 Secret RELAY_SECRET을 등록하면 GitHub Actions 중계로 바뀌어요."));
  }
  if (u.needs_reconnect) {
    if (secret) out.push(secretNote(secret));
    else out.push(el("div", { class: "status-row" }, el("span"), connectButton(name, "다시 연결")), connectPanel(name));
  }
  return out.filter(Boolean);
}

function secretNote(info) {
  return el("p", { class: "note" }, "GitHub의 " + info.secret + "를 등록·갱신한 뒤 'Codex·Muse 사용량 중계'를 실행하세요. 로그인 쿠키는 채팅에 보내지 마세요.");
}

// ---- 시트: 아래에서 올라오는 상세·설정 화면 ----

function row(title, value, extra) {
  return el("div", { class: "row" }, el("div", { class: "row-main" }, title, extra ? el("small", {}, extra) : null), value ? el("span", { class: "row-value" }, value) : null);
}
function linkRow(title, value, onclick) {
  return el("button", { class: "row", onclick }, el("div", { class: "row-main" }, title), value ? el("span", { class: "row-value" }, value) : null, chevron());
}

function serviceSheet(name) {
  const s = state[name] || {}, u = s.usage || {}, info = SECRET_INFO[name], open = !!ui.raw[name];
  const out = [el("div", { class: "group" }, (u.windows || []).map((w) => {
    const e = elapsedOf(w.label, w.resets_at);
    return row(w.label, [Math.round(w.used_percent) + "% 사용", e === null ? null : el("small", {}, "기간 " + Math.round(e) + "% 지남")], w.resets_at ? fmtAt(w.resets_at) + " 초기화" : "초기화 시각 정보 없음");
  }), info && u.topup_tokens > 0 ? row("추가 토큰", tokenCount(u.topup_tokens) + " 남음") : null)];
  out.push(el("div", { class: "group" },
    u.plan ? row("요금제", u.plan) : null,
    u.fetched_at ? row("최근 갱신", ago(u.fetched_at)) : null,
    row("갱신 방식", s.relay || info ? "GitHub Actions" : "Cloudflare"),
    u.raw ? el("button", { class: "row", "aria-expanded": String(open), onclick: () => { ui.raw[name] = !open; render(); } }, el("div", { class: "row-main" }, "원본 응답"), el("span", { class: "row-value" }, open ? "접기" : "보기")) : null,
    open && u.raw ? el("pre", { class: "raw" }, JSON.stringify(u.raw, null, 2)) : null));
  if (info) out.push(el("div", { class: "group" },
    el("a", { class: "row", href: info.site, target: "_blank", rel: "noopener noreferrer" }, info.siteLabel),
    el("a", { class: "row", href: info.docs, target: "_blank", rel: "noopener noreferrer" }, info.docsLabel)));
  else if (ui.confirm === name) out.push(el("div", { class: "confirm", style: "margin-top:1.25rem" },
    el("p", {}, "해제하면 이 서비스의 사용량을 더 볼 수 없어요. 다시 보려면 새로 로그인해야 해요."),
    el("button", { class: "secondary", onclick: () => { ui.confirm = null; render(); } }, "취소"),
    el("button", { class: "secondary danger", onclick: () => { closeSheet(); disconnect(name); } }, "연결 해제")));
  else out.push(el("div", { class: "group" }, el("button", { class: "row danger", onclick: () => { ui.confirm = name; render(); } }, "연결 해제")));
  return out;
}

function openSheet(id) {
  ui.sheet = id; ui.confirm = null; ui.opener = document.activeElement && document.activeElement.getAttribute("aria-label");
  render();
  $(".backdrop").classList.add("opening");
  $(".sheet .glass").focus({ preventScroll: true });
}
function closeSheet() {
  const opener = ui.opener;
  ui.sheet = null; ui.confirm = null; ui.servicesMsg = "";
  render();
  // 시트를 연 버튼으로 돌아가요. (키보드·VoiceOver)
  const back = [...document.querySelectorAll("button[aria-label]")].find((b) => b.getAttribute("aria-label") === opener);
  if (back) back.focus({ preventScroll: true });
}

const SHEETS = {
  services: { title: "표시할 서비스", body: renderServicesSheet },
  widget: { title: "iOS 위젯", body: renderWidgetSheet },
};
function renderSheet() {
  const id = ui.sheet, old = document.querySelector(".sheet");
  if (!id) { if (old && old.parentNode) { $("#sheet").replaceChildren(); document.body.classList.remove("locked"); } return; }
  // 값이 새로 와서 다시 그려도 스크롤과 포커스가 그대로 있게 해요.
  const top = old ? old.scrollTop : 0, focused = old && old.contains(document.activeElement) && document.activeElement.getAttribute("aria-label");
  const title = SHEETS[id] ? SHEETS[id].title : PROVIDERS[id].title;
  const sheet = el("section", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": title },
    el("div", { class: "sheet-head" }, el("span"), el("h2", {}, title), el("button", { class: "glass", "aria-label": "닫기", onclick: closeSheet }, icon("close"))),
    SHEETS[id] ? SHEETS[id].body() : serviceSheet(id));
  $("#sheet").replaceChildren(el("div", { class: "backdrop", onclick: (e) => { if (e.target === e.currentTarget) closeSheet(); } }, sheet));
  document.body.classList.add("locked");
  sheet.scrollTop = top;
  if (focused) { const b = [...sheet.querySelectorAll("[aria-label]")].find((n) => n.getAttribute("aria-label") === focused); if (b) b.focus({ preventScroll: true }); }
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
  const head = [logoEl(meta), el("h2", {}, meta.title), u && u.plan ? el("span", { class: "plan" }, u.plan) : null];
  const card = el("section", { class: "card" }, s.connected
    ? el("button", { class: "card-head", "aria-label": meta.title + " 자세히", onclick: () => openSheet(name) }, head, chevron())
    : el("div", { class: "card-head" }, head));
  if (!s.connected && SECRET_INFO[name]) {
    const info = SECRET_INFO[name];
    card.append(el("p", { class: "empty" }, "연결 안 됨"), secretNote(info),
      el("a", { class: "text-link", href: info.docs, target: "_blank", rel: "noopener noreferrer" }, info.docsLabel));
    return card;
  }
  if (!s.connected && s.configured === false) {
    const hint = SETUP_HINT[name];
    card.append(el("p", { class: "empty" }, "설정 필요"),
      el("p", { class: "note" }, "Cloudflare → 이 Worker → Settings → Variables and Secrets에 " + hint.secrets + "을 Secret으로 넣으면 연결할 수 있어요."),
      el("a", { class: "text-link", href: hint.docs, target: "_blank", rel: "noopener noreferrer" }, hint.label));
    return card;
  }
  if (!s.connected) {
    card.append(el("div", { class: "status-row" }, el("span", { class: "status-text" }, "연결 안 됨"),
      connectButton(name, PASTE[name] && flows.paste[name].open ? "로그인 열기" : "연결하기")));
    const p = connectPanel(name);
    if (p) card.append(p);
    return card;
  }
  if (u && u.windows && u.windows.length) card.append(renderWindows(name, u.windows));
  else card.append(el("p", { class: "empty" }, u ? "사용량 정보가 없어요." : s.relay
    ? "GitHub Actions의 첫 갱신을 기다리는 중이에요. 레포 → Actions → 'Codex·Muse 사용량 중계' → Run workflow로 바로 실행할 수 있어요."
    : "아직 사용량이 없어요. 새로고침을 눌러보세요."));
  card.append(...renderNotices(name, s));
  return card;
}

// Muse 인증은 GitHub Secret에서만 관리해요. 화면에는 쿠키 입력란을 만들지 않아요.
const SECRET_INFO = {
  muse: {
    secret: "MUSE_COOKIE",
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

function renderServicesSheet() {
  const hidden = new Set(state.hidden || []), order = serviceOrder();
  let slot = 0;
  return [el("div", { class: "group" }, order.map((name, i) => {
    const on = !hidden.has(name), title = PROVIDERS[name].title;
    return el("div", { class: "row toggle-row" + (on ? "" : " off") },
      el("span", { class: "slot" }, on ? String(++slot) : ""),
      logoEl(PROVIDERS[name]),
      el("span", { class: "toggle-name" }, title),
      el("span", { class: "order" },
        el("button", { disabled: i === 0, "aria-label": title + " 위로", onclick: () => moveService(name, -1) }, icon("up")),
        el("button", { disabled: i === order.length - 1, "aria-label": title + " 아래로", onclick: () => moveService(name, 1) }, icon("down"))),
      el("input", { type: "checkbox", role: "switch", class: "switch", checked: on, "aria-label": title + " 표시", onchange: (e) => setHidden(name, !e.target.checked, e.target) }));
  })),
  el("p", { class: ui.servicesMsg ? "err foot-note" : "foot-note", style: "margin-bottom:0" }, ui.servicesMsg || "번호는 대시보드와 위젯에 나오는 순서예요. 작은·중간 위젯은 4번까지, 큰 위젯은 5번까지 보여줘요. 끄면 자동 조회도 멈추고 연결은 유지돼요.")];
}

// 연달아 누르면 하나씩 순서대로 저장해요. 앞선 저장의 응답이 나중에 누른 결과를 되돌리지 않게, 마지막 것만 화면에 반영해요.
let saving = Promise.resolve();
const lastSave = {};

async function saveSettings(key, value, undo) {
  ui.servicesMsg = "";
  render();
  const job = lastSave[key] = saving.then(() => api("/api/settings", { method: "POST", body: JSON.stringify({ [key]: value }) }));
  saving = job.catch(() => {});
  try {
    const saved = await job;
    if (lastSave[key] === job) state[key] = saved[key];
    return true;
  } catch (e) {
    if (lastSave[key] === job) undo();
    ui.servicesMsg = "저장하지 못했어요: " + e.message;
    render();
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
  if (await saveSettings("hidden", next, () => { state.hidden = before; }) && !hide) load(true);
}

async function moveService(name, step) {
  const before = serviceOrder();
  const i = before.indexOf(name), j = i + step;
  if (j < 0 || j >= before.length) return;
  const next = before.slice();
  [next[i], next[j]] = [next[j], next[i]];
  state.order = next;
  await saveSettings("order", next, () => { state.order = before; });
}

// ---- iOS 위젯 ----

function renderWidgetSheet() {
  const msg = el("div", { class: "note" });
  return el("div", { class: "panel" },
    el("ol", { class: "steps" },
      el("li", {}, "App Store에서 무료 앱 Scriptable을 설치하세요."),
      el("li", {}, "아래 '위젯 스크립트 복사'를 누르세요."),
      el("li", {}, "Scriptable에서 오른쪽 위 +를 누르고 붙여넣은 뒤, 제목을 'AI 사용량'으로 바꾸세요."),
      el("li", {}, "홈 화면을 길게 눌러 Scriptable 위젯을 추가하세요."),
      el("li", {}, "위젯을 길게 눌러 '위젯 편집'에서 'AI 사용량'을 고르세요.")),
    el("button", { class: "primary", onclick: () => copyWidget(msg) }, "위젯 스크립트 복사"),
    el("button", { class: "secondary", onclick: () => rotateWidgetKey(msg) }, "위젯 키 새로 만들기"), msg,
    el("span", { class: "note" }, "스크립트에는 위젯 전용 키가 들어 있어요. 남에게 보여줬다면 키를 새로 만들고 다시 복사하세요."));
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
  try {
    await api("/api/widget/key", { method: "POST", body: JSON.stringify({ rotate: true }) });
  } catch (e) {
    msg.className = "err";
    msg.textContent = "키를 바꾸지 못했어요: " + e.message;
    return;
  }
  msg.className = "note";
  msg.textContent = "새 키를 만들었어요. '위젯 스크립트 복사'를 다시 눌러 Scriptable에 붙여넣으세요.";
}

// ---- 그리기 ----

function renderRefresh() {
  const btn = $("#refresh");
  const busy = ui.refreshing || Object.values(relayWait).some((w) => !w.error);
  btn.disabled = ui.refreshing;
  btn.className = "glass" + (busy ? " busy" : "");
  btn.setAttribute("aria-label", busy ? "갱신 중" : "새로고침");
}

function render() {
  renderRefresh();
  if (!state) return;
  const active = document.activeElement;
  const wasTyping = active && active.tagName === "TEXTAREA" && !active.readOnly;
  const shown = shownServices();
  const times = shown.map((n) => state[n] && state[n].usage && state[n].usage.fetched_at).filter(Boolean);
  $("#updated").textContent = [times.length ? ago(Math.min(...times)) + " 갱신" : "", ui.loadError].filter(Boolean).join(" · ");
  $("#cards").replaceChildren(...(shown.length ? shown.map(renderCard) : [el("section", { class: "card" }, el("p", { class: "empty", style: "padding:1rem" }, "보여줄 서비스가 없어요. 아래 '표시할 서비스'에서 켜 주세요."))]));
  $("#settings").replaceChildren(
    linkRow("표시할 서비스", (SERVICES.length - (state.hidden || []).length) + "/" + SERVICES.length, () => openSheet("services")),
    linkRow("iOS 위젯", "", () => openSheet("widget")));
  renderSheet();
  if (wasTyping) { const t = document.querySelector(".panel textarea"); if (t) t.focus(); }
  tickResets();
}

// 두 서비스의 완료 시점은 다를 수 있어 각각 새 결과를 기다려요.
const relayWait = {};
let loading = false, queued = null;

async function load(refresh) {
  if (refresh) { ui.refreshing = true; renderRefresh(); }
  // 조회 중에 또 부르면 끝난 뒤 한 번 더 조회해요. (누른 새로고침이 무시되지 않게)
  if (loading) { queued = { refresh: refresh || !!(queued && queued.refresh) }; return; }
  loading = true;
  try {
    state = await api("/api/usage" + (refresh ? "?refresh=1" : ""));
    ui.loadError = "";
    for (const name of RELAY_SERVICES) {
      const p = state[name];
      const d = p && p.dispatch;
      if (!p || !p.connected) { delete relayWait[name]; continue; }
      if (d && d.started) relayWait[name] = { since: d.at, until: Date.now() + 150000 };
      else if (d && d.reason === "recent" && d.at > (relayWait[name]?.since || 0)) relayWait[name] = { since: d.at, until: Date.now() + 90000 };
      else if (d && d.reason === "error") relayWait[name] = { error: d.error, since: state.now };
    }
  } catch (e) {
    // 이미 보여주던 값이 있으면 그대로 두고, 못 불러왔다는 것만 알려줘요.
    ui.loadError = "최신 값을 불러오지 못했어요 (" + e.message + ")";
    if (!state) $("#cards").replaceChildren(el("section", { class: "card" }, el("p", { class: "err" }, "사용량을 불러오지 못했어요 (" + e.message + ")")));
  } finally {
    loading = false;
    if (refresh) ui.refreshing = false;
  }
  scheduleRelayCheck();
  render();
  if (queued) {
    const next = queued;
    queued = null;
    await load(next.refresh);
  }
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
  try { await api("/api/" + name + "/disconnect", { method: "POST", body: "{}" }); }
  catch (e) { alert("연결을 해제하지 못했어요: " + e.message); }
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
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && ui.sheet) closeSheet(); });
addEventListener("scroll", () => document.body.classList.toggle("scrolled", scrollY > 44), { passive: true });
// 최신 서버 상태를 읽고, 중계 데이터가 오래됐으면 서버가 조회를 요청해요.
setInterval(() => { if (!document.hidden && !anyPaste("busy") && !anyPaste("open") && !Object.keys(flows.device).length) load(false); }, 60000);
// 위젯의 새로고침 아이콘은 /?refresh=1로 열려요. 바로 새로 조회하고 주소는 원래대로 돌려놔요.
const fromWidget = new URLSearchParams(location.search).get("refresh") === "1";
if (fromWidget) history.replaceState(null, "", "/");
load(fromWidget).then(() => resumeDevice("grok"));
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
  }).catch(() => null);
  if (!res) err.textContent = "연결하지 못했어요. 인터넷 연결을 확인해 주세요.";
  else if (res.ok) location.reload();
  else err.textContent = (await res.json().catch(() => ({}))).error || "로그인 실패";
});
`;

function shell(body, script = "") {
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#000000">
<meta name="color-scheme" content="dark">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="AI 사용량">
<meta name="robots" content="noindex">
<title>AI 사용량</title>
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(ICON_SVG)}">
<link rel="apple-touch-icon" href="data:image/svg+xml,${encodeURIComponent(ICON_SVG)}">
<style>${STYLE}</style>
</head>
<body><main${script === SCRIPT ? "" : ' class="plain-page"'}>${body}</main>${script ? `<script>${script}</script>` : ""}</body>
</html>`;
}

const TITLE = `<div class="hero"><h1>AI 사용량</h1><p class="subtitle">${SERVICE_LIST.map((s) => s.title).join("·")} 사용량</p></div>`;

export function renderPage({ authed, setupMissing }) {
  if (setupMissing) {
    return shell(`
<header>${TITLE}</header>
<section class="card">
  <div class="card-head"><h2>설정이 하나 남았어요</h2></div>
  <p class="setup">Cloudflare 대시보드 → 이 Worker → <b>Settings → Variables and Secrets</b>에서
  <b>Secret</b> 타입으로 <code>DASHBOARD_PASSWORD</code>를 추가해 주세요. 저장하면 바로 적용돼요.</p>
</section>`);
  }
  if (!authed) {
    return shell(
      `
<header>${TITLE}</header>
<form id="login" class="card login">
  <div class="card-head"><h2>로그인</h2></div>
  <span class="note">대시보드 비밀번호를 입력하세요.</span>
  <input id="pw" type="password" aria-label="대시보드 비밀번호" autocomplete="current-password" required>
  <button type="submit" class="primary">들어가기</button>
  <div id="err" class="err"></div>
</form>`,
      LOGIN_SCRIPT
    );
  }
  return shell(
    `
<header class="top"><span class="top-title" aria-hidden="true">AI 사용량</span><button id="refresh" class="glass" aria-label="새로고침"><span class="i i-refresh" aria-hidden="true"></span></button></header>
<div class="hero"><h1>AI 사용량</h1><p id="updated" class="subtitle"></p></div>
<div id="cards" class="cards"><p class="empty">불러오는 중…</p></div>
<p class="foot-note">막대의 세로선은 초기화까지의 기간 중 지금 위치예요. 색이 세로선을 넘으면 기간보다 빨리 쓰고 있다는 뜻이에요.</p>
<p class="head-note">설정</p>
<div id="settings" class="group"></div>
<div class="group"><button id="logout" class="row danger">로그아웃</button></div>
<div id="sheet"></div>`,
    SCRIPT
  );
}


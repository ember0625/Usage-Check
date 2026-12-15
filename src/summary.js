import { SERVICES } from "./services.js";

// 위젯 값(index.js의 readWidget)을 한도 두 개(5시간·주간)로 줄인 요약이에요.
// 켜진 서비스만 대시보드에서 정한 순서대로 담아요.
export function summarize(data) {
  const byId = Object.fromEntries(SERVICES.map((s) => [s.id, s]));
  const services = data.order
    .filter((id) => byId[id] && !data.hidden.includes(id))
    .map((id) => {
      const { title, weeklyOnly, widgetGroup } = byId[id];
      const p = data[id];
      const windows = p.connected ? p.windows : [];
      return {
        id,
        title,
        connected: p.connected,
        ok: p.ok,
        fetched_at: p.fetched_at,
        refreshing: !!p.refreshing,
        weekly_only: !!weeklyOnly,
        five_hour: weeklyOnly ? null : pick(windows, "5시간", widgetGroup),
        weekly: pick(windows, "주간", widgetGroup),
      };
    });
  return { now: data.now, services };
}

// widget.js의 pickWindow와 같은 규칙: 그룹이 있으면 그 그룹만, 여럿이면 가장 많이 쓴 한도.
function pick(windows, label, group) {
  let best = null;
  for (const w of windows) {
    const name = w.label === "주간 (전체 모델)" ? "주간" : w.label;
    const match = group ? name === `${group} ${label}` : name === label || name.endsWith(` ${label}`);
    if (match && Number.isFinite(w.used_percent) && (!best || w.used_percent > best.used_percent)) best = w;
  }
  return best && { used_percent: best.used_percent, resets_at: best.resets_at ?? null };
}

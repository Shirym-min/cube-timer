export const panelNames = {
  scramble: "スクランブル", diagram: "展開図", clock: "タイマー",
  stats: "統計", trend: "グラフ", records: "記録",
};
export type Panel = keyof typeof panelNames;
export const panels = Object.keys(panelNames) as Panel[];
export type Rect = { x: number; y: number; w: number; h: number };
export type Layout = Record<Panel, Rect>;
export const mobileQuery = "(max-width: 760px)";
const box = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
export const desktopLayout: Layout = {
  scramble: box(0, 0, 56, 22), diagram: box(56, 0, 20, 22),
  clock: box(0, 22, 76, 40), stats: box(0, 62, 76, 10),
  trend: box(0, 72, 76, 28), records: box(76, 0, 24, 100),
};
export const phoneLayout: Layout = {
  scramble: box(0, 0, 100, 22), diagram: box(58, 72, 42, 28),
  clock: box(0, 22, 100, 50), stats: box(0, 72, 58, 28),
  trend: box(0, 72, 100, 28), records: desktopLayout.records,
};
export const statNames = ["ベスト", "mo3", "ao5", "ao12", "ao50", "ao100", "平均", "ワースト", "記録数"];
export function validLayout(layout: Layout | undefined) {
  if (layout === undefined) return true;
  return !!layout && panels.every(key => {
    const r = layout[key];
    return r && [r.x, r.y, r.w, r.h].every(Number.isInteger) &&
      r.x >= 0 && r.y >= 0 && r.w >= 10 && r.h >= 8 && r.x + r.w <= 100 && r.y + r.h <= 100;
  });
}
export function overlaps(layout: Layout, visible: Panel[]) {
  return visible.some((key, i) => visible.slice(i + 1).some(other => {
    const a = layout[key], b = layout[other];
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  }));
}
export function adjust(r: Rect, dx: number, dy: number, resize: boolean): Rect {
  const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, Math.round(v)));
  return resize
    ? { ...r, w: clamp(r.w + dx, 10, 100 - r.x), h: clamp(r.h + dy, 8, 100 - r.y) }
    : { ...r, x: clamp(r.x + dx, 0, 100 - r.w), y: clamp(r.y + dy, 0, 100 - r.h) };
}

export function visiblePanels(phone: boolean, diagram: boolean, trend: boolean, hidden: string[]) {
  return panels.filter(key => {
    if (key === "records") return !phone;
    if (key === "diagram") return diagram;
    if (key === "trend") return !phone && trend;
    if (key === "stats") return statNames.some(name => !hidden.includes(name) &&
      (phone ? name !== "mo3" : !["平均", "ワースト", "記録数"].includes(name)));
    return true;
  });
}

import { expect, it } from "vitest";
import { DEFAULT_SETTINGS, materialize, validOperation } from "../src/lib/model";
import { adjust, desktopLayout, overlaps, phoneLayout, visiblePanels } from "../src/lib/timerLayout";

it("keeps layout edits on the board and permits adjacent panels", () => {
  const panels = visiblePanels(false, true, true, []);
  expect(overlaps(desktopLayout, panels)).toBe(false);
  expect(overlaps(phoneLayout, visiblePanels(true, true, true, []))).toBe(false);
  const clock = adjust(desktopLayout.clock, 500, -500, false);
  expect(clock).toEqual({ x: 24, y: 0, w: 76, h: 40 });
  expect(overlaps({ ...desktopLayout, clock }, panels)).toBe(true);
  expect(adjust(clock, 400, -500, true)).toEqual({ x: 24, y: 0, w: 76, h: 8 });
});

it("accepts legacy settings and rejects invalid imported panel and display choices", () => {
  const op = { id: crypto.randomUUID(), entityId: "settings", stamp: 1, kind: "settings" as const,
    value: { ...DEFAULT_SETTINGS, hold: 750, desktopLayout, phoneLayout } };
  expect(validOperation(op)).toBe(true);
  const legacy = { ...op, value: { theme: "light", accent: "#2459e0", hold: 300, precision: 2,
    phases: 1, inspection: true, sound: true, hideRunning: true, showDiagram: true } };
  if (!validOperation(legacy)) throw Error("legacy preferences rejected");
  expect(materialize([legacy]).settings).toMatchObject({ hideRunning: true, digitSize: "normal", hiddenStats: [] });
  for (const patch of [{ desktopLayout: {} }, { phoneLayout: null }, { hiddenStats: ["unknown"] },
    { digitFont: "invalid" }, { desktopLayout: { ...desktopLayout, clock: { ...desktopLayout.clock, w: 101 } } }]) {
    expect(validOperation({ ...op, value: { ...op.value, ...patch } })).toBe(false);
  }
});

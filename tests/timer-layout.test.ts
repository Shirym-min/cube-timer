import { expect, it } from "vitest";
import { DEFAULT_SETTINGS, materialize, validOperation } from "../src/lib/model";
it("accepts legacy settings and rejects invalid display choices", () => {
  const op = { id: crypto.randomUUID(), entityId: "settings", stamp: 1, kind: "settings" as const,
    value: { ...DEFAULT_SETTINGS, hold: 750, desktopLayout: {}, phoneLayout: {} } };
  expect(validOperation(op)).toBe(true);
  const settings = materialize([op]).settings;
  expect(settings).not.toHaveProperty("desktopLayout");
  expect(settings).not.toHaveProperty("phoneLayout");
  const legacy = { ...op, value: { theme: "light", accent: "#2459e0", hold: 300, precision: 2,
    phases: 1, inspection: true, sound: true, hideRunning: true, showDiagram: true } };
  if (!validOperation(legacy)) throw Error("legacy preferences rejected");
  expect(materialize([legacy]).settings).toMatchObject({ hideRunning: true, digitSize: "normal", hiddenStats: [] });
  for (const patch of [{ hiddenStats: ["unknown"] }, { digitFont: "invalid" }]) {
    expect(validOperation({ ...op, value: { ...op.value, ...patch } })).toBe(false);
  }
});

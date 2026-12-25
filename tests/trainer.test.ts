import { test, expect } from "vitest";
import { puzzles } from "cubing/puzzles";
import { progress, trainerFrames, inFrame, outer, pairs, cross } from "../src/lib/smartLogic";
import { advancedCase, combineTurns, suggest, timeline } from "../src/lib/smartAnalysis";
import library from "../src/data/algorithm-library.json";
const base = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
test("all 24 frames map the selected colors back to sensor moves", () => {
  for (const bottom of "UDLRFB") {
    const frames = trainerFrames(base, bottom);
    expect(new Set(frames.map((f) => f.front)).size).toBe(4);
    for (const { rotation, front } of frames) {
      expect(inFrame(base, bottom + " " + front, bottom, rotation)).toBe("D F");
      expect(outer(base, rotation + " D F")).toBe(bottom + " " + front);
    }
  }
});
test("suggests a separate insertion for every available slot", async () => {
  const scramble = "R U R' L' U L B U B' B' U B";
  const state = base.applyAlg(scramble);
  const hints = await suggest(scramble, "D");
  expect(hints.length).toBe(4);
  for (const [i, slot] of ["FR", "FL", "BL", "BR"].entries()) {
    const hint = hints.find((h) => h.name.endsWith(slot));
    expect(hint).toBeDefined();
    const end = state.applyAlg(hint!.alg);
    expect(cross(end) && pairs(end)[i]).toBe(true);
  }
});
test("checks advanced recognition on recorded solutions", () => {
  for (const set of ["WV", "VLS", "COLL", "ZBLL"] as const) {
    for (const entry of library[set]) {
      const v = entry.variants[0];
      const scramble = outer(base, v.setup);
      const moves = outer(base, v.alg)
        .split(" ")
        .flatMap((m) => (m.endsWith("2") ? [m[0], m[0]] : [m]))
        .map((move, i) => ({ move, ms: i * 100 }));
      const result = timeline(base, { scramble, smart: { moves, inspection: 0 } });
      const i = set === "WV" || set === "VLS" ? 4 : 5;
      const stage = result.stages[i];
      const match = advancedCase(base.applyAlg(stage.from), stage.turns, i, result.seq.slice(stage.start));
      expect(match?.name.split(" · "), entry.name).toContain(entry.name);
    }
  }
});

test("trainer merges repeated faces and tracks both halves of a double turn", () => {
  const turns = "B B U U R R' F2 F' L' L'".split(" ");
  const alg = combineTurns(turns);
  expect(alg).toBe("B2 U2 F L2");
  expect(base.applyAlg(alg).isIdentical(base.applyAlg(turns.join(" ")))).toBe(true);
  const check = progress(base, alg);
  expect(check(base.applyAlg("B"))?.index).toBe(0);
  expect(check(base.applyAlg("B B U'"))?.index).toBe(1);
  expect(check(base.applyAlg(alg))?.done).toBe(true);
});

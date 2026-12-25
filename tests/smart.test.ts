import { test, expect } from "vitest";
import { puzzles } from "cubing/puzzles";
import { Alg } from "cubing/alg";
import { outer, goal, progress, solved, pairs, cross, inFrame, down } from "../src/lib/smartLogic";
import { recognize, suggest, timeline } from "../src/lib/smartAnalysis";
import library from "../src/data/algorithm-library.json";
const base = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
test("all practice cases accept the solution in the sensor frame", () => {
  for (const [set, cases] of Object.entries(library)) {
    for (const c of cases) {
      const v = c.variants[0];
      const p = base.applyAlg(outer(base, v.setup));
      expect(goal(p, set), c.name).toBe(false);
      expect(goal(p.applyAlg(outer(base, v.alg)), set), c.name).toBe(true);
    }
  }
});
test("recognizes last layer regardless of AUF and alternatives", () => {
  for (const set of ["PLL", "OLL", "COLL", "ZBLL"] as const) {
    for (const c of library[set]) {
      const p = base.applyAlg(outer(base, "U " + c.variants[0].setup + " U2"));
      const found = recognize(p, set);
      expect(found?.name, c.name).toBe(c.name);
      expect(goal(p.applyAlg(found!.alg), set)).toBe(true);
    }
  }
});
test("rotation normalization", () => {
  for (const f of Object.keys(down)) {
    expect(inFrame(base, f, f)).toBe("D");
  }
});
test("scramble correction, half-turn in either direction, arbitrary solution", () => {
  const check = progress(base, "R2 U");
  expect(check(base.applyAlg("R'"))?.next).toBe("R'");
  expect(check(base.applyAlg("R F"))).toBeNull();
  expect(check(base.applyAlg("R' R' F F' U"))?.done).toBe(true);
  const p = base.applyAlg("R U R'");
  expect(goal(p.applyAlg("R D D' U' R' U"), "F2L")).toBe(true);
  expect(goal(p.applyAlg("R D D' U' R' U"))).toBe(false);
});
test("trainer preserves solved pairs and distinguishes a skipped phase", async () => {
  const alg = "R U R'";
  const [hint] = await suggest(alg, "D");
  const p = base.applyAlg(alg + " " + hint.alg);
  expect(cross(p) && pairs(p).every(Boolean)).toBe(true);
  const moves = new Alg(alg)
    .invert()
    .toString()
    .split(" ")
    .map((move, i) => ({ move, ms: i * 400 }));
  const { stages } = timeline(base, { scramble: alg, smart: { moves, inspection: 0 } });
  expect(stages.map((s) => s.ms)).toEqual([0, 0, 0, 0, 800, 0, 0]);
  expect(solved(base.applyAlg(alg + " " + hint.alg))).toBe(true);
});

import { sampleSolve } from "../src/lib/sampleSolve";
import { analyze, inspectTurns } from "../src/lib/smartAnalysis";
test("the sample ends solved and separates four F2L insertions", async () => {
  const smart = sampleSolve.smart!;
  const p = base.applyAlg(sampleSolve.scramble).applyAlg(smart.moves.map((t) => t.move).join(" "));
  expect(solved(p)).toBe(true);
  const result = await analyze({ scramble: sampleSolve.scramble, smart });
  expect(result.stages.slice(1).map((s) => s.label)).toEqual(["BL", "BR", "FL", "FR", "OLL 27", "T Perm"]);
  expect(result.details[3].skipped).toEqual([0, 1]);
  for (const [i, s] of result.stages.entries()) {
    const from = base.applyAlg(s.from);
    const actual = from.applyAlg(s.turns.join(" "));
    const d = result.details[i];
    expect(from.applyAlg(d.compact).isIdentical(actual)).toBe(true);
    if (d.shorter) {
      const alt = from.applyAlg(d.shorter.alg);
      expect(cross(alt)).toBe(true);
      if (i > 0) expect(pairs(actual).every((ok, k) => !ok || pairs(alt)[k])).toBe(true);
    }
  }
  expect(result.stages.every((s) => s.ms > 0)).toBe(true);
  expect(result.stages.reduce((n, s) => n + s.ms, 0)).toBe(sampleSolve.ms);
});

test("overlapping cancellations never change the resulting cube", () => {
  for (const seq of ["U U' U", "U R R' U' F F' B", "R2 R2 U U U", "R L R' L' F2"]) {
    const compact = inspectTurns(base, seq.split(" ")).compact;
    expect(base.applyAlg(compact).isIdentical(base.applyAlg(seq))).toBe(true);
  }
});
test("full solve accepts alternate PLL and OLL sequences", () => {
  for (const set of ["PLL", "OLL"] as const) {
    for (const c of library[set]) {
      const p = base.applyAlg(outer(base, c.variants[0].setup));
      const alg = outer(base, "U U' " + c.variants[0].alg + " F F'");
      expect(goal(p.applyAlg(alg), set)).toBe(true);
    }
  }
});
test("last-slot and last-layer suggestions reach the stated goal", async () => {
  for (const set of ["WV", "VLS", "OLL", "PLL", "ZBLL", "COLL"] as const) {
    const entry = library[set][0];
    const setup = outer(base, entry.variants[0].setup);
    const hints = await suggest(setup, "D");
    const hint = hints.find((h) => h.name === entry.name || h.name.startsWith(set + " "));
    expect(hint, set).toBeDefined();
    expect(goal(base.applyAlg(setup + " " + hint!.alg), set)).toBe(true);
  }
});

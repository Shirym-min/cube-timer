import { test, expect } from "vitest";
import { puzzles } from "cubing/puzzles";
import { createSearch } from "../src/lib/fmc/search";
import { inspect, isHTR, combine } from "../src/lib/fmc/state";
import { guide, drStep } from "../src/lib/fmc/guide";
import { progress } from "../src/lib/smartLogic";

const base = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
const solver = createSearch(base);
const scramble = "R' U' F U2 F' D F2 U' R D' B U' L' U2 F2 U R2 F2 R2 D L2 D B2 R' U' F".split(" ");
const target = base.applyAlg(scramble.join(" "));
test("F/B EO, E-slice displacement, twist and true HTR", () => {
  expect(inspect(base.applyMove("F")).bad).toEqual(["UF", "DF", "FR", "FL"]);
  expect(inspect(base.applyMove("R"))).toMatchObject({
    bad: [],
    middle: ["UR", "DR"],
    twist: ["UFR", "UBR", "DFR", "DBR"],
  });
  expect(isHTR(base.applyAlg("B2 L2 U2 F2"))).toBe(true);
  expect(isHTR(base.applyAlg("U D'"))).toBe(false);
  expect(combine(["R", "U", "U'", "R2"])).toEqual(["R'"]);
});
test("machine solution solves in under 20 moves", () => {
  const solution = solver.machine(scramble)!;
  expect(solution.length).toBeLessThan(20);
  expect(target.applyAlg(solution.join(" ")).isIdentical(base)).toBe(true);
});
test.each([0, 1, 2])("level %i verifies all stage boundaries, including the NISS switch", (level) => {
  const routes = solver.routes(scramble, level);
  expect(routes.some((r) => r.inverse)).toBe(level === 2);
  expect(routes.some((r) => r.htr)).toBe(level > 0);
  expect(routes[0].solution.length).toBe(Math.min(...routes.map((r) => r.solution.length)));
  for (const route of routes) {
    expect(target.applyAlg(route.solution.join(" ")).isIdentical(base)).toBe(true);
    const stages = guide(base, scramble, route);
    for (const [i, stage] of stages.entries()) {
      const start = base.applyAlg(stage.start.join(" "));
      const p = start.applyAlg(stage.moves.join(" "));
      expect(inspect(p).bad).toHaveLength(0);
      if (i > 0) {
        expect(inspect(start).bad).toHaveLength(0);
        expect(inspect(p).twist).toHaveLength(0);
        expect(inspect(p).middle).toHaveLength(0);
      }
      if (stage.title === "DR") {
        let cursor = start;
        for (const [index, move] of stage.moves.entries()) {
          const explanation = drStep(cursor, stage.moves, index);
          expect(explanation).toContain(move);
          expect(explanation).not.toMatch(/undefined|（）。|でが/);
          cursor = cursor.applyMove(move);
        }
      }
      if (stage.title === "HTR") expect(isHTR(p)).toBe(true);
      if (stage.title === "仕上げ") expect(p.isIdentical(base)).toBe(true);
      expect(stage.detail).not.toContain("undefined");
    }
  }
});
test("partial sensor half turn and hints based on the current position", () => {
  const match = progress(base, "F2 U");
  expect(match(base.applyMove("F'"))?.next).toBe("F'");
  expect(match(base.applyAlg("F F U"))?.done).toBe(true);
  expect(solver.hint("F", 0)).toContain("EOまであと1手");
  expect(solver.hint("R", 0)).toContain("DRまであと1手");
  expect(solver.hint("U", 2)).toContain("HTRまであと1手");
  expect(solver.hint("R2", 2)).toContain("仕上げはあと1手");
});
test("DR explains setup moves, the 4c2e trigger and completion", () => {
  const moves = ["U'", "R'"];
  const start = base.applyAlg("R U");
  expect(drStep(start, moves, 0)).toContain("UF→UR");
  expect(drStep(start, moves, 0)).toContain("UR→FR");
  expect(drStep(start, moves, 0)).toContain("右面");
  expect(drStep(base.applyMove("R"), moves, 1)).toContain("中央の段");
  expect(drStep(base, moves, 2)).toContain("DR達成");
});

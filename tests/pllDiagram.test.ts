import { expect, test } from "vitest";
import { puzzles } from "cubing/puzzles";
import { Alg } from "cubing/alg";
import { pllDiagram } from "../src/lib/smartAnalysis";
import { auf } from "../src/lib/smartLogic";

const base = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
const t = "R U R' U' R' F R2 U' R' U' R U R' F'";
const ua = "R U' R U R U R U' R' U' R2";
test.each([t,ua,""])("PLL diagram removes arbitrary AUF for %s", alg => {
  const expected = base.applyAlg(new Alg(alg).invert());
  for (const u of auf) {
    const start = expected.applyAlg(u);
    const diagram = pllDiagram(start, []);
    expect(diagram.corners).toEqual(expected.patternData.CORNERS.pieces.slice(0,4));
    expect(diagram.edges).toEqual(expected.patternData.EDGES.pieces.slice(0,4));
    expect(start.applyAlg(diagram.auf).isIdentical(expected)).toBe(true);
  }
});

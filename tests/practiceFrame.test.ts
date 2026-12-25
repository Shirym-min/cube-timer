import { expect, test } from "vitest";
import { puzzles } from "cubing/puzzles";
import { inFrame, outer, practiceFrame, practiceGoal } from "../src/lib/smartLogic";
import { recallFaces } from "../src/lib/recallFaces";

const base = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
test("all 24 grips agree on diagram, setup and sensor moves", async () => {
  const faces = "ULFRBD";
  const colors = ["white", "orange", "limegreen", "red", "#26f", "yellow"];
  for (const top of faces) {
    const options = practiceFrame(top, top).options;
    expect(new Set(options).size).toBe(4);
    for (const front of options) {
      const { rotation } = practiceFrame(top, front);
      const diagram = await recallFaces("", "white", rotation);
      expect(diagram.U[4]).toBe(colors[faces.indexOf(top)]);
      expect(diagram.F[4]).toBe(colors[faces.indexOf(front)]);
      const local = "U R2 F' B D L";
      const sensor = outer(base, (rotation + " " + local).trim());
      expect(sensor[0]).toBe(top);
      expect(inFrame(base, sensor, "D", rotation)).toBe(local);
    }
  }
});
test("final AUF is optional for permutation sets and does not end an unfinished algorithm", () => {
  for (const set of ["PLL", "ZBLL", "COLL", "CMLL"]) {
    expect(practiceGoal(base.applyAlg("U2"), set, true)).toBe(true);
    expect(practiceGoal(base.applyAlg("U2"), set, false)).toBe(false);
    expect(practiceGoal(base.applyAlg("R U"), set, true)).toBe(false);
    expect(practiceGoal(base, set, false)).toBe(true);
  }
});

import { test, expect } from "vitest";
import { puzzles } from "cubing/puzzles";
import { Alg } from "cubing/alg";
import { outer, solved } from "../src/lib/smartLogic";
import { analyze } from "../src/lib/smartAnalysis";
import { CubePosition, turnsFor, turnsInGrip } from "../src/lib/cubeMotion";
import { sliceReplay, measuredSlices } from "../src/lib/sliceReplay";

const base = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
const z = "R U S' R' U' R S (M' R') U R U' Rw'";
const u = "U' R2 U' S' U2 S U' R2";

async function reconstruct(seq: string) {
  const moves = seq.split(" ").map((move,i) => ({ move, ms: i * 50 }));
  const scramble = new Alg(seq).invert().toString();
  return analyze({ scramble, smart: { moves, inspection: 0 } });
}

test.each([u, z, new Alg(u).invert().toString(), new Alg(z).invert().toString()])("replay %s as physical layers", async alg => {
  const seq = outer(base, alg);
  const result = await reconstruct(seq);
  const text = result.notation.map(t => t.text).filter(Boolean).join(" ");
  expect(text).toBe(new Alg(alg).expand().toString().replaceAll("2'", "2"));
  const { frame, steps } = result.replay!;
  expect(steps.map(t => t.turn).join(" ")).toBe(text);
  expect(result.details[6].slices.map(t => t.move)).toEqual(text.split(" ").filter(m => /^[SM]/.test(m)));
  expect(solved(base.applyAlg(new Alg(seq).invert()).applyAlg(text))).toBe(true);
  const state = new CubePosition();
  const rendered = turnsInGrip(text, frame);
  for (const [i, step] of steps.entries()) {
    if (step.turn.startsWith("S")) {
      expect(state.pieces.filter(piece => rendered[i].includes(piece))).toHaveLength(8);
      expect(step.to - step.from).toBe(1);
    }
    state.apply(rendered[i]);
  }
  const reference = new CubePosition();
  reference.reset(turnsFor(alg));
  expect(state.pieces.every((p,i) => p.equals(reference.pieces[i]))).toBe(true);
});

test("AUF, reversed sensor order, merged M' R' and split half turns", async () => {
  const result = await reconstruct("U " + outer(base,z).replace("F B'", "B' F").replace("R' L R'", "R2 L") + " U'");
  expect(result.replay?.steps.map(t => t.turn).join(" ")).toBe("U R U S' R' U' R S M' R' U R U' Rw' U'");
  const split = await reconstruct(outer(base,u).replaceAll("R2", "R R"));
  expect(split.replay?.steps.map(t => t.turn).join(" ")).toBe(u);
});

test("yawed S and wide turns match the grip and ordinary PLL stays untouched", async () => {
  for (const yaw of ["y", "y2", "y'"]) {
    const seq = outer(base, yaw + " " + z);
    const result = await reconstruct(seq);
    expect(result.replay?.frame).toBe(yaw);
    const actual = new CubePosition(), reference = new CubePosition();
    actual.reset(turnsInGrip(z, yaw));
    reference.reset(turnsFor(yaw + " " + z + " " + new Alg(yaw).invert()));
    expect(actual.pieces.every((p,i) => p.equals(reference.pieces[i]))).toBe(true);
  }
  const ordinary = await reconstruct("R U' R U R U R U' R' U' R2");
  expect(ordinary.replay).toBeUndefined();
  const turns = outer(base, u).split(" ");
  expect(sliceReplay(base, "D", "Ua Perm", turns, 0, { inspection: 0,
    moves: turns.map((move, i) => ({ move, ms: i * 300 })) })).toBeUndefined();
});

test("gyro-supported S pairs restore the grip for an unlisted sequence", () => {
  const alg = "U S R U S' R";
  const moves = outer(base, alg).split(" ").map((move, i) => ({ move, ms: i * 40 }));
  const pairs = [{ from: 1, to: 2 }, { from: 5, to: 6 }];
  const result = measuredSlices(base, "", 0, { moves, inspection: 0 }, pairs);
  expect(result?.steps.map(s => s.turn).join(" ")).toBe(alg);
  expect(measuredSlices(base, "", 0, { moves, inspection: 0 }, pairs.slice(0,1))).toBeUndefined();
});

test.each(["S","M","E"])("unlisted OLL reconstructs gyro-confirmed %s and preserves PLL", async slice => {
  const { Quaternion, Vector3 } = await import("three");
  const axis = new Vector3().setComponent("MES".indexOf(slice),1);
  const q = new Quaternion().setFromAxisAngle(axis,(slice === "S" ? -1 : 1)*Math.PI/2);
  const filler = slice === "E" ? "R R'" : "U U'";
  const alg = slice + " " + filler + " " + slice + "' " + (slice === "E" ? "" : "U ") + "F R U R' U' F'";
  const seq = outer(base,alg) + " " + outer(base,u);
  const moves = seq.split(" ").map((move,i) => ({move, ms: 200+i*45}));
  const poses = [0,110,200,245,300,350,380,425,480,540].map(ms => ({ms,pose:ms >= 200 && ms < 380 ? q : new Quaternion()}));
  const scramble = new Alg(seq).invert().toString();
  const result = await analyze({scramble,smart:{inspection:0,moves,poses}});
  expect(result.details[5].slices.map(s => s.move)).toEqual([slice, slice+"'"]);
  expect(result.notation.slice(0,result.stages[5].end).map(n => n.text).filter(Boolean).join(" ")).toBe(alg);
  expect(result.replay?.steps.map(s => s.turn).join(" ")).toBe(alg + " " + u);
  const plain = await analyze({scramble,smart:{inspection:0,moves}});
  expect(plain.details[5].slices).toHaveLength(0);
});

test("a single slice carries its center basis through later ordinary turns", async () => {
  const { replaySections } = await import("../src/lib/cubeMotion");
  const { joinReplays } = await import("../src/lib/sliceReplay");
  for (const alg of ["M U R", "S' L F", "E2 R B"]) {
    const moves = outer(base,alg).split(" ").map((move,i) => ({move,ms:i*50}));
    const trace = {moves,inspection:0};
    const part = measuredSlices(base,"",0,trace,[{from:0,to:1}],2)!;
    const actual = new CubePosition(), expected = new CubePosition();
    actual.reset(replaySections(joinReplays([part],trace)!).flatMap(s => s.turns));
    expected.reset(turnsFor(alg));
    expect(actual.pieces.every((p,i) => p.equals(expected.pieces[i]))).toBe(true);
  }
});

import { test, expect } from "vitest";
import { Quaternion, Vector3 } from "three";
import { detectRegrips, orientedTrace, detectSlices } from "../src/lib/regrips";
import { puzzles } from "cubing/puzzles";
import { outer, down } from "../src/lib/smartLogic";
import { analyze } from "../src/lib/smartAnalysis";
import type { Trace } from "../src/lib/smartLogic";
function estimateRegrips(...args: Parameters<typeof detectRegrips>) {
  const events = detectRegrips(...args);
  return events && [events.length];
}
function trace(axis: string, points: number[][]): Trace {
  const v = new Vector3().setComponent("xyz".indexOf(axis), 1);
  return {
    inspection: 0,
    moves: [],
    poses: points.map(([ms, a]) => ({ ms, pose: new Quaternion().setFromAxisAngle(v, (a * Math.PI) / 180) })),
  };
}
const phase = { name: "F2L 2", at: 0, ms: 1000, recognition: 0 };
const turn = [
  [0, 0],
  [50, 28],
  [100, 59],
  [150, 90],
  [260, 91],
];
test("F2L regrips require a settled turn about the cross normal", () => {
  for (const [cross, axis] of [
    ["D", "y"],
    ["U", "y"],
    ["F", "z"],
    ["R", "x"],
  ]) {
    for (const a of "xyz")
      expect(estimateRegrips(trace(a, turn), cross, [phase])).toEqual([a === axis ? 1 : 0]);
  }
  const smooth = Array.from({ length: 10 }, (_, i) => [i * 32, i * 10]);
  expect(estimateRegrips(trace("y", [...smooth, [410, 90]]), "D", [phase])).toEqual([1]);
  for (const points of [
    [
      [0, 0],
      [90, 40],
      [180, 15],
    ],
    [
      [0, 0],
      [120, 85],
      [180, 9],
      [310, 0],
    ],
    [
      [0, 0],
      [800, 90],
      [980, 90],
    ],
  ]) {
    expect(estimateRegrips(trace("y", points), "D", [phase])).toEqual([0]);
  }
});
test("a rotation-free variant requires stronger evidence during execution", () => {
  const t = trace("z", turn);
  expect(estimateRegrips(t, "D", [{ ...phase, name: "PLL", expectedAxes: "" }])).toEqual([0]);
  expect(estimateRegrips(t, "D", [{ ...phase, name: "PLL", expectedAxes: "z" }])).toEqual([1]);
});
test("paired turns need matching gyro motion, and slices don't count as regrips", () => {
  for (const [axis, moves, notation] of [
    ["x", "L' R", "M"],
    ["y", "U D'", "E"],
    ["z", "F' B", "S"],
  ]) {
    const t = trace(axis, turn);
    const seq = moves.split(" ");
    t.moves = seq.map((move, i) => ({ move, ms: 80 + i * 25 }));
    const slices = detectSlices(t, seq, 0);
    expect(slices.map((s) => s.move)).toEqual([notation]);
    expect(estimateRegrips(t, "D", [{ ...phase, name: "Cross", slices }])).toEqual([0]);
    expect(detectSlices({ ...t, poses: [] }, seq, 0)).toEqual([]);
    t.moves[1].ms = 320;
    expect(detectSlices(t, seq, 0, true)).toEqual([]);
  }
});
test("H perm matches four M2s with interleaved outer turn packets", async () => {
  const seq = "R L' R L' D' L2 R2 U2 R R L L D' R2 L2".split(" ");
  let ms = 0;
  const moves = seq.map((move) => ({ move, ms: (ms += 30) }));
  const result = await analyze({ scramble: "M2 U M2 U2 M2 U M2", smart: { inspection: 0, moves } });
  expect(result.details[6].slices.map((s) => s.move)).toEqual(["M2", "M2", "M2", "M2"]);
});

test("a grip can settle around a quarter turn without holding the first arrival angle", () => {
  const wobble = trace("y", [
    [0, 0],
    [60, 38],
    [120, 76],
    [160, 92],
    [200, 81],
    [240, 98],
  ]);
  expect(estimateRegrips(wobble, "D", [phase])).toEqual([1]);
});

test("a sampled gradual quarter turn is distinct from a jump across missing data", () => {
  const slow = trace("y", [
    [0, 0],
    [120, 16],
    [250, 34],
    [370, 52],
    [510, 73],
    [660, 90],
    [820, 90],
  ]);
  expect(estimateRegrips(slow, "D", [phase])).toEqual([1]);
});

test("a continuous half turn is one regrip", () => {
  const half = trace("y", [
    [0, 0],
    [50, 40],
    [100, 80],
    [145, 100],
    [180, 134],
    [230, 174],
    [330, 180],
  ]);
  expect(estimateRegrips(half, "D", [phase])).toEqual([1]);
});

test("F2L accepts either quick yaw when a face turn confirms the new grip", () => {
  for (const sign of [-1, 1]) {
    const points = [
      [0, 0],
      [32, 31],
      [64, 60],
      [96, 81],
      [128, 94],
      [160, 89],
      [192, 45],
      [224, 2],
      [330, 0],
    ];
    const t = trace(
      "y",
      points.map(([ms, a]) => [ms, a * sign]),
    );
    t.moves = [
      { ms: 135, move: "R" },
      { ms: 350, move: "U" },
    ];
    expect(estimateRegrips(t, "D", [phase])).toEqual([2]);
    expect(estimateRegrips({ ...t, moves: [] }, "D", [phase])).toEqual([0]);
    expect(estimateRegrips({ ...t, poses: trace("x", points).poses }, "D", [phase])).toEqual([0]);
  }
});

test("a quick y precedes the next face, carries over and y' restores the original notation", async () => {
  const base = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
  const t = trace("y", [
    [0, 0],
    [50, -42],
    [100, -87],
    [135, -94],
    [160, -90],
    [230, -41],
    [290, 0],
    [400, 0],
  ]);
  t.moves = [
    { ms: 0, move: "F" },
    { ms: 108, move: "R" },
    { ms: 180, move: "F'" },
    { ms: 330, move: "R2" },
  ];
  const events = detectRegrips(t, "D", [phase])!;
  expect(orientedTrace(base, "D", t, events).map((m) => m.text)).toEqual(["F", "y F", "L'", "y' R2"]);
});
test("rotation notation round-trips to the exact sensor moves for every cross and mixed axes", async () => {
  const base = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
  const seq = "U2 F' D L B' R F2 L' U";
  const t = { moves: seq.split(" ").map((move, i) => ({ move, ms: i * 130 })), inspection: 0 };
  const events = [
    { ms: 110, sensorAxis: 1, amount: 1 },
    { ms: 225, sensorAxis: 0, amount: -1 },
    { ms: 600, sensorAxis: 2, amount: 2 },
  ];
  for (const cross of Object.keys(down)) {
    const notation = orientedTrace(base, cross, t, events);
    expect(outer(base, down[cross] + " " + notation.map((n) => n.text).join(" "))).toBe(seq);
  }
});

test("calibration follows the actual first grip and x and z after Cross", async () => {
  const base = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
  const q = new Quaternion();
  const moves: Trace["moves"] = [];
  let path = "y2";
  q.setFromAxisAngle(new Vector3(0, 1, 0), -Math.PI);
  for (const [i, rotation] of ["", "x", "z", "x'", "z2"].entries()) {
    if (rotation) {
      const axis = new Vector3().setComponent("xyz".indexOf(rotation[0]), 1);
      const angle = rotation.endsWith("2") ? -Math.PI : rotation.endsWith("'") ? Math.PI / 2 : -Math.PI / 2;
      q.premultiply(new Quaternion().setFromAxisAngle(axis, angle));
      path += " " + rotation;
    }
    moves.push({ move: outer(base, path + " F"), ms: i * 200, pose: q.clone() });
  }
  expect(moves[0].move).toBe("B");
  const trace = { inspection: 0, calibrated: true, moves };
  expect(orientedTrace(base, "U", trace, []).map(t => t.text)).toEqual(["F", "x F", "z F", "x' F", "z2 F"]);
});

test("calibrated notation round-trips all 24 sensor orientations", async () => {
  const base = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
  const { turnsFor } = await import("../src/lib/cubeMotion");
  const { trainerFrames } = await import("../src/lib/smartLogic");
  const frames = [..."DUBFLR"].flatMap(bottom => trainerFrames(base, bottom));
  const moves = frames.map(({rotation}, i) => {
    const pose = new Quaternion();
    for (const {axis,angle} of turnsFor(rotation)) pose.premultiply(new Quaternion().setFromAxisAngle(axis, angle));
    return { ms: i * 200, move: outer(base, (rotation + " R'").trim()), pose };
  });
  const shown = orientedTrace(base, "F", { inspection: 0, calibrated: true, moves }, []);
  expect(shown.every(t => t.turn === "R'")).toBe(true);
  expect(outer(base, shown.map(t => t.text).join(" "))).toBe(moves.map(t => t.move).join(" "));
});

test("a calibrated solve keeps x and z at the Cross to F2L transition", async () => {
  const { sampleSolve } = await import("../src/lib/sampleSolve");
  const { timeline } = await import("../src/lib/smartAnalysis");
  const base = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
  const smart = sampleSolve.smart!;
  const { stages } = timeline(base, { scramble: sampleSolve.scramble, smart });
  const first = stages[0].end;
  const x = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
  const zx = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -Math.PI / 2).multiply(x);
  const moves = smart.moves.map((m,i) => ({ ...m, pose: i < first ? new Quaternion() : i === first ? x : zx }));
  const result = await analyze({ scramble: sampleSolve.scramble, smart: { ...smart, moves, calibrated: true } });
  expect(result.notation[first].before).toEqual(["x"]);
  expect(result.notation[first + 1].before).toEqual(["z"]);
  expect(result.rotations?.[1]).toBe(2);
  expect(result.stages.map(s => s.ms)).toEqual(stages.map(s => s.ms));
  expect(outer(base, result.notation.map(t => t.text).join(" "))).toBe(moves.map(t => t.move).join(" "));
});

test("calibrated F2L keeps the top face through wrist twists while tracking yaw", async () => {
  const { sampleSolve } = await import("../src/lib/sampleSolve");
  const { timeline } = await import("../src/lib/smartAnalysis");
  const base = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
  const smart = sampleSolve.smart!;
  const { stages } = timeline(base, { scramble: sampleSolve.scramble, smart });
  const first = stages[0].end;
  const yaw = new Quaternion().setFromAxisAngle(new Vector3(0,1,0), -Math.PI / 2);
  for (const axis of [new Vector3(1,0,0), new Vector3(0,0,1)]) {
    const tilt = new Quaternion().setFromAxisAngle(axis, -Math.PI / 2);
    const moves = smart.moves.map((m,i) => ({...m, pose:
      i < first + 1 ? new Quaternion() : i < first + 4 ? tilt : yaw }));
    const result = await analyze({scramble: sampleSolve.scramble, smart: {...smart, moves, calibrated: true}});
    expect(result.notation.slice(first, stages[5].start).flatMap(m => m.before)).toEqual(["y"]);
    expect(outer(base, result.notation.map(t => t.text).join(" "))).toBe(moves.map(t => t.move).join(" "));
  }
});

test("moderate wrist tilt does not change the top outside F2L, but deliberate rotations still register", async () => {
  const base = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
  for (const axis of ["x","z"]) {
    const poses = trace(axis, [[0,0],[100,-58],[200,0],[300,-85]]).poses!;
    const moves = poses.map(p => ({...p, move:"R"}));
    const shown = orientedTrace(base, "D", {inspection:0, moves, calibrated:true}, []);
    expect(shown.map(t => t.before)).toEqual([[],[],[],[axis]]);
    const t = trace(axis, [[0,0],[100,76],[250,76],[350,0]]);
    expect(detectRegrips(t, "D", [{...phase, name:"Cross"}])).toEqual([]);
  }
});

test("ambiguous Cross tilts prefer the detected bottom for every color and keep yaw", async () => {
  const base = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
  const { turnsFor } = await import("../src/lib/cubeMotion");
  for (const [cross, frame] of Object.entries(down)) {
    for (const axis of [new Vector3(1,0,0), new Vector3(0,0,1)]) {
      const bottom = new Quaternion();
      for (const t of turnsFor(frame)) bottom.premultiply(new Quaternion().setFromAxisAngle(t.axis,t.angle));
      const pose = (angle: number) => new Quaternion().setFromAxisAngle(axis, angle*Math.PI/180).multiply(bottom);
      const moves = [90,50,50,50,50].map((a,i) => ({ms: i*130, pose: pose(a), move: outer(base, frame+" U")}));
      const shown = orientedTrace(base,cross,{calibrated:true,inspection:0,moves},[],{start:2,end:5});
      expect(shown[1].before).toHaveLength(1);
      expect(shown.slice(1).map(n => n.turn)).toEqual(["U","U","U","U"]);
      expect(shown[2].orientation[5]).toBe(cross);
    }
  }
});

test("F2L repairs a late Cross regrip only after evidence persists", async () => {
  const base = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
  const tilted = new Quaternion().setFromAxisAngle(new Vector3(1,0,0),Math.PI/2);
  const moves = [true,true,false,true,false,false,false,false].map((t,i) =>
    ({ms:i*100,move:"U",pose:t ? tilted : new Quaternion()}));
  const shown = orientedTrace(base,"D",{calibrated:true,inspection:0,moves},[],{start:1,end:8});
  expect(shown.slice(0,4).flatMap(m => m.before)).toEqual([]);
  expect(shown[4].before).toEqual(["x"]);
  expect(shown.slice(4).every(m => m.turn === "U")).toBe(true);
  expect(shown[7].turn).toBe("U");
});

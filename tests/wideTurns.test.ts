import { expect, test } from "vitest";
import { Alg } from "cubing/alg";
import { puzzles } from "cubing/puzzles";
import { Quaternion } from "three";
import { detectWideTurns } from "../src/lib/wideTurns";
import { orientedTrace } from "../src/lib/regrips";
import { outer, type Trace } from "../src/lib/smartLogic";
import { CubePosition, replaySections, turnsFor } from "../src/lib/cubeMotion";
import { analyze } from "../src/lib/smartAnalysis";

const base = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
function pose(alg: string) {
  const q = new Quaternion();
  for (const t of turnsFor(alg)) q.premultiply(new Quaternion().setFromAxisAngle(t.axis, t.angle));
  return q;
}

function recording(alg: string, grip = ""): Trace {
  const seq = outer(base, (grip + " " + alg).trim()).split(" ");
  const poses: Trace["poses"] = [];
  let q = pose(grip);
  const beforeFirst = { ms:-120, pose:q };
  const moves = alg.split(" ").map((turn,i) => {
    const ms = i*180;
    if (i) poses.push({ms:ms-120,pose:q});
    const end = turn.includes("w") ? pose(turn).multiply(q) : q;
    poses.push({ms:ms-35,pose:q.clone().slerp(end,.5)},{ms,pose:end});
    q = end;
    return {ms,move:seq[i],pose:q};
  });
  return {inspection:0, calibrated:true, beforeFirst, moves, poses:poses.filter(p => p.ms >= 0)};
}

test("all wide faces, primes and doubles follow the physical axis in different grips", () => {
  for (const grip of ["","y","z x","x2 y'"]) {
    for (const face of "RLUDFB") for (const suffix of ["","'","2"]) {
      const alg = face+"w"+suffix+" U R F";
      const trace = recording(alg,grip);
      const wides = detectWideTurns(trace,new Set());
      expect(wides).toHaveLength(1);
      const shown = orientedTrace(base,"D",trace,[],undefined,wides);
      expect(shown.map(t => t.text).join(" ")).toBe(alg);
    }
  }
});

test("unlisted wide turns render as two layers with the following turns in the correct frame", async () => {
  const alg = "U Rw U R' U' Rw' F R U R' U' F'";
  const smart = recording(alg);
  const scramble = new Alg(outer(base,alg)).invert().toString();
  const result = await analyze({scramble,smart});
  expect(result.notation.map(t => t.text).join(" ")).toBe(alg);
  expect(result.replay?.steps.filter(s => s.turn.includes("w")).map(s=>s.turn)).toEqual(["Rw","Rw'"]);
  const rendered = new CubePosition(), reference = new CubePosition();
  const turns = [...turnsFor(outer(base,alg).split(" ").slice(0,result.replay!.start).join(" ")),
    ...replaySections(result.replay!).flatMap(s => s.turns)];
  expect(rendered.pieces.filter(p => turns[1].includes(p))).toHaveLength(17);
  rendered.reset(turns);
  reference.reset(turnsFor(alg));
  expect(rendered.pieces.every((m,i) => m.equals(reference.pieces[i]))).toBe(true);
});

test("opposite direction, unrelated tilt, early regrip, missing poses and slice packets are rejected", () => {
  const t = recording("U Rw F");
  const detect = (trace: Trace) => detectWideTurns(trace,new Set());
  expect(detect({...t, moves:t.moves.map((m,i) => i===1 ? {...m,move:"L'"} : m)})).toEqual([]);
  expect(detect({...t, moves:t.moves.map((m,i) => i===1 ? {...m,move:"D"} : m)})).toEqual([]);
  expect(detect({...t, poses:[{ms:0,pose:pose("")},{ms:20,pose:pose("")},{ms:85,pose:pose("x")},{ms:180,pose:pose("x")}]})).toEqual([]);
  expect(detect({inspection:0,moves:[{ms:0,move:"L"}]})).toEqual([]);
  expect(detectWideTurns(t,new Set([1]))).toEqual([]);
});

test("two packets of Rw2 count as one wide turn", () => {
  const t = recording("U Rw2 F");
  t.moves.splice(1,1,{ms:125,move:"L",pose:pose("x")},{ms:180,move:"L",pose:pose("x2")});
  const wides = detectWideTurns(t,new Set());
  expect(wides.map(w=>[w.from,w.to])).toEqual([[1,2]]);
  expect(orientedTrace(base,"D",t,[],undefined,wides).map(m=>m.text)).toEqual(["U","","Rw2","F"]);
});

test("wide turn and adjacent outer turn use separate STM even with identical sensor packets", async () => {
  const {cfopTrace} = await import("../src/lib/cfopProfile");
  const t = recording("U Rw L F");
  const wides = detectWideTurns(t,new Set());
  expect(wides.map(w=>[w.from,w.to])).toEqual([[1,1]]);
  const phases = Array.from({length:7},(_,i) => ({
    ms: i ? 0 : 540, recognition:0, start:0, turns:i ? [] : t.moves.map(m=>m.move), wides:i ? [] : wides,
  }));
  expect(cfopTrace(phases,t.moves).times).toEqual([0,180,360,540]);
});

test("uncalibrated wide turns absorb their matching regrip and retain unrelated turns", () => {
  const t = recording("U Rw F U Rw' R");
  t.calibrated = false;
  const events = [{ms:180,sensorAxis:0,amount:1},{ms:720,sensorAxis:0,amount:-1}];
  const shown = orientedTrace(base,"D",t,events,undefined,detectWideTurns(t,new Set()));
  expect(shown.map(m=>m.text).join(" ")).toBe("U Rw F U Rw' R");
});

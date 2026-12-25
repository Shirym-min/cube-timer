import { Alg } from "cubing/alg";
import type { KPattern } from "cubing/kpuzzle";
export type PoseSample = { ms: number; pose: import("./smartCube").Quaternion };
export type Trace = {
  calibrated?: boolean;
  beforeFirst?: PoseSample;
  poses?: PoseSample[];
  moves: { move: string; ms: number; rotations?: number; pose?: import("./smartCube").Quaternion }[];
  rotations?: number;
  inspection: number;
};
export const faceNames: Record<string, string> = { U: "白", L: "橙", F: "緑", R: "赤", B: "青", D: "黄" };
export const auf = ["", "U", "U2", "U'"];
export const down: Record<string, string> = { D: "", U: "x2", F: "x'", B: "x", L: "z'", R: "z" };
export function fixed(p: KPattern, orbit: string, i: number) {
  const o = p.patternData[orbit];
  return o.pieces[i] === i && o.orientation[i] === 0;
}
export const slots = [
  [4, 8],
  [5, 9],
  [6, 11],
  [7, 10],
];
export const cross = (p: KPattern) => [4, 5, 6, 7].every((i) => fixed(p, "EDGES", i));
export const pairs = (p: KPattern) => slots.map(([c, e]) => fixed(p, "CORNERS", c) && fixed(p, "EDGES", e));
export const oriented = (p: KPattern) =>
  ["EDGES", "CORNERS"].every((o) => p.patternData[o].orientation.slice(0, 4).every((x) => x === 0));
export const solved = (p: KPattern) => p.isIdentical(p.kpuzzle.defaultPattern());
export function goal(p: KPattern, set?: string): boolean {
  if (!set) return solved(p);
  if (set === "CMLL")
    return auf.some((u) => {
      const aligned = p.applyAlg(u);
      return aligned.patternData.CORNERS.pieces.every((_, i) => fixed(aligned, "CORNERS", i));
    });
  if (!cross(p) || !pairs(p).every(Boolean)) return false;
  if (set === "F2L") return true;
  if (!oriented(p)) return false;
  if (["OLL", "WV", "VLS"].includes(set)) return true;
  if (set === "COLL") return goal(p, "CMLL");
  return auf.some((u) => solved(p.applyAlg(u)));
}
// Express wide turns, slices and rotations in the fixed sensor frame.
const faces = "ULFRBD";
const expansion: Record<string, string> = {
  r: "L x",
  l: "R x'",
  u: "D y",
  d: "U y'",
  f: "B z",
  b: "F z'",
  M: "R L' x'",
  S: "F' B z",
  E: "U D' y'",
};
export function outer(base: KPattern, alg: string) {
  let frame = base;
  const moves: string[] = [];
  for (const leaf of new Alg(alg).expand().childAlgNodes()) {
    const m = leaf.toString().replace(/^([URFDLB])w/, (_, face: string) => face.toLowerCase()),
      a = expansion[m[0]];
    const parts = a ? new Alg(a).expand().toString().split(" ") : [m];
    for (const part of parts) {
      let amount = (part.endsWith("'") ? -1 : 1) * (m.includes("2") ? 2 : 1);
      if (a && m.endsWith("'")) amount *= -1;
      const suffix = Math.abs(amount) === 2 ? "2" : amount < 0 ? "'" : "";
      const index = faces.indexOf(part[0]);
      if (index < 0) frame = frame.applyMove(part[0] + suffix);
      else moves.push(faces[frame.patternData.CENTERS.pieces[index]] + suffix);
    }
  }
  return moves.join(" ");
}
export function progress(base: KPattern, target: string) {
  const steps = target.split(/\s+/).filter(Boolean);
  const states = [base];
  for (const m of steps) states.push(states.at(-1)!.applyMove(m));
  return (p: KPattern) => {
    for (let i = steps.length; i >= 0; i--) {
      if (p.isIdentical(states[i])) return { done: i === steps.length, index: i, next: steps[i] };
      if (steps[i]?.endsWith("2")) {
        for (const m of [steps[i][0], steps[i][0] + "'"])
          if (p.isIdentical(states[i].applyMove(m))) return { done: false, index: i, next: m };
      }
    }
    return null;
  };
}

export function trainerFrames(base: KPattern, bottom: string) {
  return ["", "y", "y2", "y'"].map(yaw => {
    const rotation = [down[bottom], yaw].filter(Boolean).join(" ");
    const front = faces[base.applyAlg(rotation).patternData.CENTERS.pieces[2]];
    return { front, rotation };
  });
}

export function inFrame(base: KPattern, alg: string, face: string, rotation = down[face] || "") {
  return rotation ? outer(base, new Alg(rotation).invert() + " " + alg + " " + rotation) : alg;
}

// Each ring lists the front face after zero to three y turns.
const practiceRings: Record<string, string> = {
  U: "FRBL", D: "BRFL", F: "DRUL", B: "URDL", L: "FUBD", R: "FDBU",
};

export function practiceFrame(top: string, front: string) {
  const up = Object.hasOwn(practiceRings, top) ? top : "D";
  const options = [...practiceRings[up]];
  const index = Math.max(0, options.indexOf(front));
  const bottom = "DRBLFU"[faces.indexOf(up)];
  const rotation = [down[bottom], ["", "y", "y2", "y'"][index]].filter(Boolean).join(" ");
  return { up, front: options[index], options, rotation };
}

export function practiceGoal(p: KPattern, set: string, excludeAuf: boolean) {
  if (excludeAuf || ["F2L", "OLL", "WV", "VLS"].includes(set)) return goal(p, set);
  if (set === "CMLL" || set === "COLL") {
    return p.patternData.CORNERS.pieces.every((_, i) => fixed(p, "CORNERS", i))
      && (set === "CMLL" || goal(p, set));
  }
  return solved(p);
}

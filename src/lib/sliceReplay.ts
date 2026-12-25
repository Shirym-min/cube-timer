import { Alg } from "cubing/alg";
import type { KPattern } from "cubing/kpuzzle";
import { wideNotation, type WideTurn } from "./wideTurns";
import { axisGroups } from "./regrips";
import { down, outer, practiceFrame, type Trace } from "./smartLogic";

const ua = "R2 U' S' U2 S U' R2";
const z = "R U S' R' U' R S M' R' U R U' Rw'";
const variants: Record<string, string[]> = {
  "Ua Perm": [ua],
  "Ub Perm": [new Alg(ua).invert().toString().replaceAll("2'", "2")],
  "Z Perm": [z, new Alg(z).invert().toString()],
};

type Step = { from: number; to: number; turn: string };
type Section = { offset: number; frame: string; rotation?: string };
export type SliceReplay = { start: number; frame: string; steps: Step[]; rotation?: string; sections?: Section[] };
type Group = ReturnType<typeof axisGroups>[number];
const auf = (g: Group) => g.axis === 1 && !g.amount[1];
const signature = (g: Group) => [g.axis, ...g.amount].join("");

// Match the full sensor sequence, not just the case. The sensor can reorder
// commuting faces, split a half turn or merge M' R' into R2 L.
export function sliceReplay(base: KPattern, face: string, name: string, turns: string[], start: number, trace: Trace) {
  if (!variants[name]) return;
  const groups = axisGroups(turns);
  const first = groups[0] && auf(groups[0]) ? 1 : 0;
  const end = groups.length && auf(groups.at(-1)!) ? groups.length - 1 : groups.length;
  const core = groups.slice(first, end);
  for (const alg of variants[name]) {
    for (const yaw of ["", "y", "y2", "y'"]) {
      const expected = axisGroups(outer(base, (yaw + " " + alg).trim()).split(" "));
      if (core.length !== expected.length || !core.every((g,i) => signature(g) === signature(expected[i]))) continue;
      const tokens = alg.split(" ");
      const steps: Step[] = [];
      const add = (turn: string, from: number, to = from) => steps.push({ turn, from: start + from, to: start + to });
      for (let j = 0; j < core[0].from; j++) add(turns[j], j);
      let token = 0;
      for (const group of core) {
        const { from, to } = group;
        const move = tokens[token++];
        const compound = name === "Z Perm" && (move === "M'" || (move === "R" && tokens[token] === "M"));
        if (compound) {
          if (to <= from || to - from > 2) return;
          const split = move === "M'" ? to - 1 : from;
          add(move, from, split);
          add(tokens[token++], split + 1, to);
        } else {
          if (to - from > 1 || (to !== from && !move.includes("2") && !move.startsWith("S"))) return;
          if (move.startsWith("S") && (from === to || trace.moves[start + to].ms - trace.moves[start + from].ms > 150)) return;
          add(move, from, to);
        }
      }
      if (token !== tokens.length) return;
      for (let j = core.at(-1)!.to + 1; j < turns.length; j++) add(turns[j], j);
      const frame = [down[face], yaw].filter(Boolean).join(" ");
      return { start, frame, steps };
    }
  }
}

// Reconstruct in the grip at entry. A slice rotates the centers, so the
// following sensor faces must be translated through that new orientation.
export function measuredSlices(base: KPattern, frame: string, start: number, trace: Trace,
  slices: { from: number; to: number }[], end?: number, wides: WideTurn[] = []): SliceReplay | undefined {
  if (!slices.length && !wides.length) return;
  const faces = "ULFRBD";
  let grip = base.applyAlg(frame);
  const steps: Step[] = [];
  const local = (move: string) => faces[grip.patternData.CENTERS.pieces.indexOf(faces.indexOf(move[0]))] + move.slice(1);
  const rotations: string[] = [];
  for (let i = start; i < (end ?? trace.moves.length); i++) {
    const wide = wides.find(w => w.from === i);
    if (wide) {
      const move = local(trace.moves[i].move);
      const { turn, rotation } = wideNotation(move, wide.to !== i || move.endsWith("2"));
      steps.push({ from: i, to: wide.to, turn });
      rotations.push(rotation);
      grip = grip.applyMove(rotation);
      i = wide.to;
      continue;
    }
    const pair = slices.find(s => s.from + start === i);
    if (!pair) {
      steps.push({ from: i, to: i, turn: local(trace.moves[i].move) });
      continue;
    }
    const to = start + pair.to;
    const groups = axisGroups(trace.moves.slice(i, to + 1).map(m => local(m.move)));
    const { axis, amount: [a,b] } = groups[0];
    if (groups.length !== 1 || !a || a + b !== 4) return;
    const suffix = a === 2 ? "2" : a === (axis === 2 ? 3 : 1) ? "" : "'";
    const turn = "MES"[axis] + suffix;
    const rotation = "xyz"[axis] + (a === 2 ? "2" : a === 1 ? "'" : "");
    steps.push({ from: i, to, turn });
    rotations.push(rotation);
    grip = grip.applyMove(rotation);
    i = to;
  }
  if (!rotations.length) return;
  // Express the residual center rotation in the sensor frame. At a known
  // stage boundary the renderer can carry it into the following stage.
  const physical = base.applyAlg([frame, ...rotations, new Alg(frame).invert()].join(" ").trim());
  const order = physical.patternData.CENTERS.pieces.map(i => faces[i]);
  const rotation = practiceFrame(order[0], order[2]).rotation;
  if (rotation && end === undefined) return;
  return { start, frame, steps, rotation };
}

export function joinReplays(parts: SliceReplay[], trace: Trace): SliceReplay | undefined {
  if (!parts.length) return;
  const { start, frame } = parts[0];
  const steps: Step[] = [];
  const sections: Section[] = [];
  let cursor = start;
  function raw(until: number) {
    if (cursor >= until) return;
    sections.push({ offset: steps.length, frame: "" });
    while (cursor < until) {
      steps.push({ from: cursor, to: cursor, turn: trace.moves[cursor].move });
      cursor++;
    }
  }
  for (const part of parts) {
    raw(part.start);
    sections.push({ offset: steps.length, frame: part.frame, rotation: part.rotation });
    steps.push(...part.steps);
    cursor = part.steps.at(-1)!.to + 1;
  }
  raw(trace.moves.length);
  return { start, frame, steps, sections };
}

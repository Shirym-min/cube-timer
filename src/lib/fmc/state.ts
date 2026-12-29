import type { KPattern } from "cubing/kpuzzle";
export const edges = "UF UR UB UL DF DR DB DL FR FL BR BL".split(" ");
export const corners = "UFR UBR UBL UFL DFR DFL DBL DBR".split(" ");
export const turns = [..."UDRLFB"].flatMap((f) => [f, f + "2", f + "'"]);
export function invert(a: string[]) {
  return a
    .slice()
    .reverse()
    .map((m) => (m.endsWith("2") ? m : m.endsWith("'") ? m[0] : m + "'"));
}
export function inspect(p: KPattern) {
  const { EDGES: e, CORNERS: c } = p.patternData;
  const bad = edges.filter((_, i) => e.orientation[i]);
  const middle = edges.filter((_, i) => i < 8 && e.pieces[i] >= 8);
  const twist = corners.filter((_, i) => c.orientation[i]);
  const misplaced = [
    ...edges.filter((_, i) => e.pieces[i] !== i || e.orientation[i]),
    ...corners.filter((_, i) => c.pieces[i] !== i || c.orientation[i]),
  ];
  return { bad, middle, twist, misplaced };
}
export type Route = {
  inverse: boolean;
  eo: string[];
  dr: string[];
  htr?: string[];
  finish: string[];
  solution: string[];
};
export const levels = ["初級", "中級", "上級"];

// Within DR the edge orbits and the 96 reachable corner permutations
// distinguish true HTR from arrangements that only look reduced.
let halfCorners: Set<string> | undefined;
export function isHTR(p: KPattern) {
  const { bad, middle, twist } = inspect(p);
  if (
    bad.length ||
    middle.length ||
    twist.length ||
    p.patternData.EDGES.pieces.slice(0, 8).some((piece, i) => piece % 2 !== i % 2)
  )
    return false;
  if (!halfCorners) {
    halfCorners = new Set();
    const queue = [p.kpuzzle.defaultPattern()];
    for (const state of queue) {
      const key = state.patternData.CORNERS.pieces.join("");
      if (halfCorners.has(key)) continue;
      halfCorners.add(key);
      for (const face of "UDRLFB") queue.push(state.applyMove(face + "2"));
    }
  }
  return halfCorners.has(p.patternData.CORNERS.pieces.join(""));
}

export function combine(moves: string[]) {
  const result: string[] = [];
  const suffix = ["", "", "2", "'"];
  const amount = (m: string) => (m.endsWith("'") ? 3 : m.endsWith("2") ? 2 : 1);
  for (const move of moves) {
    const last = result.at(-1);
    if (last?.[0] !== move[0]) {
      result.push(move);
      continue;
    }
    result.pop();
    const n = (amount(last) + amount(move)) % 4;
    if (n) result.push(move[0] + suffix[n]);
  }
  return result;
}

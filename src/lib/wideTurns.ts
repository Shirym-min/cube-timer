import { Quaternion } from "three";
import type { Trace } from "./smartLogic";

const pairs = ["RL", "UD", "FB"];
const rad = Math.PI / 180;
export type WideTurn = { from: number; to: number; axis: number; initial: Quaternion };

// In the sensor frame Rw = L x, Lw = R x', and likewise on the other axes.
export function wideNotation(local: string, half: boolean) {
  const axis = pairs.findIndex(p => p.includes(local[0]));
  const side = pairs[axis].indexOf(local[0]);
  const prime = local.endsWith("'");
  const turn = pairs[axis][1-side] + "w" + (half ? "2" : prime ? "'" : "");
  const rotation = "xyz"[axis] + (half ? "2" : prime === (side === 1) ? "'" : "");
  return { turn, rotation };
}

export function detectWideTurns(trace: Trace, excluded: Set<number>, boundaries = new Set<number>()) {
  const { moves } = trace;
  const samples = trace.poses?.length ? [...trace.poses] :
    moves.flatMap(m => m.pose ? [{ ms: m.ms, pose: m.pose }] : []);
  if (trace.beforeFirst) samples.unshift(trace.beforeFirst);
  const result: WideTurn[] = [];
  const last = moves.at(-1);
  if (last?.pose && last.ms > (samples.at(-1)?.ms ?? 0)) samples.push({ ms: last.ms, pose: last.pose });
  if (samples.length < 2) return result;
  let cursor = 0;
  for (let i = 0; i < moves.length; i++) {
    if (excluded.has(i)) continue;
    const { move, ms } = moves[i];
    const axis = pairs.findIndex(p => p.includes(move[0]));
    const sign = (move[0] === pairs[axis][0] ? 1 : -1) * (move.endsWith("'") ? -1 : 1);
    const split = !move.endsWith("2") && moves[i+1]?.move === move && !excluded.has(i+1) && !boundaries.has(i+1) && moves[i+1].ms - ms <= 170;
    const earliest = Math.max(ms - 165, moves[i-1]?.ms ?? -Infinity);
    while (cursor < samples.length && samples[cursor].ms < earliest) cursor++;
    const first = samples[cursor];
    if (!first || first.ms > ms + 12) continue;
    const initial = new Quaternion().copy(first.pose).normalize();
    for (const to of split ? [i+1, i] : [i]) {
      const end = moves[to].ms;
      const latest = Math.min(end + 95, (moves[to+1]?.ms ?? Infinity) - 15);
      let j = cursor;
      while (j+1 < samples.length && samples[j+1].ms <= latest) j++;
      if (j === cursor || samples[j].ms < end - 55) continue;
      const half = to !== i || move.endsWith("2");
      const delta = initial.clone().invert().multiply(new Quaternion().copy(samples[j].pose).normalize());
      const component = [delta.x,delta.y,delta.z][axis];
      const angle = 2 * Math.acos(Math.min(1,Math.abs(delta.w))) / rad;
      if (Math.abs(angle - (half ? 180 : 90)) > (half ? 35 : 26)) continue;
      if (Math.abs(component) < .92 * Math.hypot(delta.x,delta.y,delta.z)) continue;
      if (!half && component * delta.w * sign <= 0) continue;
      // A regrip that settled well before the face event is independent.
      let k = cursor;
      while (k < j && samples[k+1].ms < ms - 85) k++;
      if (k > cursor && new Quaternion().copy(samples[k].pose).normalize()
        .angleTo(new Quaternion().copy(samples[j].pose).normalize()) < 20 * rad) continue;
      result.push({ from: i, to, axis, initial });
      i = to;
      cursor = j;
      break;
    }
  }
  return result;
}

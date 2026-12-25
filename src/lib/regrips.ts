import { wideNotation, type WideTurn } from "./wideTurns";
import { crossPointsDown, gripReader } from "./calibratedGrip";
import { Quaternion } from "three";
import type { KPattern } from "cubing/kpuzzle";
import { down, type Trace } from "./smartLogic";

type Phase = {
  name: string;
  at: number;
  ms: number;
  recognition: number;
  expectedAxes?: string;
  slices?: Slice[];
};
const degree = Math.PI / 180;

// Compare settled orientations in the cube's local coordinates. A continuous
// half turn counts once, even if it passes through a quarter turn.
export function detectRegrips(trace: Trace, cross: string, stages: Phase[]) {
  const samples = trace.poses?.length
    ? [...trace.poses]
    : trace.moves.flatMap(({ ms, pose }) => (pose ? [{ ms, pose }] : []));
  const last = trace.moves.at(-1);
  if (last?.pose && last.ms > (samples.at(-1)?.ms ?? 0)) samples.push({ ms: last.ms, pose: last.pose });
  if (samples.length < 2) return;
  const events: Regrip[] = [];
  const axes = "FB".includes(cross) ? "xzy" : "RL".includes(cross) ? "yxz" : "xyz";
  const start = new Quaternion().copy(samples[0].pose).normalize();
  const q = new Quaternion(),
    delta = new Quaternion();
  let anchor = samples[0].ms;
  const rest = start.clone();
  let stillSince = anchor;
  let moveIndex = 0;
  let early = false,
    middle = false;
  let landing:
    | {
        sensorAxis: number;
        ms: number;
        stage: number;
        axis: string;
        target: number;
        direction: number;
        valid: boolean;
        hold: number;
        nearQuarter: boolean;
      }
    | undefined;
  for (const { ms, pose } of samples.slice(1)) {
    q.copy(pose).normalize();
    if (q.angleTo(rest) > 6 * degree) {
      rest.copy(q);
      stillSince = ms;
    }
    const angle = start.angleTo(q) / degree;
    delta.copy(start).invert().multiply(q);
    const vector = [delta.x, delta.y, delta.z];
    const peak = Math.max(...vector.map(Math.abs));
    const dominant = vector.findIndex((v) => Math.abs(v) === peak);
    const axis = axes[dominant];
    const direction = Math.sign(vector[dominant] * delta.w);
    const aligned = peak > 0.94 * Math.hypot(...vector);
    // Stay in the same quarter-turn sector when a finger turn rocks the wrist.
    // Compare against the intended grip, not the first sample past the threshold.
    if (
      landing &&
      axis === landing.axis &&
      aligned &&
      (landing.target === 180 || direction === landing.direction) &&
      Math.abs(angle - landing.target) <= (axis === "y" ? 20 : 12)
    ) {
      const elapsed = ms - landing.ms;
      landing.nearQuarter ||= Math.abs(angle - 90) <= 10;
      while (moveIndex < trace.moves.length && trace.moves[moveIndex].ms < landing.ms - 25) moveIndex++;
      const turn = trace.moves[moveIndex];
      const quick =
        landing.axis === "y" &&
        stages[landing.stage].name.startsWith("F2L") &&
        landing.target === 90 &&
        landing.nearQuarter &&
        Math.abs(angle - 90) <= 15 &&
        elapsed >= 48 &&
        turn &&
        turn.ms <= ms + 20;
      if (elapsed >= landing.hold || quick) {
        if (landing.valid) {
          events.push({
            ms: landing.ms,
            sensorAxis: landing.sensorAxis,
            amount: landing.target === 180 ? 2 : -landing.direction,
          });
        }
        start.copy(q);
        anchor = ms;
        early = middle = false;
        landing = undefined;
      }
      continue;
    }
    landing = undefined;
    if (angle < 74) {
      // Distinguish a gradual, sampled turn from a jump across missing packets.
      if (ms - stillSince >= 110 || angle < 3) {
        start.copy(q);
        anchor = ms;
        early = middle = false;
      } else if (angle < 14) anchor = ms;
      else if (angle < 42) early = true;
      else if (early) middle = true;
      continue;
    }
    const i = stages.findIndex((s) => s.ms > 0 && ms > s.at && ms <= s.at + s.ms);
    if (i < 0 || !aligned || (angle > 106 && angle < 164)) continue;
    if (axis !== "y" && Math.min(Math.abs(angle - 90), 180 - angle) > 10) continue;
    const stage = stages[i];
    const speed = (angle * 1000) / Math.max(1, ms - anchor);
    const executing = ms > stage.at + stage.recognition;
    const unexpected = executing && stage.expectedAxes !== undefined && !stage.expectedAxes.includes(axis);
    const slice = stage.slices?.some((s) => s.axis === axis && ms >= s.start - 140 && ms <= s.end + 160);
    const valid =
      !slice &&
      (!stage.name.startsWith("F2L") || axis === "y") &&
      speed >= (unexpected ? 280 : middle ? 100 : 155) &&
      speed <= 2400;
    landing = {
      sensorAxis: dominant,
      ms,
      stage: i,
      axis,
      direction,
      target: angle > 135 ? 180 : 90,
      valid,
      hold: unexpected ? 175 : 90,
      nearQuarter: Math.abs(angle - 90) <= 10,
    };
  }
  return events;
}

type Regrip = { ms: number; sensorAxis: number; amount: number };
const faces = "ULFRBD";

// One entry per sensor turn preserves timestamps, pause markers and cancellation
// indices. Regrips precede the turn they affect and never contribute to HTM.
export function orientedTrace(base: KPattern, cross: string, trace: Trace, events: Regrip[],
  f2l?: { start: number; end: number }, wides: WideTurn[] = []) {
  const byEnd = new Map(wides.map(w => [w.to, w]));
  const split = new Set(wides.filter(w => w.from !== w.to).map(w => w.from));
  if (trace.calibrated && trace.moves.some(m => m.pose)) {
    const read = gripReader(base);
    let transition = false;
    return trace.moves.map((m, i) => {
      // A compound regrip after Cross may straddle the first two moves.
      const lockTop = !!f2l && i > f2l.start && i < f2l.end &&
        !(i === f2l.start + 1 && transition);
      // Confirm a late correction with two more moves, then apply it
      // from the first affected turn rather than leaving two wrong faces.
      const preferCross = f2l && i < f2l.end && (!lockTop || (
        i + 2 < f2l.end && crossPointsDown(trace.moves[i + 1].pose, cross) &&
        crossPointsDown(trace.moves[i + 2].pose, cross)
      ));
      const wide = byEnd.get(i);
      const result = read(m.move, wide?.initial ?? (split.has(i) ? undefined : m.pose),
        lockTop, preferCross ? cross : undefined, wide && { half: wide.from !== i || m.move.endsWith("2") });
      if (split.has(i)) return { ...result, turn: "", text: "" };
      if (i === f2l?.start) transition = result.before.some(t => /^[xz]/.test(t));
      return result;
    });
  }
  let frame = base.applyAlg(down[cross]);
  let cursor = 0;
  function local(face: string) {
    return faces[frame.patternData.CENTERS.pieces.indexOf(faces.indexOf(face))];
  }
  events = events.filter(e => !wides.some(w => w.axis === e.sensorAxis &&
    e.ms >= trace.moves[w.from].ms - 120 && e.ms <= trace.moves[w.to].ms + 140));
  return trace.moves.map(({ move, ms }, i) => {
    const before: string[] = [];
    const orientation = frame.patternData.CENTERS.pieces.map((i) => faces[i]).join("");
    while (cursor < events.length && events[cursor].ms <= ms + 25) {
      const e = events[cursor++];
      const face = local("RUF"[e.sensorAxis]);
      const axis = opposite.findIndex((pair) => pair.includes(face));
      const sign = opposite[axis][0] === face ? 1 : -1;
      const rotation = "xyz"[axis] + (e.amount === 2 ? "2" : e.amount * sign < 0 ? "'" : "");
      before.push(rotation);
      frame = frame.applyMove(rotation);
    }
    if (split.has(i)) return { before, orientation, turn: "", text: "" };
    let turn = local(move[0]) + move.slice(1);
    const wide = byEnd.get(i);
    if (wide) {
      const value = wideNotation(turn, wide.from !== i || move.endsWith("2"));
      frame = frame.applyMove(value.rotation);
      turn = value.turn;
    }
    return { before, turn, orientation, text: [...before, turn].join(" ") };
  });
}

const opposite = ["RL", "UD", "FB"];
// Independent outer faces commute. A sensor can report R L' R L' or R R L' L'
// for the same M2. Keep the raw range for timing and the replay.
export function axisGroups(turns: string[]) {
  const groups: { axis: number; from: number; to: number; amount: number[] }[] = [];
  for (const [i, m] of turns.entries()) {
    const axis = opposite.findIndex((pair) => pair.includes(m[0]));
    if (axis < 0) continue;
    if (groups.at(-1)?.axis !== axis) groups.push({ axis, from: i, to: i, amount: [0, 0] });
    const group = groups.at(-1)!;
    const side = opposite[axis].indexOf(m[0]);
    group.amount[side] = (group.amount[side] + (m.endsWith("2") ? 2 : m.endsWith("'") ? 3 : 1)) % 4;
    group.to = i;
  }
  return groups;
}

type Slice = { axis: string; move: string; from: number; to: number; start: number; end: number };
export function detectSlices(trace: Trace, turns: string[], offset: number, knownSlices = false) {
  const slices: Slice[] = [];
  const samples = trace.poses?.length
    ? trace.poses
    : trace.moves.flatMap(({ ms, pose }) => (pose ? [{ ms, pose }] : []));
  let cursor = 0;
  for (const {
    axis,
    from,
    to,
    amount: [a, b],
  } of axisGroups(turns)) {
    if (!a || a + b !== 4 || to - from > 3) continue;
    const first = trace.moves[offset + from],
      last = trace.moves[offset + to];
    const maxGap = a === 2 ? 240 : 100;
    if (last.ms - first.ms > maxGap) continue;
    // Test the gyro in the physical sensor frame, even for non-yellow crosses.
    const index = opposite.findIndex((pair) => pair.includes(first.move[0]));
    while (cursor < samples.length && samples[cursor].ms < first.ms - 150) cursor++;
    const begin = samples[cursor];
    let j = cursor;
    while (j + 1 < samples.length && samples[j + 1].ms <= last.ms + 110) j++;
    const finish = samples[j];
    let supported = false;
    if (begin && finish && begin.ms <= first.ms && finish.ms >= last.ms && finish.ms > begin.ms) {
      const change = new Quaternion()
        .copy(begin.pose)
        .normalize()
        .invert()
        .multiply(new Quaternion().copy(finish.pose).normalize());
      const component = Math.abs([change.x, change.y, change.z][index]);
      const angle = 2 * Math.acos(Math.min(1, Math.abs(change.w)));
      supported = angle >= (a === 2 ? 112 : 48) * degree && component > 0.89 * Math.sin(angle / 2);
    }
    if (!supported && !knownSlices) continue;
    const suffix = a === 2 ? "2" : a === (axis === 2 ? 3 : 1) ? "" : "'";
    slices.push({ axis: "xyz"[axis], move: "MES"[axis] + suffix, from, to, start: first.ms, end: last.ms });
  }
  return slices;
}

import { detectWideTurns } from "./wideTurns";
import { sliceReplay, measuredSlices, joinReplays, type SliceReplay } from "./sliceReplay";
import { cfopProfile, cfopTrace } from "./cfopProfile";
import { axisGroups, detectSlices, detectRegrips, orientedTrace } from "./regrips";
import type { KPattern } from "cubing/kpuzzle";
import { puzzles } from "cubing/puzzles";
import { Alg } from "cubing/alg";
import library from "../data/algorithm-library.json";
import { auf, cross, down, goal, inFrame, oriented, outer, pairs, practiceFrame, solved, type Trace } from "./smartLogic";
import { nextPair, solveHint } from "./solver";

type SetName = keyof typeof library;
type Suggestion = { name: string; alg: string };
const catalogs = new Map<string, Map<string, Suggestion>>();
function key(p: KPattern, set: SetName) {
  const { CORNERS: c, EDGES: e } = p.patternData;
  const orientation = c.orientation.join("") + e.orientation.join("");
  if (set === "OLL") return orientation;
  if (set === "COLL") return orientation + c.pieces.join("");
  return orientation + c.pieces.join("") + ":" + e.pieces.join(",");
}
function catalog(base: KPattern, set: SetName) {
  if (catalogs.has(set)) return catalogs.get(set)!;
  const index = new Map<string, Suggestion>();
  for (const entry of library[set]) {
    const v = entry.variants[0];
    const alg = outer(base, v.alg);
    const setup = base.applyAlg(new Alg(alg).invert());
    for (const end of set === "OLL" ? [""] : auf) {
      const p = end ? base.applyAlg(end).applyAlg(new Alg(alg).invert()) : setup;
      index.set(key(p, set), { name: entry.name, alg });
    }
  }
  catalogs.set(set, index);
  return index;
}
export function recognize(p: KPattern, set: SetName) {
  const base = p.kpuzzle.defaultPattern();
  const index = catalog(base, set);
  for (const u of auf) {
    const candidate = index.get(key(p.applyAlg(u), set));
    if (candidate) {
      const alg = (u + " " + candidate.alg).trim();
      const after = p.applyAlg(alg);
      if (!goal(after, set)) continue;
      const end = auf.find((m) => solved(after.applyAlg(m)));
      return { name: candidate.name, alg: (alg + " " + (end ?? "")).trim() };
    }
  }
}
function lastSlot(p: KPattern, set: "WV" | "VLS") {
  const base = p.kpuzzle.defaultPattern();
  for (const y of ["", "y", "y2", "y'"]) {
    const rotated = base.applyAlg(y);
    const ix = rotated.patternData.CORNERS.pieces[4] - 4;
    if (pairs(p)[ix]) continue;
    for (const entry of library[set]) {
      const alg = outer(base, y + " " + entry.variants[0].alg);
      const transform = base.kpuzzle.algToTransformation(alg);
      for (const u of auf) {
        if (goal(p.applyAlg(u).applyTransformation(transform), set))
          return { name: entry.name, alg: (u + " " + alg).trim() };
      }
    }
  }
}
export async function suggest(alg: string, face: string, rotation = down[face]) {
  const base = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
  const local = inFrame(base, alg, face, rotation),
    p = base.applyAlg(local);
  const result: Suggestion[] = [];
  const add = (item?: Suggestion) => {
    if (item) result.push({ ...item, alg: combineTurns(item.alg.split(/\s+/)) });
  };
  if (solved(p)) return [{ name: "6面完成", alg: "" }];
  const count = pairs(p).filter(Boolean).length;
  if (!cross(p)) {
    add({ name: "Cross", alg: (await solveHint(local)).alg });
    const x = await nextPair(local, 350);
    if (x) add({ name: "XCross · " + x.slot, alg: x.alg });
  } else if (count < 4) {
    const complete = pairs(p);
    for (const [i, slot] of ["FR", "FL", "BL", "BR"].entries()) {
      if (complete[i]) continue;
      const pair = await nextPair(local, 250, [i]);
      if (pair) add({ name: "F2L · " + slot, alg: pair.alg });
    }
    result.sort((a, b) => a.alg.split(" ").length - b.alg.split(" ").length);
    if (count === 3) {
      add(lastSlot(p, "WV"));
      add(lastSlot(p, "VLS"));
    }
  } else if (oriented(p)) {
    const end = auf.find((m) => solved(p.applyAlg(m)));
    add(end ? { name: "AUF", alg: end } : recognize(p, "PLL"));
  } else {
    add(recognize(p, "OLL"));
    if (p.patternData.EDGES.orientation.every((v) => v === 0)) {
      add(recognize(p, "COLL"));
      add(recognize(p, "ZBLL"));
    }
  }
  return result;
}
// A removable loop returns every cubie to the same position and orientation.
// A shorter route to a partial goal can change the next case, so report it separately.
export function inspectTurns(p: KPattern, turns: string[]) {
  const visited = new Map<string, number>();
  const skipped: number[] = [];
  const loops: { from: number; to: number }[] = [];
  for (let i = 0; i <= turns.length; i++) {
    const signature = key(p, "PLL");
    const start = visited.get(signature);
    if (start !== undefined) {
      while (loops.length && loops.at(-1)!.from >= start) loops.pop();
      if (!loops.length || loops.at(-1)!.to <= start) loops.push({ from: start, to: i });
    } else visited.set(signature, i);
    if (i < turns.length) p = p.applyMove(turns[i]);
  }
  for (const loop of loops) {
    for (let i = loop.from; i < loop.to; i++) skipped.push(i);
  }
  const omitted = new Set(skipped);
  const compact = combineTurns(turns.filter((_, i) => !omitted.has(i)));
  return { skipped, compact, loops };
}

export function combineTurns(turns: string[]) {
  const remaining: string[] = [];
  for (const m of turns) {
    if (!m) continue;
    const prev = remaining.at(-1);
    if (prev?.[0] === m[0]) {
      const amount = (v: string) => (v.endsWith("2") ? 2 : v.endsWith("'") ? 3 : 1);
      const sum = (amount(prev) + amount(m)) % 4;
      remaining.pop();
      if (sum) remaining.push(m[0] + ["", "", "2", "'"][sum]);
    } else remaining.push(m);
  }
  return remaining.join(" ");
}
export function htmCount(turns: string[]) {
  let count = 0;
  for (let i = 0; i < turns.length; i++) {
    const move = turns[i];
    if (move === turns[i + 1] && !move.endsWith("2")) i++;
    count++;
  }
  return count;
}
export type Sample = { scramble: string; smart: Trace };
export function timeline(base: KPattern, s: Sample) {
  const { moves } = s.smart;
  let first = moves.length,
    face = "D";
  for (const f of Object.keys(down)) {
    let p = base.applyAlg(inFrame(base, s.scramble, f));
    const seq = inFrame(base, moves.map((t) => t.move).join(" "), f).split(" ");
    for (let i = 0; i < first; i++) {
      if (cross(p)) {
        first = i;
        face = f;
        break;
      }
      p = p.applyMove(seq[i]);
    }
  }
  const setup = inFrame(base, s.scramble, face);
  const seq = inFrame(base, moves.map((t) => t.move).join(" "), face).split(" ");
  const states = [base.applyAlg(setup)];
  for (const m of seq) states.push(states.at(-1)!.applyMove(m));
  let cursor = 0;
  const time = (i: number) => moves[i - 1]?.ms ?? 0;
  const stages = [];
  for (let j = 0; j < 7; j++) {
    const start = cursor;
    if (j === 0) cursor = first;
    else if (j === 6) cursor = moves.length;
    else
      while (cursor < moves.length) {
        const p = states[cursor];
        if (cross(p) && pairs(p).filter(Boolean).length >= Math.min(j, 4) && (j !== 5 || oriented(p))) break;
        cursor++;
      }
    const ms = time(cursor) - time(start);
    const gaps = moves.slice(start, cursor).map((t, i) => t.ms - time(start + i));
    const pause = gaps.reduce((n, t) => n + (t >= 300 ? t : 0), 0);
    const name = ["Cross", "F2L 1", "F2L 2", "F2L 3", "F2L 4", "OLL", "PLL"][j];
    const match = j >= 5 && cursor > start ? recognize(states[start], j === 5 ? "OLL" : "PLL") : undefined;
    const turns = seq.slice(start, cursor);
    const htm = htmCount(turns);
    const gained = pairs(states[cursor]).flatMap((ok, k) => (ok && !pairs(states[start])[k] ? [k] : []));
    const slot = pairs(states[cursor])
      .map((ok, k) => (ok && !pairs(states[start])[k] ? ["FR", "FL", "BL", "BR"][k] : ""))
      .filter(Boolean)
      .join("+");
    const label =
      j === 0
        ? face +
          "面 · " +
          states[0].patternData.EDGES.pieces
            .slice(4, 8)
            .filter((v, i) => v === i + 4 && !states[0].patternData.EDGES.orientation[i + 4]).length +
          "本完成"
        : j < 5
          ? slot
          : (match?.name ?? (cursor === start ? "スキップ" : "AUF / その他"));
    stages.push({
      name,
      start,
      end: cursor,
      ms,
      htm,
      pause,
      recognition: gaps[0] ?? 0,
      label,
      match,
      gained,
      qtm: turns.reduce((n, m) => n + (m.endsWith("2") ? 2 : 1), 0),
      from: [setup, ...seq.slice(0, start)].join(" "),
      turns,
      at: time(start),
    });
  }
  return { stages, face, seq, setup };
}
function pairCase(start: KPattern, slot: number) {
  const base = start.kpuzzle.defaultPattern();
  const yaw = ["", "y", "y2", "y'"].find((y) => base.applyAlg(y).patternData.CORNERS.pieces[4] === slot + 4);
  if (yaw === undefined) return;
  for (const entry of library.F2L) {
    const alg = outer(base, yaw + " " + entry.variants[0].alg);
    for (const u of auf) {
      if (pairs(start.applyAlg(u).applyAlg(alg))[slot]) return entry.name;
    }
  }
}

// A solving COLL can also be a ZBLL. Keep both case names when the
// recorded turns match a COLL variant and the edges also end up solved.
export function advancedCase(start: KPattern, turns: string[], stage: number, remaining = turns) {
  if (!turns.length || !cross(start) || (stage !== 4 && stage !== 5)) return;
  const end = start.applyAlg(turns.join(" "));
  const base = start.kpuzzle.defaultPattern();
  if (stage === 4 && pairs(start).filter(Boolean).length === 3) {
    if (goal(end, "OLL")) return lastSlot(start, "WV") ?? lastSlot(start, "VLS");
    // The pair can be inserted before the last turn of the variant.
    // A half turn can arrive as either two clockwise or two counterclockwise packets.
    const compact = (moves: string[]) =>
      moves.join(" ").replace(/([URFDLB])('?) \1\2(?= |$)/g, (_, face) => face + "2");
    const rest = compact(remaining) + " ";
    for (const set of ["WV", "VLS"] as const) {
      const candidate = lastSlot(start, set);
      if (candidate && rest.startsWith(compact(candidate.alg.split(" ")) + " ")) return candidate;
    }
    return;
  }
  if (
    stage !== 5 ||
    !pairs(start).every(Boolean) ||
    oriented(start) ||
    !start.patternData.EDGES.orientation.every((v) => v === 0)
  )
    return;
  const coll = recognize(start, "COLL");
  if (goal(end, "PLL")) {
    const zbll = recognize(start, "ZBLL");
    const entry = library.COLL.find((item) => item.name === coll?.name);
    const core = (alg: string) =>
      alg
        .split(" ")
        .filter((m, i, a) => m[0] !== "U" || (i > 0 && i < a.length - 1))
        .join(" ");
    if (
      zbll &&
      entry?.variants.some((v) => core(outer(base, v.alg)) === core(inspectTurns(start, turns).compact))
    ) {
      return { ...zbll, name: zbll.name + " · " + entry.name };
    }
    return zbll;
  }
  if (goal(end, "COLL")) return coll;
}

// Compare the executed outer turns, allowing an AUF and a different front.
// Case recognition alone cannot tell which variant the solver actually used.
function executedVariant(base: KPattern, stage: ReturnType<typeof timeline>["stages"][number]) {
  if (!stage.match || (stage.name !== "OLL" && stage.name !== "PLL")) return;
  const entry = library[stage.name].find((item) => item.name === stage.match?.name);
  const core = (moves: string[]) =>
    axisGroups(moves)
      .filter((g, i, all) => g.axis !== 1 || g.amount[1] !== 0 || (i > 0 && i < all.length - 1))
      .map((g) => [g.axis, ...g.amount].join(""))
      .join(" ");
  const actual = core(stage.turns);
  for (const variant of entry?.variants ?? []) {
    for (const yaw of ["", "y", "y2", "y'"]) {
      if (core(outer(base, yaw + " " + variant.alg).split(" ")) !== actual) continue;
      const axes = variant.alg.match(/[xyz]/g) ?? [];
      return {
        hasSlices: /[MES]/.test(variant.alg),
        axes: axes
          .map((axis) => (yaw === "y" || yaw === "y'" ? { x: "z", z: "x", y: "y" }[axis] : axis))
          .join(""),
      };
    }
  }
}

function solveTurns(base: KPattern, result: ReturnType<typeof timeline>, s: Sample) {
  const pll = result.stages[6];
  const phases = result.stages.map((stage) => {
    const variant = executedVariant(base, stage);
    return {
      ...stage,
      expectedAxes: variant?.axes,
      slices: detectSlices(s.smart, stage.turns, stage.start, variant?.hasSlices),
    };
  });
  const excluded = new Set<number>();
  for (const phase of phases) {
    for (const slice of phase.slices) {
      for (let i = slice.from; i <= slice.to; i++) excluded.add(phase.start + i);
    }
  }
  const wides = detectWideTurns(s.smart, excluded, new Set(phases.map(p => p.start)));
  const events = s.smart.calibrated ? [] : detectRegrips(s.smart, result.face, phases);
  const notation = orientedTrace(base, result.face, s.smart, events ?? [], {
    start: phases[0].end, end: phases[5].start,
  }, wides);
  const parts: SliceReplay[] = [];
  for (const [index, phase] of phases.entries()) {
    const { start, end, turns } = phase;
    const grip = notation[start]?.orientation;
    const known = index === 6 ? sliceReplay(base, result.face, pll.label, turns, start, s.smart) : undefined;
    const wideTurns = wides.filter(w => w.from >= start && w.from < end);
    if (!known && !phase.slices.length && wideTurns.length) {
      // Keep independent regrips between wide turns, even within a stage.
      for (const wide of wideTurns) {
        const { orientation: order, before } = notation[wide.to];
        const frame = [practiceFrame(order[0], order[2]).rotation, ...before].filter(Boolean).join(" ");
        const part = measuredSlices(base, frame, wide.from, s.smart, [], wide.to + 1, [wide]);
        if (part) parts.push(part);
      }
      continue;
    }
    const replay = known ?? (grip && phase.slices.length
      ? measuredSlices(base, practiceFrame(grip[0], grip[2]).rotation, start, s.smart,
          detectSlices(s.smart, turns, start), end, wideTurns)
      : undefined);
    if (!replay) continue;
    parts.push(replay);
    const orientation = base.applyAlg(replay.frame).patternData.CENTERS.pieces.map(i => "ULFRBD"[i]).join("");
    phase.slices = [];
    for (const { from, to, turn } of replay.steps) {
      if (/^[SME]/.test(turn)) phase.slices.push({
        axis: "xyz"["MES".indexOf(turn[0])], move: turn, from: from - start, to: to - start,
        start: s.smart.moves[from].ms, end: s.smart.moves[to].ms,
      });
      for (let i = from; i <= to; i++) {
        const text = i === to ? turn : "";
        notation[i] = { orientation, before: [], turn: text, text };
      }
    }
  }
  const replay = joinReplays(parts, s.smart);
  const trace = cfopTrace(phases.map(p => ({
    ...p,
    wides: (replay?.steps ?? []).filter(s => s.turn.includes("w") && s.from >= p.start && s.to < p.end)
      .map(s => ({ from: s.from - p.start, to: s.to - p.start })),
  })), s.smart.moves);
  const stages = result.stages.map((stage, i) => ({ ...stage, stm: trace.counts[i] }));
  return { phases, replay, events, notation, stages, trace };
}

export async function comparisonTraces(samples: Sample[]) {
  const base = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
  return samples.map(s => solveTurns(base, timeline(base, s), s).trace);
}

// Compare the four top-layer alignments independently of the chosen PLL
// algorithm. A reciprocal swap needs one double-ended arrow.
export function pllDiagram(start: KPattern, turns: string[]) {
  let leading = 0;
  for (const turn of turns) {
    if (!turn.startsWith("U")) break;
    leading += turn.endsWith("2") ? 2 : turn.endsWith("'") ? 3 : 1;
  }
  const options = auf.map((u, index) => {
    const data = start.applyAlg(u).patternData;
    const corners = data.CORNERS.pieces.slice(0, 4);
    const edges = data.EDGES.pieces.slice(0, 4);
    let moved = 0, arrows = 0;
    for (const pieces of [corners, edges]) {
      pieces.forEach((piece, i) => {
        if (piece === i) return;
        moved++;
        if (piece > i || pieces[piece] !== i) arrows++;
      });
    }
    return { corners, edges, auf: u, moved, arrows, recorded: index === leading % 4 };
  });
  const best = options.sort((a,b) => a.moved - b.moved || a.arrows - b.arrows ||
    Number(b.recorded) - Number(a.recorded))[0];
  return { corners: best.corners, edges: best.edges, auf: best.auf };
}

export async function analyze(s: Sample) {
  const base = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
  const result = timeline(base, s);
  const { phases, replay, events, notation, stages, trace } = solveTurns(base, result, s);
  const rotations =
    events && phases.map((p) => notation.slice(p.start, p.end).reduce((sum, t) => sum + t.before.length, 0));
  const details = await Promise.all(
    result.stages.map(async (stage, i) => {
      const start = base.applyAlg(stage.from);
      const inspect = inspectTurns(start, stage.turns);
      const detected = advancedCase(start, stage.turns, i, result.seq.slice(stage.start));
      const pairName =
        i >= 1 && i <= 4 && stage.gained.length === 1 ? pairCase(start, stage.gained[0]) : undefined;
      const permutation = i === 6 ? pllDiagram(start, stage.turns) : undefined;
      let shorter: Suggestion | undefined;
      if (i >= 1 && i <= 4 && stage.gained.length) {
        const same = await nextPair(stage.from, 250, stage.gained);
        if (same && same.depth < stage.htm)
          shorter = { name: "同じペアを " + same.depth + "手で挿入", alg: same.alg };
      }
      return {
        ...inspect,
        slices: phases[i].slices,
        shorter,
        detected,
        permutation,
        pairName,
        alternatives: [] as Suggestion[],
      };
    }),
  );
  const best = await solveHint(result.setup);
  if (best.depth && best.depth < result.stages[0].htm)
    details[0].shorter = { name: "最短クロス " + best.depth + "手", alg: best.alg };
  if (best.depth && !details[0].shorter) details[0].alternatives.push({ name: "最短クロス", alg: best.alg });
  const x = await nextPair(result.setup, 300);
  if (x)
    details[0].alternatives.push({
      name: "XCross · " + x.slot,
      alg: x.alg,
    });
  for (const [index, stage] of result.stages.slice(1, 5).entries()) {
    if (!stage.ms) continue;
    const pair = await nextPair(stage.from, 200);
    if (pair && pair.depth < stage.htm && !stage.label.includes(pair.slot))
      details[index + 1].alternatives.push({
        name: pair.slot + " を先に",
        alg: pair.alg,
      });
  }
  return { ...result, stages, rotations, notation, details, replay, profile: cfopProfile([trace]) };
}
type Stage = ReturnType<typeof solveTurns>["stages"][number];

function measure(parts: Stage[]) {
  const sum = (read: (part: Stage) => number) => parts.reduce((total, p) => total + read(p), 0);
  return {
    ms: sum(p => p.ms),
    first: sum(p => p.recognition),
    entry: parts[0].recognition,
    // The first gap belongs to the transition, even when it exceeds 300 ms.
    pause: sum(p => p.pause - (p.recognition >= 300 ? p.recognition : 0)),
    moves: sum(p => p.stm),
  };
}

export async function trends(samples: Sample[]) {
  const base = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
  const records = samples.map((sample, index) => {
    const result = timeline(base, sample);
    const { stages, trace } = solveTurns(base, result, sample);
    const [cross, , , , , oll, pll] = stages;
    return {
      index, time: sample.smart.moves.at(-1)!.ms,
      trace,
      pairs: stages.slice(1, 5).map(p => p.htm ? measure([p]) : null),
      Cross: cross.htm ? measure([cross]) : null,
      F2L: stages.slice(1, 5).every(p => p.htm) ? measure(stages.slice(1, 5)) : null,
      OLL: oll.htm ? measure([oll]) : null,
      PLL: pll.turns.some(m => !m.startsWith("U")) ? measure([pll]) : null,
    };
  }).sort((a, b) => a.time - b.time);

  const cutoff = records.length >= 6 ? records[Math.floor(records.length / 3) - 1].time : -1;
  const fast = records.filter(r => r.time <= cutoff);
  const rest = records.filter(r => r.time > cutoff);
  const details = ["Cross", "F2L", "F2L 1", "F2L 2", "F2L 3", "F2L 4", "OLL", "PLL"].map(name => {
    const rows = records.flatMap(record => {
      const part = name.startsWith("F2L ") ? record.pairs[Number(name.at(-1)) - 1]
        : record[name as "Cross" | "F2L" | "OLL" | "PLL"];
      return part ? [{ ...part, index: record.index, fast: record.time <= cutoff }] : [];
    });
    return { name, ...summarizeStage(rows) };
  });
  const stages = (["Cross", "F2L", "OLL", "PLL"] as const).flatMap(name => {
    function summarize(group: typeof records) {
      const rows = group.flatMap(r => r[name] ? [{ ...r[name], index: r.index }] : []);
      if (rows.length < 2) return null;
      const median = (key: keyof ReturnType<typeof measure>) => {
        const sorted = rows.map(r => r[key]).sort((a, b) => a - b);
        return (sorted[Math.floor((rows.length - 1) / 2)] + sorted[Math.floor(rows.length / 2)]) / 2;
      };
      const ms = median("ms");
      const example = rows.reduce((a, b) => Math.abs(a.ms - ms) <= Math.abs(b.ms - ms) ? a : b);
      return { ms, first: median("first"), entry: median("entry"), pause: median("pause"), moves: median("moves"),
        count: rows.length, index: example.index };
    }
    const quick = summarize(fast);
    const usual = summarize(rest);
    return quick && usual ? [{ name, quick, usual, gap: usual.ms - quick.ms }] : [];
  });
  return { profile: cfopProfile([...records].sort((a,b) => a.index - b.index).map(r => r.trace)), details, fastCount: fast.length, stages: stages.sort((a, b) => b.gap - a.gap) };
}

type StageRow = ReturnType<typeof measure> & { index: number; fast: boolean };

function summarizeStage(rows: StageRow[]) {
  if (!rows.length) return { count: 0, stats: null };
  const mean = (items: StageRow[], read: (r: StageRow) => number) =>
    items.reduce((total, r) => total + read(r), 0) / items.length;
  const average = (items: StageRow[]) => ({
    ms: mean(items, r => r.ms),
    entry: mean(items, r => r.first),
    pause: mean(items, r => r.pause),
    execution: mean(items, r => r.ms - r.first - r.pause),
    moves: mean(items, r => r.moves),
  });
  const all = average(rows);
  const fast = rows.filter(r => r.fast);
  const rest = rows.filter(r => !r.fast);
  const comparison = fast.length >= 2 && rest.length >= 2
    ? { fast: average(fast), rest: average(rest) } : null;
  const chronological = [...rows].sort((a,b) => a.index - b.index);
  const half = Math.floor(rows.length / 2);
  const change = half >= 3 ? mean(chronological.slice(-half), r => r.ms)
    - mean(chronological.slice(0, half), r => r.ms) : null;
  const best = rows.reduce((a, b) => a.ms <= b.ms ? a : b);
  const longest = rows.reduce((a, b) => a.entry >= b.entry ? a : b);
  const times = rows.map(r => r.ms).sort((a,b) => a - b);
  return {
    count: rows.length,
    stats: {
      ...all, comparison, change, best, longest,
      median: (times[half] + times[Math.floor((rows.length - 1) / 2)]) / 2,
      deviation: Math.sqrt(mean(rows, r => (r.ms - all.ms) ** 2)),
      smooth: rows.filter(r => r.entry < 300).length,
      tps: all.ms ? all.moves * 1000 / all.ms : null,
    },
  };
}

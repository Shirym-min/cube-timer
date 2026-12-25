import { expect, test } from "vitest";
import { puzzles } from "cubing/puzzles";
import { sampleSolve } from "../src/lib/sampleSolve";
import { timeline, trends } from "../src/lib/smartAnalysis";
import { cfopProfile, cfopTrace, speedChart } from "../src/lib/cfopProfile";

const base = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
const sample = { scramble: sampleSolve.scramble, smart: sampleSolve.smart! };
const { stages } = timeline(base, sample);
const trace = cfopTrace(stages, sample.smart.moves);

test("CFOP splits include all four pairs and match HTM when no slices are detected", () => {
  const profile = cfopProfile([trace]);
  expect(profile.splits.map(s => s.name)).toEqual(["Cross", "F2L", "OLL", "PLL"]);
  expect(profile.duration).toBe(sampleSolve.ms);
  expect(profile.splits[1].ms).toBe(stages[5].at - stages[1].at);
  expect(trace.times.length).toBe(stages.reduce((n, s) => n + s.htm, 0));
  expect(profile.linear[0]).toBe(profile.aligned[0]);
  expect(profile.linear.at(-1)).toBe(profile.aligned.at(-1));
  expect(Math.max(...profile.linear)).toBeGreaterThan(0);
});

test("the two average curves handle different durations and skipped steps", async () => {
  const delayed = sample.smart.moves.map((m,i) => ({ ...m, ms: m.ms + (i >= 7 ? 2000 : 0) }));
  const { profile } = await trends([sample, { ...sample, smart: { ...sample.smart, moves: delayed } }]);
  expect(profile.duration).toBe(sampleSolve.ms + 1000);
  expect(profile.aligned).not.toEqual(profile.linear);
  const skipped = cfopTrace(timeline(base, { scramble: "R", smart: { moves: [{ move: "R'", ms: 800 }], inspection: 0 } }).stages, [{ move: "R'", ms: 800 }]);
  const combined = cfopProfile([skipped, trace]);
  expect(combined.duration).toBe((800 + sampleSolve.ms) / 2);
  expect(combined.aligned.every(Number.isFinite)).toBe(true);
});

function rateFor(times: number[]) {
  const duration = times.at(-1)!;
  return cfopProfile([{ times, duration, splits: [duration, 0, 0, 0].map(ms => ({
    ms, recognition: 0, turns: ms ? times.length : 0,
  })) }]).linear;
}

test("constant 125 ms and 200 ms intervals stay at 8 and 5 TPS including both ends", () => {
  for (const gap of [125, 200]) {
    const rates = rateFor(Array.from({length: 21}, (_,i) => gap * i));
    expect(new Set(rates)).toEqual(new Set([1000 / gap]));
  }
});

test("the speed curve resolves a long interval and a faster restart without double counting endpoints", () => {
  const rates = rateFor([0, 200, 400, 600, 1000, 1100, 1200, 1300, 1400, 1500, 1600]);
  expect(rates[50]).toBe(5);
  expect(rates[200]).toBe(2.5);
  expect(rates[300]).toBe(10);
  expect(rateFor([0, 0, 100, 100, 200, 200]).every(Number.isFinite)).toBe(true);
});

test("local TPS reciprocates recorded intervals including long gaps, with no mixing across aligned boundaries", () => {
  expect(rateFor([0,120,240,360])[50]).toBeCloseTo(8.333, 3);
  expect(rateFor([0,90,180,270])[50]).toBeCloseTo(11.111, 3);
  const splits = [400,600,0,0].map(ms => ({ ms, recognition: 0, turns: 0 }));
  const p = cfopProfile([{ duration: 1000, splits, times: [0,100,200,300,400,1000] }]);
  expect(p.aligned[159]).toBe(10);
  expect(p.aligned[160]).toBeCloseTo(1.667,3);
  expect(p.linear[160]).toBeCloseTo(5.833,3);
});

test("opposite face sensor events in an identified slice count once in STM", () => {
  const phases = stages.map((stage, i) => i === 0
    ? { ...stage, turns: ["F'", "B", "R", "R"], slices: [{from:0,to:1}], ms: 360 }
    : { ...stage, turns: [], ms: 0 });
  const t = cfopTrace(phases, phases[0].turns.map((move,i) => ({move, ms: i*120})));
  expect(t.times).toEqual([120, 360]);
  expect(t.splits[0].turns).toBe(2);
});

function steady(gap: number) {
  const duration = gap * 10;
  return { duration, times: Array.from({length: 11}, (_,i) => gap*i),
    splits: [duration,0,0,0].map(ms => ({ms, recognition: 0, turns: ms ? 10 : 0})) };
}

test("comparison uses solve time, includes ties and interpolates the middle half", () => {
  const traces = [250,100,200,125,100].map(steady);
  const chart = speedChart(cfopProfile(traces), undefined, true, 20);
  expect(chart.fastCount).toBe(2);
  const point = chart.samples[200];
  expect(point.rate).toBeCloseTo(7.4);
  expect(point.fast).toBeCloseTo(10);
  expect(point.low).toBeCloseTo(5);
  expect(point.high).toBeCloseTo(10);
  expect(point.example).toBe(3);
  const single = speedChart(cfopProfile([steady(250)]), traces.slice(0, 2), false, 0);
  expect(single.samples[200]).toMatchObject({rate: 4, low: 5.5, high: 8.5, fast: 10});
  expect(speedChart(cfopProfile([trace]), [], true, 20).samples[0].fast).toBeNull();
});

test("pauses start at 300 ms, exclude merged turn artifacts and use each solve's stage axis", () => {
  const phases = stages.map((stage,i) => ({...stage, start: i ? 2 : 0,
    turns: i === 0 ? ["R","U"] : i === 1 ? ["F","F","L","D"] : [],
    ms: i === 0 ? 100 : i === 1 ? 1100 : 0 }));
  const t = cfopTrace(phases, [0,100,300,500,800,1200].map(ms => ({move:"U",ms})));
  expect(t.stops).toEqual([[500,800],[800,1200]]);
  const p = cfopProfile([t,steady(120)]);
  expect(p.f2lPauses).toEqual({frequency: 2, excess: 100});
  const aligned = speedChart(p, undefined, true, 20);
  expect(aligned.samples[380]).toMatchObject({stopRate: 1, low: null, high: null});
  expect(speedChart(p, undefined, false, 20).samples[380].stopRate).toBe(.5);
  expect(aligned.samples.at(-1)?.stopRate).toBe(0);
});

test("smoothing respects stage boundaries and raw data switches at each turn", () => {
  const p = cfopProfile([{duration: 500, times:[0,100,500],
    splits: [100,400,0,0].map(ms => ({ms, recognition: 0, turns: 1}))}]);
  expect(speedChart(p, [], false, 0).samples[79].rate).toBe(10);
  expect(speedChart(p, [], false, 0).samples[80].rate).toBe(2.5);
  expect(speedChart(p, [], true, 100).samples[80].rate).toBe(2.5);
  expect(speedChart(p, [], false, 100).samples[80].rate).toBe(6.25);
});

test("standard TPS smooths isolated 33 ms packets at both edges without capping sustained speed", () => {
  const times = [0,33,200,300,400,433,600,700,800,967,1000];
  const profile = cfopProfile([{...steady(100), times}]);
  const raw = speedChart(profile, [], true, 0).samples.map(s => s.rate);
  expect(Math.max(...raw)).toBeGreaterThan(30);
  expect(Math.max(...profile.aligned)).toBeLessThan(14);
  expect(profile.aligned[0]).toBe(10);
  expect(profile.aligned.at(-1)).toBe(10);
  expect(Math.max(...rateFor(times.map((_,i) => 50*i)))).toBe(20);
});

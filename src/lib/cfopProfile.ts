import type { Trace } from "./smartLogic";

type Phase = {
  ms: number; recognition: number; start: number; turns: string[];
  slices?: { from: number; to: number }[];
  wides?: { from: number; to: number }[];
};
export function cfopTrace(stages: Phase[], moves: Trace["moves"]) {
  const times: number[] = [];
  const measured = stages.map(stage => {
    const { turns, start } = stage;
    const groups = [...(stage.slices ?? []), ...(stage.wides ?? [])];
    const before = times.length;
    for (let i = 0; i < turns.length; i++) {
      // A wide turn and a neighboring turn of the same sensor face
      // are distinct even if the two raw packets have identical names.
      const group = groups.find(s => s.from === i);
      if (group) i = group.to;
      else if (turns[i] === turns[i + 1] && !turns[i].endsWith("2") &&
               !groups.some(s => s.from === i + 1)) i++;
      times.push(moves[start + i].ms);
    }
    return { ...stage, stm: times.length - before };
  });
  const parts = [[measured[0]], measured.slice(1, 5), [measured[5]], [measured[6]]];
  const splits = parts.map(group => ({
    ms: group.reduce((sum, p) => sum + p.ms, 0),
    recognition: group.reduce((sum, p) => sum + p.recognition, 0),
    turns: group.reduce((sum, p) => sum + p.stm, 0),
  }));
  // Use sensor events here. Merging two events into a single STM turn
  // must not create an artificial pause.
  const stops: [number, number][] = [];
  for (let i = 1; i < moves.length; i++) {
    const start = moves[i - 1].ms, end = moves[i].ms;
    if (end - start >= 300) stops.push([start, end]);
  }
  return { splits, times, stops, duration: moves.at(-1)?.ms ?? 0, counts: measured.map(p => p.stm) };
}

type TraceData = Omit<ReturnType<typeof cfopTrace>, "counts" | "stops"> & { stops?: [number, number][] };
export const standardTpsRadius = 150;
const names = ["Cross", "F2L", "OLL", "PLL"];
// Interpolate cumulative STM between measured timestamps. A turn at t=0
// anchors the first interval, rather than adding an extra turn to every
// window touching the start. Equal timestamps form one sensor batch.
function speedSampler(times: number[], duration: number, radius: number) {
  const points = [{ ms: 0, count: 0 }];
  for (const ms of times) {
    const last = points.at(-1)!;
    if (ms === last.ms) {
      if (ms > 0) last.count++;
    } else {
      points.push({ ms, count: last.count + 1 });
    }
  }
  // Each curve is sampled in chronological order, including on the
  // stage-aligned axis. Keep an independent cursor for each window edge.
  function counter() {
    let i = 0;
    return (at: number) => {
      while (i + 1 < points.length && points[i + 1].ms <= at) i++;
      const a = points[i], b = points[i + 1];
      return b ? a.count + (b.count - a.count) * (at - a.ms) / (b.ms - a.ms) : a.count;
    };
  }
  let interval = 0;
  const left = counter(), right = counter();
  return (at: number, start = 0, end = duration) => {
    // Raw mode shows individual intervals, including sensor jitter.
    if (!radius) {
      while (interval + 1 < points.length && points[interval + 1].ms <= at && points[interval + 1].ms < end) interval++;
      const a = points[interval], b = points[interval + 1];
      return b ? 1000 * (b.count - a.count) / (b.ms - a.ms) : 0;
    }
    // Shift the window at either edge rather than letting it collapse
    // to a single fast packet. Never sample across an aligned stage.
    const width = Math.min(2 * radius, end - start);
    const from = Math.max(start, Math.min(end - width, at - radius));
    const to = from + width;
    return (right(to) - left(from)) * 1000 / (to - from);
  };
}

export function cfopProfile(traces: TraceData[]) {
  const count = traces.length;
  let duration = 0;
  const splits = names.map((name, i) => {
    const mean = (key: keyof TraceData["splits"][number]) =>
      traces.reduce((n, t) => n + t.splits[i][key], 0) / (count || 1);
    const start = duration;
    const ms = mean("ms");
    duration += ms;
    return { name, start, ms, recognition: mean("recognition"), turns: mean("turns") };
  });
  const steps = Math.min(4000, Math.max(400, Math.ceil(duration / 10)));
  const axis = { duration, splits, steps };
  function average(aligned: boolean) {
    const sources = samplers(traces, standardTpsRadius);
    return Array.from({ length: steps + 1 }, (_, i) => {
      const rows = sampleAt(sources, axis, aligned, i);
      return Math.round(meanRate(rows) * 1000) / 1000;
    });
  }
  const f2l = traces.filter(t => t.splits[1].ms > 0);
  const gaps = f2l.flatMap(t => {
    const start = t.splits[0].ms, end = start + t.splits[1].ms;
    return (t.stops ?? []).filter(([a,b]) => a >= start && b <= end);
  });
  const f2lPauses = {
    frequency: gaps.length / (f2l.length || 1),
    excess: gaps.reduce((n, [a,b]) => n + b - a - 300, 0) / (f2l.length || 1),
  };
  return { count, traces, f2lPauses, ...axis, linear: average(false), aligned: average(true) };
}
export type CfopProfile = ReturnType<typeof cfopProfile>;
type Axis = { duration: number; steps: number; splits: { start: number; ms: number }[] };

function samplers(traces: TraceData[], radius: number) {
  return traces.flatMap((trace, index) => {
    if (!trace.duration) return [];
    const speed = speedSampler(trace.times, trace.duration, radius);
    let offset = 0, pause = 0;
    const starts = trace.splits.map(s => { const start = offset; offset += s.ms; return start; });
    const stops = trace.stops ?? [];
    return [{ index, duration: trace.duration, rate: 0, stopped: false,
      read(part: number, fraction: number) {
        const start = part < 0 ? 0 : starts[part];
        const ms = part < 0 ? trace.duration : trace.splits[part].ms;
        if (!ms) return false;
        const time = start + ms * fraction;
        while (pause < stops.length && stops[pause][1] <= time) pause++;
        this.stopped = pause < stops.length && stops[pause][0] <= time;
        this.rate = speed(time, start, start + ms);
        return true;
      },
    }];
  });
}
type Rows = ReturnType<typeof samplers>;
function sampleAt(sources: Rows, axis: Axis, aligned: boolean, i: number) {
  const fraction = i / axis.steps;
  if (!aligned) return sources.filter(s => s.read(-1, fraction));
  const time = axis.duration * fraction;
  const part = axis.splits.findIndex(s => s.ms && (time < s.start + s.ms || s.start + s.ms === axis.duration));
  if (part < 0) return [];
  const split = axis.splits[part];
  return sources.filter(s => s.read(part, (time - split.start) / split.ms));
}
const meanRate = (rows: Rows) => rows.reduce((sum, r) => sum + r.rate, 0) / (rows.length || 1);
function quantile(rows: Rows, p: number) {
  if (rows.length < 2) return null;
  const x = (rows.length - 1) * p, lo = Math.floor(x);
  return rows[lo].rate + (rows[Math.ceil(x)].rate - rows[lo].rate) * (x - lo);
}

export function speedChart(profile: CfopProfile, references: TraceData[] | undefined, aligned: boolean, radius: number) {
  const primary = samplers(profile.traces, radius);
  const pool = references ? samplers(references, radius) : primary;
  const durations = pool.map(r => r.duration).sort((a,b) => a-b);
  const cutoff = pool.length >= 2 ? durations[Math.ceil(pool.length / 5) - 1] : -1;
  const fastCount = pool.filter(s => s.duration <= cutoff).length;
  const samples = Array.from({ length: profile.steps + 1 }, (_, i) => {
    const rows = sampleAt(primary, profile, aligned, i);
    const rate = meanRate(rows);
    const example = rows.reduce((best, row) =>
      Math.abs(row.rate - rate) < Math.abs(best.rate - rate) ? row : best, rows[0]);
    const comparison = pool === primary ? rows : sampleAt(pool, profile, aligned, i);
    const fast = comparison.filter(r => r.duration <= cutoff);
    comparison.sort((a,b) => a.rate - b.rate);
    return {
      rate, example: example?.index, stopRate: rows.filter(r => r.stopped).length / (rows.length || 1),
      fast: fast.length ? meanRate(fast) : null,
      low: quantile(comparison, .25), high: quantile(comparison, .75),
    };
  });
  return { samples, fastCount, count: pool.length };
}

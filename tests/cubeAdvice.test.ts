import { expect, test } from "vitest";
import { sampleSolve } from "../src/lib/sampleSolve";
import { trends } from "../src/lib/smartAnalysis";

function sample(delay: number) {
  const moves = sampleSolve.smart!.moves.map((m, i) => ({
    ...m, ms: m.ms + (i >= 7 ? delay : 0) + (i >= 45 ? delay / 2 : 0),
  }));
  return { scramble: sampleSolve.scramble, smart: { moves, inspection: 0 } };
}

test("ranks stage gaps by median and keeps transition time out of internal pauses", async () => {
  const result = await trends([900, 0, 900, 0, 900, 9000].map(sample));
  expect(result.fastCount).toBe(2);
  const [f2l, oll] = result.stages;
  expect(f2l.name).toBe("F2L");
  expect(f2l.gap).toBe(900);
  expect(f2l.usual.entry - f2l.quick.entry).toBe(900);
  expect(f2l.usual.pause).toBe(f2l.quick.pause);
  expect(f2l.quick.index).toBe(1);
  expect(oll.name).toBe("OLL");
  expect(oll.gap).toBe(450);
});

test("does not split ties or recommend from a single remaining solve", async () => {
  const result = await trends([0, 0, 0, 0, 0, 600].map(sample));
  expect(result.fastCount).toBe(5);
  expect(result.stages).toEqual([]);
});

test("splits average gaps without counting the first turn twice and measures each transition", async () => {
  const { details } = await trends([0, 0, 900, 900, 900, 900].map(sample));
  const first = details[2].stats!;
  expect(first.entry).toBe(960);
  expect(first.change).toBe(600);
  expect(first.smooth).toBe(0);
  expect(details[3].stats!.smooth).toBe(6);
  expect(details[1].stats!.ms).toBe(details.slice(2, 6).reduce((n, p) => n + p.stats!.ms, 0));
  for (const { stats } of details) {
    expect(stats!.entry + stats!.execution + stats!.pause).toBeCloseTo(stats!.ms);
  }
  expect((await trends([sample(0)])).details[1].stats?.comparison).toBeNull();
});

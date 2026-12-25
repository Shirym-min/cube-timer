import { test, expect } from "vitest";
import { buildPractice, practiceOptions, randomPair } from "../src/lib/bldPractice";
import { verifyMemo, traceMemo, loadBldScramble, ORBITS, type BldOptions } from "../src/lib/bld";
import { solved } from "../src/lib/smartLogic";
const defaults: BldOptions = {
  EDGES: { min: 2, max: 8, buffer: "UF", breaks: "any" },
  CORNERS: { min: 2, max: 6, buffer: "UFR", breaks: "any" },
};
for (const EDGES of ["3-style", "OP", "M2"] as const)
  for (const CORNERS of ["3-style", "OP"] as const) {
    test(
      EDGES + " and " + CORNERS + " match both the requested memo and physical checkpoints",
      async () => {
        const methods = { EDGES, CORNERS };
        const options = practiceOptions(defaults, methods);
        const scramble = "R U F2 D' B2 L U2 R' F L2 D B U'";
        const { pattern } = await loadBldScramble(scramble, options);
        const sequence = {
          EDGES: traceMemo(pattern, "EDGES", options.EDGES.buffer),
          CORNERS: traceMemo(pattern, "CORNERS", options.CORNERS.buffer),
        };
        const p = await buildPractice(sequence, options, methods, scramble);
        expect(solved(p.checkpoints.at(-1)!)).toBe(true);
        const odd = await buildPractice({ EDGES: "A", CORNERS: "D" }, options, methods);
        expect(solved(odd.checkpoints.at(-1)!)).toBe(true);
        expect(odd.shots.some((s) => !s.orbit)).toBe(true);
        const custom = await buildPractice(
          { EDGES: EDGES === "M2" ? "AC" : "JK", CORNERS: "DF" },
          options,
          methods,
        );
        for (const orbit of ORBITS)
          expect(verifyMemo(custom.initial, orbit, options[orbit].buffer, custom.letters[orbit])).toBe(0);
      },
      20000,
    );
  }
test("pairs avoid the buffer and illegal parity is rejected", async () => {
  const methods = { EDGES: "3-style", CORNERS: "3-style" } as const;
  await expect(buildPractice({ EDGES: "A", CORNERS: "" }, defaults, methods)).rejects.toThrow("偶数");
  for (const orbit of ORBITS) {
    const p = await buildPractice(
      { EDGES: "", CORNERS: "", [orbit]: randomPair(orbit, defaults[orbit].buffer) },
      defaults,
      methods,
    );
    expect(p.shots).toHaveLength(1);
  }
}, 20000);

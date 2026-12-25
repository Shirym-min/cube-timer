import { cube3x3x3 } from "cubing/puzzles";
import { experimentalSolve3x3x3IgnoringCenters } from "cubing/search";
import {
  ORBITS,
  bufferLetter,
  generateCommutator,
  memoFrames,
  memoPreview,
  normalizeMemo,
  previewCommutatorTargets,
  previewStepAlgorithm,
  speffzSticker,
  verifyMemo,
  type BldOptions,
  type Orbit,
} from "./bld";
import { m2Even, m2Setups, opEdgeSetups, opCornerSetups } from "./bldMethods";
import { outer, solved } from "./smartLogic";

export type Methods = { EDGES: "3-style" | "OP" | "M2"; CORNERS: "3-style" | "OP" };
export type Sequence = Record<Orbit, string>;
export type Shot = {
  orbit?: Orbit;
  letters: string;
  pair: string;
  setup?: string;
  formula?: string;
  algorithm: string;
};
export type Practice = Awaited<ReturnType<typeof buildPractice>>;

export function practiceOptions(options: BldOptions, methods: Methods): BldOptions {
  return {
    EDGES: {
      ...options.EDGES,
      buffer: methods.EDGES === "OP" ? "UR" : methods.EDGES === "M2" ? "DF" : options.EDGES.buffer,
    },
    CORNERS: { ...options.CORNERS, buffer: methods.CORNERS === "OP" ? "UBL" : options.CORNERS.buffer },
  };
}

export function randomPair(orbit: Orbit, buffer: string) {
  const piece = speffzSticker(orbit, bufferLetter(orbit, buffer)).piece;
  const choices = [..."ABCDEFGHIJKLMNOPQRSTUVWX"].filter((c) => speffzSticker(orbit, c).piece !== piece);
  const pick = (pool: string[]) => pool[Math.floor(Math.random() * pool.length)];
  const a = pick(choices);
  return a + pick(choices.filter((c) => speffzSticker(orbit, c).piece !== speffzSticker(orbit, a).piece));
}

export async function buildPractice(
  input: Sequence,
  options: BldOptions,
  methods: Methods,
  scramble?: string,
  commutator = generateCommutator,
) {
  const base = (await cube3x3x3.kpuzzle()).defaultPattern();
  const letters = { EDGES: normalizeMemo(input.EDGES), CORNERS: normalizeMemo(input.CORNERS) };
  if (!letters.EDGES && !letters.CORNERS) throw Error("交換文字列を入力してください。");
  for (const orbit of ORBITS) verifyMemo(base, orbit, options[orbit].buffer, letters[orbit]);
  const odd = letters.EDGES.length % 2;
  if (odd !== letters.CORNERS.length % 2)
    throw Error("エッジとコーナーは両方とも偶数文字、または両方とも奇数文字にしてください。");
  const reverse = (s: string) => [...s].reverse();
  const target = scramble
    ? base.applyAlg(scramble)
    : memoFrames(base, options, { EDGES: reverse(letters.EDGES), CORNERS: reverse(letters.CORNERS) }).at(-1)!
        .pattern;
  if (solved(target)) throw Error("すでに完成する文字列です。別の文字を選んでください。");
  const shots: Shot[] = [];
  const classic = methods.EDGES !== "3-style" && methods.CORNERS === "OP";
  const end = odd && !classic ? -1 : undefined;
  const sequences = { EDGES: [...letters.EDGES.slice(0, end)], CORNERS: [...letters.CORNERS.slice(0, end)] };
  const { steps } = memoPreview(
    base,
    options,
    {
      EDGES: methods.EDGES === "3-style" ? [] : sequences.EDGES,
      CORNERS: methods.CORNERS === "3-style" ? [] : sequences.CORNERS,
    },
    methods.EDGES === "M2" ? "m2-op" : "op",
  );
  for (const orbit of ORBITS) {
    const seq = sequences[orbit];
    for (let i = 0; i < seq.length;) {
      const pair = seq.slice(i - (i % 2), i - (i % 2) + 2).join("");
      if (methods[orbit] === "3-style") {
        const moves = seq.slice(i, i + 2).map((letter) => ({ orbit, letter }));
        const targets = previewCommutatorTargets(options, moves);
        const result = targets && (await commutator(orbit, targets.letters));
        shots.push({
          orbit,
          pair,
          letters: pair,
          setup: result?.setup,
          formula: result?.base,
          algorithm: result?.execution ?? (await previewStepAlgorithm(options, moves)),
        });
        i += 2;
      } else {
        const letter = seq[i];
        const effective = i % 2 ? (m2Even[letter] ?? letter) : letter;
        const setup =
          orbit === "CORNERS"
            ? opCornerSetups[letter]
            : methods.EDGES === "M2"
              ? m2Setups[effective]
              : opEdgeSetups[letter];
        shots.push({ orbit, pair, letters: letter, setup, algorithm: steps.shift()!.algorithm! });
        i++;
      }
    }
    if (classic && odd && orbit === "EDGES")
      shots.push({ letters: "", pair: "", algorithm: steps.shift()!.algorithm! });
  }
  if (odd && !classic) {
    const moves = ORBITS.map((orbit) => ({ orbit, letter: letters[orbit].at(-1)! }));
    shots.push({
      letters: moves.map((m) => m.letter).join(""),
      pair: "",
      algorithm: await previewStepAlgorithm(options, moves),
    });
  }
  if (!scramble)
    scramble = (await experimentalSolve3x3x3IgnoringCenters(target)).invert().toString().replace(/2'/g, "2");
  let state = base.applyAlg(scramble);
  let frame = base;
  const initial = state;
  const checkpoints = shots.map((shot) => {
    const sensor = outer(frame, shot.algorithm);
    frame = frame.applyAlg(shot.algorithm);
    state = state.applyAlg(sensor);
    return state;
  });
  if (!solved(state) || !initial.isIdentical(target))
    throw Error("手順の検証に失敗しました。別の文字列を試してください。");
  return { scramble, initial, checkpoints, shots, letters, options, methods };
}

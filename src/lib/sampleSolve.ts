import { Alg } from "cubing/alg";
import type { Solve } from "./model";

// Synthetic turns with deliberate cancellations and pauses. Never committed to a session.
const steps = [
  "F R2 D' L B D2 R'",
  "U L U' L' U' L U L'",
  "U' R' U R U R' U' R",
  "U U' U' L' U L U F U' F'",
  "U R U' R' U' F' U F",
  "R U R' U R U2 R'",
  "R U R' U' R' F R2 U' R' U' R U R' F'",
];
const delays = [0, 360, 250, 690, 280, 470, 380];
let ms = 0;
const moves = steps.flatMap((alg, k) =>
  alg.split(" ").map((move, i) => {
    ms += i ? 125 + ((i * 19 + k * 37) % 117) : delays[k];
    return { move, ms };
  }),
);
export const sampleSolve: Solve = {
  id: "sample",
  sessionId: "preview",
  event: "333",
  ms,
  createdAt: 0,
  comment: "",
  penalty: "OK",
  splits: [],
  scramble: new Alg(steps.join(" ")).invert().toString(),
  smart: { moves, inspection: 9820 },
};

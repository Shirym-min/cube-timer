import { puzzles } from "cubing/puzzles";
import { createSearch } from "./search";
import { turns } from "./state";

function generate() {
  const a = ["R'", "U'", "F"];
  while (a.length < 22) {
    const m = turns[Math.floor(Math.random() * 18)];
    if (m[0] === a.at(-1)![0] || (a.length === 21 && m[0] === "R")) continue;
    a.push(m);
  }
  return [...a, "R'", "U'", "F"];
}
let search: ReturnType<typeof createSearch> | undefined;
self.onmessage = async ({ data: { alg, level, scramble } }) => {
  try {
    const solver = (search ??= createSearch((await puzzles["3x3x3"].kpuzzle()).defaultPattern()));
    if (alg !== undefined) {
      self.postMessage({ alg, hint: solver.hint(alg, level) });
      return;
    }
    let machine;
    if (!scramble) {
      do {
        scramble = generate();
        machine = solver.machine(scramble);
      } while (!machine);
    }
    const routes = solver.routes(scramble, level);
    const best = routes.filter(
      (r, i) => routes.findIndex((s) => s.inverse === r.inverse && !!s.htr === !!r.htr) === i,
    );
    self.postMessage({ scramble, machine, routes: best, count: routes.length });
  } catch {
    self.postMessage({ alg, error: true });
  }
};

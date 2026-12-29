import type { KPattern } from "cubing/kpuzzle";
import { combine, inspect, isHTR, turns, invert, type Route } from "./state.ts";

const all = turns.map((_, i) => i);
const half = all.filter((i) => i % 3 === 1);
const domino = all.filter((i) => i < 6 || i % 3 === 1);
const oriented = all.filter((i) => i < 12 || i % 3 === 1);
const names = (path: number[]) => path.map((i) => turns[i]);
function redundant(prev: number, m: number) {
  if (prev < 0) return false;
  const a = Math.floor(prev / 3),
    b = Math.floor(m / 3);
  return a === b || (a % 2 === 1 && a - 1 === b);
}

// Enumerate a projection of the cube once. Index zero is its solved state.
function coordinate(
  base: KPattern,
  orbit: "EDGES" | "CORNERS",
  moves: number[],
  project: (i: number) => number,
  mod = 0,
) {
  const transforms = turns.map((m) => base.kpuzzle.moveToTransformation(m).transformationData[orbit]);
  const start = base.patternData[orbit].pieces.map(project);
  const states = [start],
    ids = new Map<number, number>();
  const key = (v: number[]) => v.reduce((n, x) => n * 12 + x, 0);
  ids.set(key(start), 0);
  const next: number[] = [];
  for (let i = 0; i < states.length; i++) {
    for (const m of moves) {
      const t = transforms[m],
        v = t.permutation.map((from, j) =>
          mod ? (states[i][from] + t.orientationDelta[j]) % mod : states[i][from],
        );
      const code = key(v);
      let id = ids.get(code);
      if (id === undefined) {
        id = states.length;
        ids.set(code, id);
        states.push(v);
      }
      next[i * 18 + m] = id;
    }
  }
  return {
    size: states.length,
    next: Uint16Array.from(next),
    read(p: KPattern) {
      const o = p.patternData[orbit];
      return ids.get(key(mod ? o.orientation : o.pieces.map(project)))!;
    },
  };
}
type Coord = ReturnType<typeof coordinate>;
const unit: Coord = { size: 1, next: new Uint16Array(18), read: () => 0 };
// Reverse BFS. Multiple roots allow any permutation in the half-turn subgroup.
function distances(a: Coord, b: Coord, moves: number[], roots = [0]) {
  const n = b.size,
    d = new Uint8Array(a.size * n).fill(255),
    queue = new Uint32Array(d.length);
  let end = 0;
  for (const root of roots) {
    queue[end++] = root;
    d[root] = 0;
  }
  for (let i = 0; i < end; i++) {
    const id = queue[i],
      x = Math.floor(id / n) * 18,
      y = (id % n) * 18;
    for (const m of moves) {
      const k = a.next[x + m] * n + b.next[y + m];
      if (d[k] === 255) {
        d[k] = d[id] + 1;
        queue[end++] = k;
      }
    }
  }
  return d;
}
function reduction(a: Coord, b: Coord, moves: number[], roots?: number[]) {
  const d = distances(a, b, moves, roots);
  return (p: KPattern, limit: number) => {
    const results: string[][] = [],
      path: number[] = [];
    function visit(x: number, y: number) {
      const depth = d[x * b.size + y];
      if (!depth) {
        results.push(names(path));
        return;
      }
      for (const m of moves) {
        const u = a.next[x * 18 + m],
          v = b.next[y * 18 + m];
        if (d[u * b.size + v] !== depth - 1 || redundant(path.at(-1) ?? -1, m)) continue;
        path.push(m);
        visit(u, v);
        path.pop();
        if (results.length >= limit) return;
      }
    }
    visit(a.read(p), b.read(p));
    return results;
  };
}

export function createSearch(base: KPattern) {
  const flip = coordinate(base, "EDGES", all, () => 0, 2);
  const twist = coordinate(base, "CORNERS", all, () => 0, 3);
  const slice = coordinate(base, "EDGES", all, (i) => Number(i >= 8));
  const cp = coordinate(base, "CORNERS", domino, (i) => i);
  const ep = coordinate(base, "EDGES", domino, (i) => (i < 8 ? i : 0));
  const sp = coordinate(base, "EDGES", domino, (i) => (i >= 8 ? i : 0));
  const eo = reduction(flip, unit, all);
  const dr = reduction(twist, slice, oriented);
  function makeHTR() {
    const mask = coordinate(base, "EDGES", domino, (i) => Number(i < 8 && i % 2 === 0));
    const roots = Array.from(distancesHalf.keys())
      .filter((i) => distancesHalf[i] !== 255)
      .map((i) => i * mask.size);
    return reduction(cp, mask, domino, roots);
  }
  const distancesHalf = distances(cp, unit, half);
  let htr: ReturnType<typeof makeHTR> | undefined;
  function finisher(moves: number[]) {
    const cd = distances(cp, sp, moves),
      ed = distances(ep, sp, moves);
    return (p: KPattern, max = 18) => {
      const path: number[] = [];
      function visit(c: number, e: number, s: number, left: number, prev: number): boolean {
        if (cd[c * 24 + s] > left || ed[e * 24 + s] > left) return false;
        if (!c && !e && !s) return true;
        for (const m of moves) {
          if (redundant(prev, m)) continue;
          if (visit(cp.next[c * 18 + m], ep.next[e * 18 + m], sp.next[s * 18 + m], left - 1, m)) {
            path.push(m);
            return true;
          }
        }
        return false;
      }
      const c = cp.read(p),
        e = ep.read(p),
        s = sp.read(p);
      for (let n = Math.max(cd[c * 24 + s], ed[e * 24 + s]); n <= max; n++)
        if (visit(c, e, s, n, -1)) return names(path.reverse());
    };
  }
  const finish = finisher(domino);
  let halfFinish: ReturnType<typeof finisher> | undefined;
  function routes(scramble: string[], level: number) {
    const results: Route[] = [];
    for (const inverse of level === 2 ? [false, true] : [false]) {
      const start = base.applyAlg((inverse ? invert(scramble) : scramble).join(" "));
      for (const first of eo(start, [2, 4, 8][level])) {
        const tail = inverse ? invert(first) : [];
        const after = base.applyAlg([...tail, ...scramble, ...(inverse ? [] : first)].join(" "));
        for (const second of dr(after, level === 2 ? 4 : 2)) {
          const reduced = after.applyAlg(second.join(" "));
          function add(last: string[], third?: string[]) {
            const solution = combine([
              ...(inverse ? [] : first),
              ...second,
              ...(third ?? []),
              ...last,
              ...tail,
            ]);
            if (!base.applyAlg([...scramble, ...solution].join(" ")).isIdentical(base))
              throw Error("解を検証できませんでした");
            results.push({ inverse, eo: first, dr: second, htr: third, finish: last, solution });
          }
          add(finish(reduced)!);
          if (level > 0) {
            htr ??= makeHTR();
            halfFinish ??= finisher(half);
            for (const third of htr(reduced, level === 2 ? 4 : 2))
              add(halfFinish(reduced.applyAlg(third.join(" ")))!, third);
          }
        }
      }
    }
    return results.sort((a, b) => a.solution.length - b.solution.length);
  }
  let td: Uint8Array | undefined, fd: Uint8Array | undefined;
  // Two-phase search with a shared move budget across both phases.
  function machine(scramble: string[], budget = 19) {
    const tdist = (td ??= distances(twist, slice, all)),
      fdist = (fd ??= distances(flip, slice, all));
    const start = base.applyAlg(scramble.join(" ")),
      path: number[] = [];
    function visit(t: number, f: number, s: number, left: number, prev: number): string[] | undefined {
      if (tdist[t * 495 + s] > left || fdist[f * 495 + s] > left) return;
      if (!left) {
        if (prev >= 0 && domino.includes(prev)) return;
        const prefix = names(path),
          suffix = finish(start.applyAlg(prefix.join(" ")), budget - prefix.length);
        if (suffix) return [...prefix, ...suffix];
        return;
      }
      for (const m of all) {
        if (redundant(prev, m)) continue;
        path.push(m);
        const result = visit(
          twist.next[t * 18 + m],
          flip.next[f * 18 + m],
          slice.next[s * 18 + m],
          left - 1,
          m,
        );
        path.pop();
        if (result) return result;
      }
    }
    let best: string[] | undefined;
    for (let n = 0; n <= Math.min(12, budget); n++) {
      const result = visit(twist.read(start), flip.read(start), slice.read(start), n, -1);
      if (result && start.applyAlg(result.join(" ")).isIdentical(base)) {
        best = result;
        budget = result.length - 1;
      }
    }
    return best;
  }
  function hint(alg: string, level: number) {
    const p = base.applyAlg(alg),
      now = inspect(p);
    if (!now.misplaced.length) return "完成です。";
    if (now.bad.length) {
      const path = eo(p, 1)[0],
        face = path.at(-1)![0];
      const next = inspect(p.applyMove(path[0]));
      const count = (pieces: string[]) => pieces.filter((x) => x.includes(face)).length;
      return `EOまであと${path.length}手。まず ${path[0]} を試します。${path.length === 1 ? "この面の4個がすべて反転して揃います。" : `${face}面に4個集めるのが目標です。この面のBad edgeは${count(now.bad)}個から${count(next.bad)}個になります。`}`;
    }
    if (now.middle.length || now.twist.length) {
      const path = dr(p, 1)[0],
        next = inspect(p.applyMove(path[0]));
      return `DRまであと${path.length}手。まず ${path[0]} を試します。Bad cornerは${now.twist.length}個から${next.twist.length}個、E層の外にあるエッジは${now.middle.length}個から${next.middle.length}個になります。${path.length > 1 ? "最後に" + path.at(-1)![0] + "面で4個のコーナーと2個のエッジを直せる形を探しましょう。" : ""}`;
    }
    if (level && !isHTR(p)) {
      htr ??= makeHTR();
      const path = htr(p, 1)[0];
      return `HTRまであと${path.length}手。まず ${path[0]} を試します。最後の ${path.at(-1)} で上下の層を合わせ、半回転だけで戻せる形を作ります。`;
    }
    const path = level ? (halfFinish ??= finisher(half))(p)! : finish(p)!;
    const next = inspect(p.applyMove(path[0]));
    return `仕上げはあと${path.length}手。まず ${path[0]} を試します。位置の違うピースは${now.misplaced.length}個から${next.misplaced.length}個になります。`;
  }
  return { routes, machine, hint };
}

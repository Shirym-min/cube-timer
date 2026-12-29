import type { KPattern } from "cubing/kpuzzle";
import { corners, edges, inspect, invert, type Route } from "./state";

export type Stage = { title: string; start: string[]; moves: string[]; hint: string; detail: string };
export function guide(base: KPattern, scramble: string[], route: Route) {
  const stages: Stage[] = [];
  let start = route.inverse ? invert(scramble) : scramble;
  function at(moves: string[]) {
    return inspect(base.applyAlg([...start, ...moves].join(" ")));
  }
  function add(title: string, moves: string[], hint: string, detail: string) {
    stages.push({
      title,
      start,
      moves,
      hint,
      detail: moves.length ? detail : "この工程の条件はすでに満たしています。",
    });
    start = [...start, ...moves];
  }
  const { eo, dr, htr, finish } = route;
  const face = eo.at(-1)?.[0];
  const before = at(eo.slice(0, -1));
  const initial = at([]);
  const count = initial.bad.length;
  // Read the actual first flip instead of assuming the route always reduces the count.
  const firstFlip = eo.findIndex((m) => "FB".includes(m[0]) && !m.endsWith("2"));
  const flipFace = eo[firstFlip]?.[0];
  const selected = at(eo.slice(0, firstFlip)).bad.filter((pos) => pos.includes(flipFace));
  const remaining = count + 4 - selected.length * 2;
  const plan = count
    ? `まず${flipFace}面のBad edgeが${selected.length}個になる配置を探します。そこで90°回すと、全体で${remaining}個になります。${remaining > count ? "一度増やして、後からまとめて直す方法です。" : ""}`
    : "すでに向きが揃っています。";
  add(
    route.inverse ? "逆側でEO" : "EO",
    eo,
    `F面かB面を90°回すと、その面の4個の判定が反転します。開始時のBad edgeは${count}個です。${plan}`,
    `${eo.length > 1 ? eo.slice(0, -1).join(" ") + " で" : ""}${before.bad.join("・")} の4か所に集め、${face}面を ${eo.at(-1)} と回して0個にします。`,
  );
  if (route.inverse) {
    start = [...invert(eo), ...scramble];
  }
  // DR is explained at the playback cursor, including on the inverse route.
  add("DR", dr, "", "");
  if (htr) {
    const positions = (moves: string[]) => {
      const pieces = base.applyAlg([...start, ...moves].join(" ")).patternData.EDGES.pieces;
      return edges.filter((_, i) => pieces[i] < 8 && pieces[i] % 2 === 0);
    };
    const from = positions([]),
      beforeLast = positions(htr.slice(0, -1));
    add(
      "HTR",
      htr,
      "U・Dの回転と各面の180°回転を使います。UF・UB・DF・DBに入る4個を同じ縦の列に戻し、コーナーも半回転だけで戻せる並びにします。",
      `対象の4個は最初に ${from.join(" ")} にあります。最後の ${htr.at(-1)} の直前に ${beforeLast.join(" ")} にあるか確認しましょう。そこから回すと、残りはすべて180°回転で揃います。`,
    );
  }
  const state = at([]),
    after = at(finish.slice(0, 1));
  const fixed = state.misplaced.filter((x) => !after.misplaced.includes(x));
  add(
    "仕上げ",
    finish,
    (htr ? "各面の180°回転だけ" : "U・Dの回転と各面の180°回転だけ") +
      "で、完成形から最後の一手を逆に回した配置を作ります。面の中心と色が一致する列を探しましょう。",
    `最初の ${finish[0]} で${fixed.length ? fixed.join(" ") + " が正しい位置に戻ります。" : "未完成のピースは" + state.misplaced.length + "個から" + after.misplaced.length + "個になります。"}最後は ${finish.at(-1)} で揃います。`,
  );
  return stages;
}

// Follow the same cubies until the first move that corrects them. A change in
// counts alone misses setups and turns that fix one piece but displace another.
export function drStep(pattern: KPattern, moves: string[], index: number) {
  const move = moves[index];
  if (!move) {
    const last = moves.at(-1);
    if (!last) return "開始時点でDRを達成しています。";
    const before = inspect(pattern.applyMove(invert([last])[0]));
    return `${last} で${before.middle.join("・")}のエッジを中央の段に戻し、${before.twist.join("・")}の向きも直しました。DR達成です。`;
  }
  const start = inspect(pattern);
  const tracks = [
    ...start.middle.map((pos) => ({ orbit: "EDGES", names: edges, pos })),
    ...start.twist.map((pos) => ({ orbit: "CORNERS", names: corners, pos })),
  ]
    .filter((t) => t.pos.includes(move[0]))
    .map((t) => ({
      ...t,
      piece: pattern.patternData[t.orbit].pieces[t.names.indexOf(t.pos)],
      path: [t.pos],
    }));
  let p = pattern;
  for (let i = index; i < moves.length; i++) {
    p = p.applyMove(moves[i]);
    const corrected = tracks.filter((t) => {
      const state = p.patternData[t.orbit];
      const location = state.pieces.indexOf(t.piece);
      const dest = t.names[location];
      if (dest !== t.path.at(-1)) t.path.push(dest);
      return t.orbit === "EDGES" ? location >= 8 : state.orientation[location] === 0;
    });
    if (!corrected.length) continue;
    const side = moves[i][0] === "R" ? "右" : "左";
    const es = corrected.filter((t) => t.orbit === "EDGES");
    const cs = corrected.filter((t) => t.orbit === "CORNERS");
    const setup = moves.slice(index, i);
    const lead = setup.length
      ? `${setup.join(" ")} で${side}面の配置を作ります（${corrected.map((t) => t.path.slice(0, -1).join("→")).join("、")}）。`
      : "";
    const edgePaths = es.map((t) => t.path.slice(-2).join("→")).join("、");
    const cornersAt = cs.map((t) => t.path.at(-2)).join("・");
    const cornerTurns = cs.map((t) => {
      const color = t.piece < 4 ? "白" : "黄";
      const direction = t.path.at(-1)!.startsWith("U") ? "上" : "下";
      return `${t.path.at(-2)}の${color}を${direction}`;
    });
    const effect =
      es.length && cs.length
        ? `エッジを中央の段に戻し（${edgePaths}）、${cornersAt}の向きも直します。`
        : es.length
          ? `エッジを中央の段に戻します（${edgePaths}）。`
          : `${cornerTurns.join("、")}に向けます。`;
    return `${lead}${moves[i]} で${effect}`;
  }
  // A side turn can introduce bad pieces without correcting any yet.
  const next = inspect(pattern.applyMove(move));
  const added = [...next.middle, ...next.twist].filter((pos) => pos.includes(move[0]));
  const moved = added.filter((pos) => pos.includes(moves[index + 1]?.[0]));
  const follow = moved.length
    ? `次の ${moves[index + 1]} で、このうち${moved.join("・")}を動かします。`
    : `次の ${moves[index + 1]} ではこの配置を残します。`;
  return `${move} で${added.join("・")}が一時的に揃わなくなります。${follow}`;
}

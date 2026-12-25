import { useEffect, useState } from "react";
import { Star } from "lucide-react";
import { BldCubeNet } from "../BldCubeNet";
import {
  bufferLetter,
  speffzSticker,
  generateRandomBld,
  normalizeMemo,
  ORBITS,
  ORBIT_LABELS,
  traceMemo,
  type BldOptions,
  type Orbit,
} from "../../lib/bld";
import { buildPractice, randomPair, type Methods, type Practice, type Shot } from "../../lib/bldPractice";
import type { BldExercise } from "../BldTrainerPanels";
import { BldRun } from "./BldRun";
import { useCommutator } from "./usePractice";

export type Drill = "pair" | "execution" | "review";
type Weak = { orbit: Orbit; buffer: string; method: string; pair: string; failed: boolean };
const storeKey = "bld.practice.weak.v1";
function readWeak(): Weak[] {
  try {
    const rows = JSON.parse(localStorage.getItem(storeKey) ?? "[]");
    return Array.isArray(rows)
      ? rows.filter((x) => x && ORBITS.includes(x.orbit) && /^[A-X]{2}$/.test(x.pair))
      : [];
  } catch {
    return [];
  }
}
export function BldDrills({
  mode,
  options,
  methods,
  exercise,
}: {
  mode: Drill;
  options: BldOptions;
  methods: Methods;
  exercise?: BldExercise;
}) {
  const [orbit, setOrbit] = useState<Orbit>("EDGES");
  const [input, setInput] = useState({ EDGES: "", CORNERS: "" });
  const [practice, setPractice] = useState<Practice>();
  const [serial, setSerial] = useState(0);
  const [weak, setWeak] = useState(readWeak);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const commutator = useCommutator();
  const execution = mode === "execution";
  const review = mode === "review";
  const matches = (w: Weak) => w.buffer === options[w.orbit].buffer && w.method === methods[w.orbit];
  const pool = weak.filter(matches);
  const selected = normalizeMemo(input[orbit]);
  const buffer = bufferLetter(orbit, options[orbit].buffer);
  const excluded = (letter: string) =>
    speffzSticker(orbit, letter).piece === speffzSticker(orbit, buffer).piece;
  const validPair =
    /^[A-X]{2}$/.test(selected) && selected[0] !== selected[1] && ![...selected].some(excluded);
  const custom = { orbit, pair: selected, letters: selected, algorithm: "" };
  function registered(shot: Shot) {
    return pool.some((w) => w.orbit === shot.orbit && w.pair === shot.pair);
  }
  function mark(shot: Shot, failed: boolean) {
    if (!shot.orbit || shot.pair.length !== 2) return;
    const orbit = shot.orbit;
    const next = weak.filter((w) => !(matches(w) && w.orbit === orbit && w.pair === shot.pair));
    if (failed || next.length === weak.length)
      next.push({ orbit, method: methods[orbit], buffer: options[orbit].buffer, pair: shot.pair, failed });
    setWeak(next);
    try {
      localStorage.setItem(storeKey, JSON.stringify(next));
    } catch {
      setNotice("この端末には保存できませんでした。");
    }
  }
  async function generate(source: "random" | "input" | "exercise" | "review", chosen?: Weak) {
    setBusy(true);
    setError("");
    setNotice("");
    setPractice(undefined);
    try {
      let scramble: string | undefined;
      let sequence = { EDGES: "", CORNERS: "" };
      if (source === "review") {
        const item = chosen ?? pool[serial % pool.length];
        if (!item) throw Error("先にペアを登録してください。");
        sequence[item.orbit] = item.pair;
      } else if (source === "exercise" || (source === "random" && execution)) {
        const puzzle = source === "exercise" && exercise ? exercise : await generateRandomBld(options);
        scramble = puzzle.scramble;
        for (const o of ORBITS) sequence[o] = traceMemo(puzzle.pattern, o, options[o].buffer);
      } else if (execution) sequence = input;
      else {
        const pair =
          source === "input" ? normalizeMemo(input[orbit]) : randomPair(orbit, options[orbit].buffer);
        if (!validPair) throw Error("バッファを除く A〜X から異なる2文字を指定してください。");
        sequence[orbit] = pair;
      }
      const next = await buildPractice(sequence, options, methods, scramble, commutator);
      setPractice(next);
      setSerial((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "問題を作成できませんでした。");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (exercise && execution) void generate("exercise");
  }, [exercise]);
  return (
    <div className="bld-section">
      <div className="bld-controls">
        {review ? (
          <div className="bld-section">
            <div className="bld-heading">
              <strong>苦手なペア　{pool.length}件</strong>
              <button
                className="primary"
                disabled={busy || !pool.length}
                onClick={() => void generate("review")}
              >
                反復練習
              </button>
            </div>
            {weak.length > pool.length && (
              <small>
                別の設定で登録したペア　
                {[
                  ...new Set(
                    weak
                      .filter((w) => !matches(w))
                      .map((w) => ORBIT_LABELS[w.orbit] + " " + w.method + "（" + w.buffer + "）"),
                  ),
                ].join("、")}
              </small>
            )}
            {pool.length === 0 && (
              <p className="muted">
                今の解法とバッファに登録されたペアはありません。レターペア練習の「苦手に登録」から追加できます。
              </p>
            )}
            <div className="bld-weak">
              {pool.map((w) => (
                <div key={w.orbit + w.pair}>
                  <button disabled={busy} onClick={() => void generate("review", w)}>
                    {ORBIT_LABELS[w.orbit]}　<b>{w.pair}</b>
                    {w.failed ? "　要復習" : ""}
                  </button>
                  <button
                    aria-label={w.pair + " の登録を解除"}
                    onClick={() => mark({ ...w, letters: w.pair, algorithm: "" }, false)}
                  >
                    <Star size={15} fill="currentColor" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <form
            className="bld-source"
            onSubmit={(e) => {
              e.preventDefault();
              void generate("input");
            }}
          >
            {!execution && (
              <label>
                対象
                <select
                  disabled={busy}
                  value={orbit}
                  onChange={(e) => {
                    setOrbit(e.target.value as Orbit);
                    setPractice(undefined);
                  }}
                >
                  {ORBITS.map((o) => (
                    <option key={o} value={o}>
                      {ORBIT_LABELS[o]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {(execution ? ORBITS : [orbit]).map((o) => (
              <label key={o}>
                {execution ? ORBIT_LABELS[o] : "レターペア"}
                <input
                  autoComplete="off"
                  spellCheck={false}
                  className="bld-mono"
                  placeholder={execution ? "例　DF GH" : "例　DF"}
                  disabled={busy}
                  value={input[o]}
                  maxLength={execution ? 70 : 4}
                  onChange={(e) => setInput({ ...input, [o]: e.target.value.toUpperCase() })}
                />
              </label>
            ))}
            <button type="submit" disabled={busy}>
              指定して練習
            </button>
            <button className="primary" type="button" disabled={busy} onClick={() => void generate("random")}>
              ランダム出題
            </button>
            {!execution && validPair && (
              <button
                className="text-button bld-quick-star"
                type="button"
                disabled={busy}
                onClick={() => mark(custom, false)}
              >
                <Star size={15} fill={registered(custom) ? "currentColor" : "none"} />
                {selected} を{registered(custom) ? "登録解除" : "苦手に登録"}
              </button>
            )}
          </form>
        )}
      </div>
      {error && (
        <div role="alert" className="error-text">
          {error}
        </div>
      )}
      {notice && <small>{notice}</small>}
      {busy ? (
        <p role="status">交換手順とスクランブルを検証中…</p>
      ) : practice ? (
        <BldRun
          key={serial}
          practice={practice}
          registered={registered}
          mark={mark}
          next={() => void generate(review ? "review" : "random")}
        />
      ) : (
        !review && (
          <div className="bld-intro">
            <strong>{execution ? "交換文字列を順番に実行" : "2文字を1組ずつ練習"}</strong>
            <p>
              {execution
                ? "エッジとコーナーの文字数は両方とも偶数、または両方とも奇数にします。"
                : "Speffz の A〜X から、バッファ以外の2文字を選びます。"}
            </p>
            {!execution && (
              <BldCubeNet
                orbit={orbit}
                selection={[...selected]}
                buffer={buffer}
                disabled={excluded}
                onSelect={(letter) => {
                  const current = selected.length >= 2 ? "" : selected;
                  setInput({ ...input, [orbit]: current === letter ? "" : current + letter });
                  setError("");
                }}
              />
            )}
          </div>
        )
      )}
    </div>
  );
}

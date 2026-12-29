import { useEffect, useMemo, useRef, useState } from "react";
import { puzzles } from "cubing/puzzles";
import type { KPattern } from "cubing/kpuzzle";
import { CircleHelp, Play, Shuffle } from "lucide-react";
import { ToolPageHeader, type ToolBackLink } from "../components/ToolPageHeader/ToolPageHeader";
import { CubeButton } from "../components/SmartCube/SmartCube";
import { FmcBoard, FmcLesson } from "../components/FmcBoard/FmcBoard";
import { cubeState, trackMoves, useCube } from "../lib/smartCube";
import { progress } from "../lib/smartLogic";
import { combine, levels, invert, type Route } from "../lib/fmc/state";
import { guide, type Stage } from "../lib/fmc/guide";
import { Modal } from "../components/Modal/Modal";
import "../styles/fmc.css";

type Problem = { scramble: string[]; machine: string[]; routes: Route[]; count: number };
type Hint = { alg: string; hint: string };
const title = (r: Route) => (r.inverse ? "NISS → " : "") + "EO → DR" + (r.htr ? " → HTR" : "") + " → 完成";
export default function FmcPage(props: ToolBackLink) {
  const [base, setBase] = useState<KPattern>();
  const [problem, setProblem] = useState<Problem>();
  const [level, setLevel] = useState(0);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const worker = useRef<Worker | null>(null);
  const [hint, setHint] = useState<Hint>();
  const [retry, restart] = useState(0);
  useEffect(() => {
    let active = true;
    const w = new Worker(new URL("../lib/fmc/fmc.worker.ts", import.meta.url), { type: "module" });
    worker.current = w;
    const fail = () => {
      if (active) {
        setFailed(true);
        setBusy(false);
      }
    };
    puzzles["3x3x3"]
      .kpuzzle()
      .then((k) => {
        if (active) setBase(k.defaultPattern());
      })
      .catch(fail);
    w.onerror = fail;
    w.onmessage = ({ data }) => {
      if (data.alg !== undefined) {
        setHint(data);
        return;
      }
      if (data.error) return fail();
      setProblem((prev) =>
        data.machine || !prev ? data : { ...prev, routes: data.routes, count: data.count },
      );
      setBusy(false);
    };
    w.postMessage({ level });
    return () => {
      active = false;
      w.terminate();
    };
  }, [retry]);
  function request(n: number, next = false) {
    setBusy(true);
    setLevel(n);
    setHint(undefined);
    worker.current?.postMessage({ level: n, scramble: next ? undefined : problem?.scramble });
  }
  return (
    <main id="main-content" tabIndex={-1} className="page-content tool-page">
      <div className="fmc">
        <ToolPageHeader {...props} title="FMCトレーニング">
          <CubeButton mode="trainer" />
          <select
            aria-label="難易度"
            disabled={busy || failed}
            value={level}
            onChange={(e) => request(Number(e.target.value))}
          >
            {levels.map((l, i) => (
              <option key={l} value={i}>
                {l}
              </option>
            ))}
          </select>
          <button disabled={busy || failed} onClick={() => request(level, true)}>
            <Shuffle size={16} />
            次の問題
          </button>
        </ToolPageHeader>
        {failed ? (
          <p role="alert">
            問題を準備できませんでした。{" "}
            <button
              onClick={() => {
                setFailed(false);
                setBusy(true);
                restart(retry + 1);
              }}
            >
              再試行
            </button>
          </p>
        ) : (
          <>
            {busy && <p role="status">手順を探索して検算しています…</p>}
            {base && problem && (
              <Practice
                key={problem.scramble.join(" ")}
                base={base}
                problem={problem}
                hint={hint}
                ask={(alg) => worker.current?.postMessage({ alg, level })}
              />
            )}
          </>
        )}
      </div>
    </main>
  );
}
function Practice({
  base,
  problem,
  hint,
  ask,
}: {
  base: KPattern;
  problem: Problem;
  hint?: Hint;
  ask: (seq: string) => void;
}) {
  const { scramble, machine, routes, count } = problem;
  const { connected } = useCube();
  const [live, setLive] = useState(cubeState().history);
  const [requested, requestHint] = useState<string>();

  const [clip, setClip] = useState<Stage>();
  const [revision, revise] = useState(0);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [info, setInfo] = useState<Stage>();
  const [review, setReview] = useState(false);
  const board = useRef<HTMLElement>(null);
  const [choice, choose] = useState(0);

  const route = routes[choice] ?? routes[0];
  const stages = useMemo(() => guide(base, scramble, route), [base, scramble, route]);
  const full = useMemo(
    () => ({ title: "FMC解", start: scramble, moves: route.solution, hint: "", detail: "" }),
    [route, scramble],
  );
  const mechanical = useMemo(
    () => ({
      title: "機械解",
      start: scramble,
      moves: machine,
      hint: "19手以内で完成することを確認した解です。最短性は証明していません。",
      detail: "",
    }),
    [machine, scramble],
  );
  const current = clip ?? full;
  const showingLive = connected && !review;
  function reset() {
    revise((n) => n + 1);
    setPlaying(false);
    setIndex(0);
    setClip(undefined);
    setReview(false);
    setInfo(undefined);
  }
  function play(stage: Stage) {
    revise((n) => n + 1);
    setClip(stage);
    setReview(true);
    setPlaying(true);
    setIndex(0);
    if (
      board.current &&
      (board.current.getBoundingClientRect().top < 60 || window.matchMedia("(max-width:900px)").matches)
    )
      board.current.scrollIntoView({ block: "start" });
  }
  useEffect(() => {
    if (index >= current.moves.length) setPlaying(false);
  }, [index, current]);
  const check = useMemo(() => progress(base, scramble.join(" ")), [base, scramble]);
  const target = useMemo(() => base.applyAlg(scramble.join(" ")), [base, scramble]);
  const [trace, setTrace] = useState<string[]>();
  const started = trace !== undefined;
  useEffect(() => {
    choose(0);
    reset();
  }, [problem]);
  useEffect(() => {
    reset();
    setTrace(undefined);
    if (!connected) return;
    function sync(turn?: { move: string }) {
      setLive(cubeState().history);
      if (cubeState().current.isIdentical(target)) setTrace([]);
      else if (!turn) setTrace(undefined);
      else setTrace((t) => t && combine([...t, turn.move]));
    }
    sync();
    return trackMoves((turn) => {
      sync(turn);
      reset();
    });
  }, [connected, target]);
  useEffect(() => requestHint(undefined), [live, problem]);
  const match = connected ? check(cubeState().current) : null;
  function explain(stage: Stage) {
    setPlaying(false);
    setInfo(stage);
  }
  function sequence(stage: Stage) {
    const active = !showingLive && stage === current;
    return (
      <code>
        {stage.moves.length
          ? stage.moves.map((m, i) => (
              <span key={i} className={active && i === (playing ? index : index - 1) ? "current" : ""}>
                {m}{" "}
              </span>
            ))
          : "0手"}
      </code>
    );
  }
  function line(stage: Stage) {
    return (
      <div className="fmc-stage" key={stage.title}>
        <div className="fmc-row">
          <h3>
            {stage.title} <small>{stage.moves.length}手</small>
          </h3>
          <div>
            <button aria-label={stage.title + "の解説"} onClick={() => explain(stage)}>
              解説
            </button>
            <button
              disabled={!stage.moves.length}
              aria-label={stage.title + "を再生"}
              onClick={() => play(stage)}
            >
              <Play size={15} />
            </button>
          </div>
        </div>
        {sequence(stage)}
      </div>
    );
  }
  const first = stages[0];
  return (
    <>
      <section className="fmc-scramble">
        <div className="fmc-row">
          <h2>スクランブル</h2>
          <span>白を上、緑を手前</span>
        </div>
        <code>
          {scramble.map((m, i) => (
            <span key={i} className={connected && !started && match?.index === i ? "current" : ""}>
              {m}{" "}
            </span>
          ))}
        </code>
        {connected && (
          <p role="status">
            {match?.done
              ? "スクランブル一致"
              : started
                ? !live
                  ? "完成"
                  : "実機で練習中"
                : match
                  ? "次の回転　" + match.next
                  : "スクランブルと一致しません。完成状態からやり直してください。"}
          </p>
        )}
      </section>
      <div className="fmc-columns">
        <section ref={board}>
          <FmcBoard
            previewing={!!clip}
            revision={revision}
            base={base}
            stage={current}
            live={showingLive ? live : undefined}
            index={index}
            playing={playing}
            onStep={setIndex}
            onPlay={() => {
              setClip(current);
              if (index === current.moves.length) setIndex(0);
              setPlaying(true);
            }}
            onPause={() => setPlaying(false)}
            onSeek={(i) => {
              revise((n) => n + 1);
              setPlaying(false);
              setIndex(i);
            }}
          />
          <div className="fmc-row">
            <button
              onClick={() =>
                explain({
                  title: "判定の見方",
                  start: [],
                  moves: [],
                  hint: "白を上、緑を手前に持ちます。UFは上面と前面の間です。自動では次に動く面のピースを強調します。",
                  detail:
                    "Bad edge は上下の層では上下面、E層では前後面を見ます。赤か橙、または緑か青でもう一方が白か黄なら該当します。Bad E層エッジは白も黄も含まず上下の層にあるエッジ、Bad corner は白か黄が横を向いたコーナーです。",
                })
              }
            >
              <CircleHelp size={15} />
              判定の見方
            </button>
            {!showingLive && (clip || connected) && (
              <button onClick={reset}>{connected ? "実機に戻る" : "スクランブルに戻る"}</button>
            )}
            {showingLive && started && (
              <button
                onClick={() => {
                  requestHint(live);
                  ask(live);
                }}
              >
                今の局面のヒント
              </button>
            )}
          </div>
          {showingLive && trace && (
            <p>
              {trace.length}手　<code>{trace.join(" ")}</code>
            </p>
          )}
          {showingLive && requested === live && (
            <p role="status">
              {hint?.alg === live ? (hint.hint ?? "ヒントを取得できませんでした。") : "探索中…"}
            </p>
          )}
        </section>
        <section className="fmc-solutions">
          <div className="fmc-row">
            <h2>解き方を探す</h2>
            <span>
              {count}候補中 最短{routes[0].solution.length}手
            </span>
          </div>
          {routes.length > 1 && (
            <select
              aria-label="解き方"
              value={routes.indexOf(route)}
              onChange={(e) => {
                reset();
                choose(Number(e.target.value));
              }}
            >
              {routes.map((r, i) => (
                <option key={i} value={i}>
                  {title(r)}　{r.solution.length}手
                </option>
              ))}
            </select>
          )}
          {stages.map(line)}
          <div className="fmc-stage fmc-total">
            <div className="fmc-row">
              <h3>FMC解　{route.solution.length}手</h3>
              <button className="primary" onClick={() => play(full)}>
                <Play size={15} />
                通して再生
              </button>
            </div>
            {sequence(full)}
          </div>
          {line(mechanical)}
        </section>
      </div>
      {info && (
        <Modal title={info.title} className="fmc-info" onClose={() => setInfo(undefined)}>
          {info.moves.length > 0 && <FmcLesson base={base} stage={info} />}
          {route.inverse && info === first && (
            <>
              <p>完成状態から逆スクランブルを回します。</p>
              <code>{invert(scramble).join(" ")}</code>
            </>
          )}
          {info.hint && <p>{info.hint}</p>}
          {info.detail && <p>{info.detail}</p>}
          {route.inverse && info === first && (
            <p>
              通常側に戻るには、完成状態から <code>{invert(route.eo).join(" ")}</code>{" "}
              を回し、元のスクランブルを続けます。解答ではこの手順を末尾に置きます。
            </p>
          )}
        </Modal>
      )}
    </>
  );
}

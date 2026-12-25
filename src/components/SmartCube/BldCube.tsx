import { useEffect, useRef, useState } from "react";
import { cubeState, trackMoves } from "../../lib/smartCube";
import { fixed, progress, solved } from "../../lib/smartLogic";
import { formatTime } from "../../lib/model";
import { LiveCube } from "./SmartCube";

export function BldCube({
  target,
  memo,
  hidden,
  start,
  complete,
  load,
}: {
  target?: string;
  memo: boolean;
  hidden: boolean;
  start: () => void;
  complete: () => void;
  load: (alg: string) => void;
}) {
  const [alg, setAlg] = useState(cubeState().history);
  const [result, setResult] = useState("");
  const run = useRef({ begin: 0, count: 0, done: false, armed: false });
  useEffect(() => {
    const initial = cubeState().current;
    const ready = !!target && initial.isIdentical(initial.kpuzzle.defaultPattern().applyAlg(target));
    if (!hidden) {
      setResult("");
      run.current = { begin: 0, count: 0, done: false, armed: memo && ready };
    } else if (!run.current.begin && !run.current.done) {
      run.current.armed = ready;
      if (ready) run.current.begin = performance.now();
      else setResult("スクランブルが一致しないため、実機の判定はオフです。");
    }
    return trackMoves((t) => {
      const { history, current } = cubeState();
      setAlg(history);
      const r = run.current;
      if (!t || !r.armed || r.done) return;
      if (memo && !r.begin) {
        r.begin = t.time;
        complete();
      }
      if (!r.begin) return;
      r.count++;
      if (solved(current)) {
        setResult("6面完成 · 実行 " + formatTime(t.time - r.begin) + " · " + r.count + "手");
        r.done = true;
      }
    });
  }, [target, hidden, memo]);
  const { current } = cubeState();
  const step = target ? progress(current.kpuzzle.defaultPattern(), target)(current) : null;
  if (hidden)
    return (
      <div className="bt-card">
        <strong>{result || "実機で解いてください。完成すると自動停止します。"}</strong>
        {!result && (
          <button
            type="button"
            onClick={() => {
              run.current.done = true;
              const left = (orbit: string) =>
                current.patternData[orbit].pieces.filter((_, i) => !fixed(current, orbit, i)).length;
              setResult("未完成 · エッジ " + left("EDGES") + "個 / コーナー " + left("CORNERS") + "個");
            }}
          >
            終了して判定
          </button>
        )}
      </div>
    );
  return (
    <div className="bt-card">
      <LiveCube alg={alg} gyro />
      <div className="bt-row">
        {step?.done
          ? memo && <strong>最初の1手で暗記終了</strong>
          : !target && <span>実機の状態を使用できます</span>}
        {!memo && (
          <button type="button" disabled={!alg} onClick={() => load(alg)}>
            実機から出題
          </button>
        )}
        {!memo && step?.done && (
          <button type="button" onClick={start}>
            実機で暗記開始
          </button>
        )}
      </div>
    </div>
  );
}

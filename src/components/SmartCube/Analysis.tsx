import { CfopDetails } from "../CfopDetails/CfopDetails";
import { SolveStages } from "../SolveStages/SolveStages";
import { Pause, Play, StepBack, StepForward, Orbit, SkipForward } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Solve } from "../../lib/model";
import { faceNames, practiceFrame } from "../../lib/smartLogic";
import type { analyze } from "../../lib/smartAnalysis";
import { SolveTimeline } from "./SolveTimeline";
import { LiveCube } from "./SmartCube";
import { AnalysisSheet } from "./AnalysisSheet";
import { recallFaces, type RecallFaces } from "../../lib/recallFaces";

type Analysis = Awaited<ReturnType<typeof analyze>>;
const sec = (n: number) => (Math.round(n / 10) / 100).toFixed(2);
const rate = (n: number, ms: number) => (ms ? ((n * 1000) / ms).toFixed(2) : "—");
export function useAnalysis<T>(data: object) {
  const [response, setResponse] = useState<{ request: object; value: T }>();
  const [error, setError] = useState("");
  useEffect(() => {
    const worker = new Worker(new URL("../../lib/smart.worker.ts", import.meta.url), { type: "module" });
    setResponse(undefined);
    setError("");
    worker.onmessage = ({ data: reply }) => {
      setResponse({ request: data, value: reply.result });
      setError(reply.error || "");
    };
    worker.onerror = () => setError("解析機能を起動できませんでした。");
    worker.postMessage(data);
    return () => worker.terminate();
  }, [data]);
  return { value: response?.request === data ? response.value : undefined, error };
}
export function SolveAnalysis({ solve, solves }: { solve: Solve; solves?: Solve[] }) {
  const references = useMemo(() => (solves ?? [])
    .filter(s => s.sessionId === solve.sessionId && s.smart?.moves.length && s.penalty !== "DNF")
    .map(s => ({ scramble: s.scramble, smart: s.smart! })), [solves, solve.sessionId]);
  const request = useMemo(() => ({ sample: { scramble: solve.scramble, smart: solve.smart! } }), [solve]);
  const { value, error } = useAnalysis<Analysis>(request);
  const { moves, inspection } = solve.smart!;
  const [gyro, setGyro] = useState(true);
  const hasPose = useMemo(() => !!solve.smart!.poses?.length || moves.some((m) => m.pose), [solve, moves]);
  const rotations = value?.rotations?.reduce((sum, n) => sum + n, 0);
  const duration = moves.at(-1)!.ms;
  const [time, seek] = useState(0);
  const [tab, change] = useState("工程");
  const [runId, rerun] = useState(0);
  const [playing, play] = useState(false);
  const [speed, setSpeed] = useState(1);
  useEffect(() => {
    if (!playing) return;
    let last = performance.now(),
      frame = 0;
    let at = time >= duration ? 0 : time;
    function tick(now: number) {
      at = Math.min(duration, at + (now - last) * speed);
      last = now;
      seek(at);
      if (at >= duration) play(false);
      else frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, duration, runId]);
  const at = (i: number) => moves[i - 1]?.ms ?? 0;
  const index = time === 0 ? 0 : moves.filter((m) => m.ms <= time).length;
  const gaps = moves.map((t, i) => t.ms - at(i));
  const pauses = gaps.filter((g) => g >= 300);
  const total = pauses.reduce((sum, g) => sum + g, 0);
  const peak = value && Math.max(...value.profile.aligned);
  function jump(ms: number) {
    play(false);
    seek(ms);
  }
  const stm = value?.profile.splits.reduce((n, s) => n + s.turns, 0);
  const replay = value?.replay;
  const playback = useMemo(() => {
    if (!replay) return moves;
    return [...moves.slice(0, replay.start), ...replay.steps.map(({ to, turn }) => ({ ms: moves[to].ms, move: turn }))];
  }, [replay, moves]);
  const stepIndex = playback === moves ? index : time === 0 ? 0 : playback.filter(m => m.ms <= time).length;
  const displayedIndex = replay && stepIndex > replay.start ? replay.steps[stepIndex - replay.start - 1].to + 1 : stepIndex;
  const worst = gaps.indexOf(Math.max(...gaps));
  const stage = value?.stages.find((s) => s.end > index);

  const grip = solve.smart!.calibrated ? value?.notation[0]?.orientation : undefined;
  const initialRotation = grip ? practiceFrame(grip[0], grip[2]).rotation : "";
  const [faces, setFaces] = useState<RecallFaces>();
  useEffect(() => {
    let active = true;
    recallFaces("", "white", [solve.scramble, initialRotation].filter(Boolean).join(" "))
      .then((f) => {
        if (active) setFaces(f);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [solve.scramble, initialRotation]);
  return (
    <section className="bt-analysis" aria-label="ソルブ分析">
      <div className="bt-player">
        <LiveCube alg={solve.scramble} replay={{ moves: playback, sensorMoves: moves, plan: replay, poses: solve.smart!.poses, index: stepIndex, time, gyro }} />
        <div className="bt-playback">
          <div className="bt-row">
            <strong>{stage?.name ?? (index === moves.length ? "完成" : "再生")}</strong>
            {displayedIndex > 0 && <code>{value?.notation[displayedIndex - 1]?.text}</code>}
            <span>{sec(time)} / {sec(duration)} 秒</span>
            <span>{stepIndex} / {playback.length} 手</span>
          </div>
          <input type="range" aria-label="リプレイ位置" min={0} max={duration}
            value={Math.round(time)} onChange={e => jump(+e.target.value)} />
          <div className="bt-row">
            <button aria-label="前の手" title="前の手" disabled={!stepIndex && !time}
              onClick={() => jump(stepIndex <= 1 ? 0 : Math.max(0.01, playback[stepIndex - 2].ms))}>
              <StepBack size={17} />
            </button>
            <button className="primary" aria-label={playing ? "一時停止" : "再生"}
              title={playing ? "一時停止" : "再生"} onClick={() => play(!playing)}>
              {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
            </button>
            <button aria-label="次の手" title="次の手" disabled={stepIndex === playback.length}
              onClick={() => jump(Math.max(0.01, playback[stepIndex].ms))}>
              <StepForward size={17} />
            </button>
            <select aria-label="再生速度" title="再生速度" value={speed} onChange={e => setSpeed(+e.target.value)}>
              {[0.25, 0.5, 1, 1.5, 2].map(n => <option key={n} value={n}>{n}×</option>)}
            </select>
            {hasPose && <button aria-label="ジャイロを反映" title="ジャイロを反映" aria-pressed={gyro}
              className={gyro ? "selected" : ""} onClick={() => setGyro(!gyro)}>
              <Orbit size={17} />
            </button>}
          </div>
        </div>
      </div>
      {value && <SolveTimeline stages={value.stages} moves={moves} time={time} jump={jump} />}
      <div className="bt-metrics">
        {[
          ["計測時間", (duration / 1000).toFixed(3) + " 秒"],
          ["手数 (STM)", stm ?? "—"],
          ["TPS", stm === undefined ? "—" : rate(stm, duration)],
          ["停止時間", sec(total) + " 秒"],
          ["停止回数", pauses.length + " 回"],
          ["持ち替え推定", !value ? "—" : rotations === undefined ? "データ不足" : rotations + " 回"],
          ["計測前", sec(inspection) + " 秒"],
          ["最高速度", peak !== undefined ? peak.toFixed(2) + " TPS" : "—"],
          ["実行 TPS", stm === undefined ? "—" : rate(stm, duration - total)],
        ].map(([label, v]) => (
          <div key={label}>
            <small>{label}</small>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      {grip && <small>開始時　上面 {faceNames[grip[0]]}・手前 {faceNames[grip[2]]}</small>}
      <div className="bt-switch">
        {["工程", "CFOP・TPS", "全回転", "シート"].map((label) => (
          <button key={label} aria-pressed={tab === label} onClick={() => change(label)}>
            {label}
          </button>
        ))}
      </div>
      {!value ? (
        <p>{error || "工程と短い手順を探索中…"}</p>
      ) : (
        <>
          {tab === "CFOP・TPS" && <CfopDetails time={time} references={references} profile={value.profile} jump={ms => {
            seek(ms);
            rerun(n => n + 1);
            play(true);
          }} />}
          {tab === "シート" && faces && (
            <div className="bt-report">
              <AnalysisSheet
                faces={faces}
                analysis={value}
                sample={solve.id === "sample"}
                mobile={matchMedia("(max-width:650px)").matches}
              />
            </div>
          )}
          {tab === "工程" && (
            <SolveStages
              value={value}
              active={stage?.name}
              jump={jump}
              replay={(ms) => {
                seek(ms);
                rerun((n) => n + 1);
                play(true);
              }}
            />
          )}
          {tab === "全回転" && (
            <>
              {pauses.length > 0 && (
                <div className="bt-row">
                  最長の停止 {sec(gaps[worst])}秒 · {worst + 1}手目
                  <button className="icon-button" aria-label="最長の停止の直前を見る" title="最長の停止の直前を見る"
                    onClick={() => jump(at(worst))}><SkipForward size={17}/></button>
                </div>
              )}
              <small>下線は停止直後の手です。</small>
              {value.stages
                .filter((s) => s.end > s.start)
                .map((s) => (
                  <div key={s.name}>
                    <small>
                      {s.name} · {sec(s.at)}秒
                    </small>
                    <br />
                    {moves.slice(s.start, s.end).map((m, j) => {
                      const i = s.start + j;
                      if (!value.notation[i].text) return null;
                      return (
                        <button
                          key={i}
                          className={"bt-step " + (i === displayedIndex - 1 ? "bt-active" : "")}
                          data-pause={gaps[i] >= 300}
                          title={m.ms + " ms · 間隔 " + gaps[i] + " ms"}
                          onClick={() => {
                            jump(Math.max(0.01, m.ms));
                          }}
                        >
                          {value.notation[i].text}
                        </button>
                      );
                    })}
                  </div>
                ))}
              {displayedIndex > 0 && (
                <output>
                  {stepIndex}手目 {value.notation[displayedIndex - 1].text} · {at(displayedIndex)} ms · 間隔 {playback[stepIndex - 1].ms - (playback[stepIndex - 2]?.ms ?? 0)} ms
                </output>
              )}
            </>
          )}
          {tab === "全回転" && (
            <details>
              <summary>1手ずつの時刻と間隔</summary>
              <table>
                <thead>
                  <tr>
                    <th>手</th>
                    <th>時刻 ms</th>
                    <th>間隔 ms</th>
                  </tr>
                </thead>
                <tbody>
                  {moves.map((t, i) => (
                    <tr key={i}>
                      <td>
                        {i + 1} · {value.notation[i].text || "同じ手の途中"}
                      </td>
                      <td>{t.ms}</td>
                      <td>{gaps[i]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}
        </>
      )}
    </section>
  );
}

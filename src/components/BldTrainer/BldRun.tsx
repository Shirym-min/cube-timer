import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Star } from "lucide-react";
import { ORBIT_LABELS, bufferLetter, speffzSticker } from "../../lib/bld";
import type { Practice, Shot } from "../../lib/bldPractice";
import { formatTime } from "../../lib/model";
import { cubeState, trackMoves, useCube } from "../../lib/smartCube";
import { solved } from "../../lib/smartLogic";
import { LiveCube } from "../SmartCube/SmartCube";
import { BldCubeNet } from "../BldCubeNet";
import { BldScramble } from "./BldScramble";

type Result = { ok: boolean; ms: number; turns: number; verified: boolean };
export function BldRun({
  practice: p,
  registered,
  mark,
  next,
}: {
  practice: Practice;
  registered: (shot: Shot) => boolean;
  mark: (shot: Shot, failed: boolean) => void;
  next: () => void;
}) {
  const cube = useCube();
  const linked = cube.connected && cube.bld;
  const [alg, setAlg] = useState(() => (linked ? cubeState().history : ""));
  const [ready, setReady] = useState(() => linked && cubeState().current.isIdentical(p.initial));
  const [cursor, setCursor] = useState(0);
  const [guide, setGuide] = useState(true);
  const [result, setResult] = useState<Result>();
  const session = useRef({ index: 0, turns: 0, start: 0, done: false, confirmed: 0 });
  const shot = p.shots[cursor];
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (matchMedia("(max-width: 999px)").matches) panel.current?.scrollIntoView({ block: "start" });
  }, [ready, result]);
  function finish(ok: boolean, now: number) {
    const r = session.current;
    if (r.done) return;
    r.done = true;
    setResult({
      ok,
      ms: r.turns ? now - r.start : 0,
      turns: r.turns,
      verified: ok && r.confirmed === p.shots.length - 1,
    });
    if (!ok && p.shots[r.index]?.pair.length === 2) mark(p.shots[r.index], true);
  }
  useEffect(() => {
    if (!linked) return;
    const r = session.current;
    if (!r.done) r.confirmed = r.index = r.turns = r.start = 0;
    let armed = cubeState().current.isIdentical(p.initial);
    setReady(armed);
    setAlg(cubeState().history);
    setCursor(r.index);
    return trackMoves((t) => {
      const { current, history } = cubeState();
      setAlg(history);
      if (r.done) return;
      if (!t || !armed) {
        if (!t) {
          r.confirmed = r.index = r.turns = r.start = 0;
          setCursor(0);
        }
        armed = current.isIdentical(p.initial);
        setReady(armed);
        return;
      }
      if (!r.turns) r.start = t.time;
      r.turns++;
      if (solved(current)) {
        finish(true, t.time);
        return;
      }
      if (current.isIdentical(p.initial)) r.index = r.confirmed = 0;
      else {
        const found = p.checkpoints.findIndex((state, i) => i >= r.index && current.isIdentical(state));
        if (found === r.confirmed) r.confirmed++;
        if (found >= 0) r.index = found + 1;
      }
      setCursor(r.index);
    });
  }, [linked, p]);
  const orbit = shot.orbit;
  const buffer = orbit ? bufferLetter(orbit, p.options[orbit].buffer) : "";
  const pair = shot.pair.length === 2;
  const active = !linked || ready;
  return (
    <div ref={panel} className="bld-card bld-run">
      <section className="bld-section">
        <div className="bld-heading">
          <h2>{result ? "練習結果" : ready ? "実行中" : "スクランブル"}</h2>
          {linked && <small>{ready && !result ? "スクランブル一致" : cube.name}</small>}
        </div>
        {!ready && !result && <BldScramble sequence={p.scramble} />}
        {linked && (!ready || guide || result) && <LiveCube alg={alg} gyro={cube.gyro} />}
        {result ? (
          <div className="bld-result" role="status">
            <strong>{result.ok ? "6面完成" : "要復習"}</strong>
            {result.ok && result.turns > 0 && (
              <span>{result.verified ? "指定順を確認" : "交換順は未確認"}</span>
            )}
            {result.turns > 0 && (
              <span>
                {formatTime(result.ms, 2)}秒 · {result.turns}回転
              </span>
            )}
            <button className="primary" onClick={next}>
              次の問題
            </button>
          </div>
        ) : linked && ready ? (
          <div className="bld-actions">
            <span>実機が揃うと自動停止します</span>
            <button onClick={() => finish(false, performance.now())}>未完成で終了</button>
          </div>
        ) : null}
        {!linked && !result && (
          <div className="bld-actions">
            <button
              onClick={() => {
                session.current.index = cursor;
                finish(false, performance.now());
              }}
            >
              できなかった
            </button>
            <button className="primary" onClick={() => finish(true, performance.now())}>
              できた
            </button>
          </div>
        )}
      </section>
      <section className="bld-section">
        <div className="bld-heading">
          <h2>交換文字列</h2>
          <button className="text-button" aria-pressed={guide} onClick={() => setGuide(!guide)}>
            {guide ? "ヒントを隠す" : "ヒントを見る"}
          </button>
        </div>
        <div className="bld-queue" translate="no" aria-label="交換の進捗">
          {p.shots.map((s, i) => (
            <button
              key={i}
              disabled={linked}
              aria-current={!result?.ok && cursor === i ? "step" : undefined}
              onClick={() => setCursor(i)}
              title={s.orbit ? ORBIT_LABELS[s.orbit] : "パリティ"}
            >
              {i < session.current.confirmed || result?.verified ? <Check size={13} /> : null}
              {s.orbit ? (s.orbit === "EDGES" ? "E" : "C") : "P"} <b>{s.letters}</b>
            </button>
          ))}
        </div>
        {!result?.ok && (
          <div className="bld-focus">
            <div className="bld-heading">
              <span>
                {orbit ? ORBIT_LABELS[orbit] + " · " + p.methods[orbit] : "パリティ"}　{cursor + 1} /{" "}
                {p.shots.length}
              </span>
              {pair && (
                <button
                  className="text-button"
                  aria-pressed={registered(shot)}
                  onClick={() => mark(shot, false)}
                >
                  <Star size={15} fill={registered(shot) ? "currentColor" : "none"} />
                  {registered(shot) ? "登録済み" : "苦手に登録"}
                </button>
              )}
            </div>
            {guide &&
              (orbit ? (
                <div className="bld-route" translate="no">
                  {[buffer, ...shot.letters].map((c, i) => (
                    <div key={i}>
                      <strong>{c}</strong>
                      <small>{speffzSticker(orbit, c).position}</small>
                    </div>
                  ))}
                </div>
              ) : (
                <strong>パリティ処理　{shot.letters}</strong>
              ))}
            {guide && (
              <>
                {shot.setup && (
                  <div className="bld-formula">
                    <small>セットアップ</small>
                    <code>{shot.setup}</code>
                  </div>
                )}
                {shot.formula && (
                  <div className="bld-formula">
                    <small>コミュテーター</small>
                    <code>{shot.formula}</code>
                  </div>
                )}
                <div className="bld-formula">
                  <small>実行手順</small>
                  <code translate="no">{shot.algorithm}</code>
                </div>
                {orbit && <BldCubeNet orbit={orbit} buffer={buffer} selection={[...shot.letters]} />}
              </>
            )}
          </div>
        )}
        {!linked && (
          <div className="bld-actions">
            <button disabled={!cursor} onClick={() => setCursor(cursor - 1)}>
              <ChevronLeft size={15} />
              前へ
            </button>
            <button disabled={cursor === p.shots.length - 1} onClick={() => setCursor(cursor + 1)}>
              次へ
              <ChevronRight size={15} />
            </button>
          </div>
        )}
        {linked && !active && !result && <small>スクランブル一致後、最初の1手で計測開始</small>}
      </section>
    </div>
  );
}

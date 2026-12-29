import { LiveCube } from "../SmartCube/SmartCube";
import { ChevronLeft, ChevronRight, Play, Pause, RotateCcw } from "lucide-react";
import { drStep, type Stage } from "../../lib/fmc/guide";

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { KPattern } from "cubing/kpuzzle";
import facelets from "../../data/facelets.json";
import { edges, corners, inspect, isHTR } from "../../lib/fmc/state";
import "./FmcBoard.css";

const stickers = Object.entries(facelets).flatMap(([key, sticker]) => {
  const [, orbit, index, side] = key.match(/^(\w+)-l(\d+)-o(\d+)$/)!;
  if (orbit === "CENTERS" && side !== "0") return [];
  return [{ orbit, index: Number(index), side: Number(side), ...sticker }];
});
const Net = memo(function Net({
  pattern,
  focus,
  distinguishCorners,
}: {
  pattern: KPattern;
  focus: string[];
  distinguishCorners: boolean;
}) {
  return (
    <svg viewBox="0 0 12.8 9.6" role="img" aria-label="白を上、緑を手前にした展開図">
      {stickers.map(({ orbit, index, side, x, y, color }) => {
        const o = pattern.patternData[orbit],
          n = orbit === "CORNERS" ? 3 : 2;
        const id = orbit + "-l" + o.pieces[index] + "-o" + ((side + n - o.orientation[index]) % n);
        const name = (orbit === "CORNERS" ? corners : edges)[index];
        const pink = distinguishCorners && orbit === "CORNERS";
        const marked = orbit !== "CENTERS" && focus.includes(name);
        return (
          <g key={x + "-" + y}>
            <rect
              x={x}
              y={y}
              width=".95"
              height=".95"
              rx=".13"
              fill={orbit === "CENTERS" ? color : facelets[id as keyof typeof facelets].color}
              stroke="#172037"
              strokeWidth=".035"
            />
            {marked && (
              <g fill="none" transform={`translate(${x + 0.09} ${y + 0.09})`}>
                <rect
                  width=".77"
                  height=".77"
                  rx=".09"
                  stroke={pink ? "#ec39c9" : "#00dfff"}
                  strokeWidth=".24"
                  opacity=".32"
                />
                <rect
                  width=".77"
                  height=".77"
                  rx=".09"
                  stroke={pink ? "#ec39c9" : "#00c9ff"}
                  strokeWidth=".16"
                />
                <rect width=".77" height=".77" rx=".09" stroke="#edffff" strokeWidth=".055" />
              </g>
            )}
            {orbit === "CENTERS" && (
              <text
                x={x + 0.475}
                y={y + 0.65}
                textAnchor="middle"
                fill={index === 4 ? "white" : "#131920"}
                fontSize=".52"
                fontWeight="700"
              >
                {"ULFRBD"[index]}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
});

const labels = ["Bad edge", "Bad E層エッジ", "Bad corner"];
const none: string[] = [];
type Props = {
  compact?: boolean;
  previewing?: boolean;
  base: KPattern;
  stage: Stage;
  live?: string;
  index: number;
  playing: boolean;
  revision: number;
  onStep: (index: number) => void;
  onPlay: () => void;
  onPause: () => void;
  onSeek: (index: number) => void;
};
function Animation({
  stage,
  live,
  index,
  playing,
  onStep,
  focus,
  distinguishCorners,
  speed,
  target,
  setTarget,
  revision,
}: Pick<Props, "stage" | "live" | "index" | "playing" | "onStep" | "revision"> & {
  focus: string[];
  distinguishCorners: boolean;
  speed: number;
  target?: number;
  setTarget: (target?: number) => void;
}) {
  const [fraction, setFraction] = useState(0);
  // Position is measured in turns. A new target can reverse an unfinished turn.
  const position = useRef(0);
  const delay = useRef(308);
  useLayoutEffect(() => {
    position.current = 0;
    delay.current = 308;
    setFraction(0);
    setTarget(undefined);
  }, [stage, revision, live, setTarget]);
  const moves = useMemo(() => stage.moves.map((move, i) => ({ move, ms: (i + 1) * 1000 })), [stage]);
  useEffect(() => {
    if (live !== undefined || (!playing && target === undefined)) return;
    const manual = target !== undefined && !playing;
    const goal = manual ? target : Math.min(index + 1, moves.length);
    if (playing && index === 0 && position.current === moves.length) position.current = 0;
    const instant = manual && matchMedia("(prefers-reduced-motion: reduce)").matches;
    let last = performance.now();
    let frame = 0;
    function tick(now: number) {
      let elapsed = Math.min(80, now - last) * speed;
      last = now;
      if (!manual) {
        const hold = Math.min(delay.current, elapsed);
        delay.current -= hold;
        elapsed -= hold;
      }
      const distance = goal - position.current;
      const step = manual ? (elapsed * Math.max(1, Math.abs(distance))) / 380 : elapsed / 572;
      const reached = instant || Math.abs(distance) <= step;
      position.current = reached ? goal : position.current + Math.sign(distance) * step;
      const next = Math.floor(position.current);
      setFraction(position.current - next);
      if (next !== index) onStep(next);
      if (reached) {
        delay.current = 308;
        if (manual) setTarget(undefined);
      } else if (next === index) {
        frame = requestAnimationFrame(tick);
      }
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [index, playing, speed, live, moves, onStep, target, setTarget, revision]);
  return (
    <LiveCube
      alg={live ?? stage.start.join(" ")}
      replay={{
        moves: live === undefined ? moves : noneMoves,
        index: live === undefined ? index : 0,
        time: 0,
        turnProgress: fraction,
        focus,
        distinguishCorners,
        gyro: false,
      }}
    />
  );
}
const noneMoves: { move: string; ms: number }[] = [];
export function FmcBoard({
  compact,
  previewing,
  base,
  stage,
  live,
  index,
  playing,
  onStep,
  onPlay,
  onPause,
  onSeek,
  revision,
}: Props) {
  const [speed, setSpeed] = useState(1);
  const [target, setTarget] = useState<number>();
  const destination = target ?? index;
  const stepping = target !== undefined;
  const [filter, setFilter] = useState<number[]>();
  const dr = stage.title === "DR" && live === undefined;

  function toggle(i: number) {
    setFilter((prev) => (prev?.includes(i) ? prev.filter((n) => n !== i) : [...(prev ?? []), i]));
  }

  const pattern = useMemo(
    () => base.applyAlg(live ?? [...stage.start, ...stage.moves.slice(0, index)].join(" ")),
    [base, live, stage, index],
  );
  const { bad, middle, twist, misplaced } = useMemo(() => inspect(pattern), [pattern]);
  const distinguishCorners =
    dr || !!filter?.includes(2) || (live !== undefined && filter === undefined && !bad.length);
  const groups = [bad, middle, twist];
  const move = live === undefined ? stage.moves[index] : undefined;

  const focus = useMemo(() => {
    if (dr) return twist.concat(middle);
    if (filter !== undefined) return [...new Set(filter.flatMap((i) => [bad, middle, twist][i]))];
    if (move && (index > 0 || previewing || compact || stepping))
      return [...edges, ...corners].filter((name) => name.includes(move[0]));
    if (live !== undefined || index === 0) return bad.length ? bad : middle.concat(twist);
    return none;
  }, [dr, bad, middle, twist, filter, move, index, previewing, compact, live, stepping]);
  const end = stage.moves.length;
  function step(direction: number) {
    onPause();
    setTarget((current) => Math.max(0, Math.min(end, (current ?? index) + direction)));
  }
  return (
    <div className="fmc-board">
      {!compact && (
        <div className="fmc-row">
          <h2>
            {live !== undefined
              ? "実機の状態"
              : !index && !previewing && !stepping
                ? "スクランブルの展開図"
                : stage.title}{" "}
            {move && (previewing || index > 0 || stepping) && <code>{move}</code>}
          </h2>
          <strong>
            {!misplaced.length
              ? "完成"
              : bad.length
                ? ""
                : middle.length || twist.length
                  ? "EO達成"
                  : isHTR(pattern)
                    ? "HTR達成"
                    : "DR達成"}
          </strong>
        </div>
      )}
      {dr && (
        <>
          <div className="fmc-dr-counts">
            <span>
              EO {bad.length === 0 ? "維持" : "未達成"}（BE {bad.length}）
            </span>
            <span className="fmc-corners">
              BC <b>{twist.length}</b>
            </span>
            <span className="fmc-edges">
              E層の外 <b>{middle.length}</b>
            </span>
          </div>
        </>
      )}
      <div className={compact && !dr ? "fmc-lesson" : "fmc-visuals"}>
        <Animation
          {...{
            stage,
            live,
            index,
            playing,
            onStep,
            focus,
            distinguishCorners,
            speed,
            target,
            setTarget,
            revision,
          }}
        />
        {(!compact || dr) && <Net pattern={pattern} focus={focus} distinguishCorners={distinguishCorners} />}
      </div>
      {live === undefined && (
        <div className="fmc-controls">
          <button aria-label="最初に戻す" onClick={() => onSeek(0)}>
            <RotateCcw size={16} />
          </button>
          <button aria-label="前の手" disabled={!destination} onClick={() => step(-1)}>
            <ChevronLeft size={18} />
          </button>
          <button
            className="primary"
            aria-label={playing ? "一時停止" : "再生"}
            disabled={!end}
            onClick={() => {
              setTarget(undefined);
              if (playing) onPause();
              else onPlay();
            }}
          >
            {playing ? <Pause size={17} /> : <Play size={17} />}
          </button>
          <button aria-label="次の手" disabled={destination === end} onClick={() => step(1)}>
            <ChevronRight size={18} />
          </button>
          <span>
            {destination} / {end}
          </span>
          <select value={speed} aria-label="再生速度" onChange={(e) => setSpeed(Number(e.target.value))}>
            {[0.5, 1, 1.5, 2].map((v) => (
              <option key={v} value={v}>
                {v}×
              </option>
            ))}
          </select>
        </div>
      )}
      {compact && dr && (
        <div className="fmc-dr-moves">
          {stage.moves.map((m, i) => (
            <button
              key={i}
              aria-label={`${i + 1}手目 ${m} の直前`}
              aria-current={index === i ? "step" : undefined}
              onClick={() => onSeek(i)}
            >
              {m}
            </button>
          ))}
        </div>
      )}
      {compact && !dr && (
        <code>
          {stage.moves.map((m, i) => (
            <span key={i} className={index === i ? "current" : ""}>
              {m}{" "}
            </span>
          ))}
        </code>
      )}
      {dr && (
        <div className="fmc-dr-step">
          <div>{drStep(pattern, stage.moves, index)}</div>
          {index !== end - 1 && end > 0 && <button onClick={() => onSeek(end - 1)}>最後の1手の前へ</button>}
        </div>
      )}
      {!compact && !dr && (
        <>
          <div className="fmc-targets">
            <button
              aria-pressed={filter === undefined}
              onClick={() => setFilter(filter === undefined ? [] : undefined)}
            >
              自動
            </button>
            {groups.map((g, i) => (
              <button key={i} aria-pressed={!!filter?.includes(i)} onClick={() => toggle(i)}>
                {labels[i]} <b>{g.length}</b>
              </button>
            ))}
          </div>
          <output>{focus.join(" ") || "　"}</output>
        </>
      )}
    </div>
  );
}

export function FmcLesson({ base, stage }: { base: KPattern; stage: Stage }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [revision, revise] = useState(0);
  function seek(i: number) {
    setPlaying(false);
    revise((n) => n + 1);
    setIndex(i);
  }
  return (
    <FmcBoard
      compact
      base={base}
      stage={stage}
      index={index}
      playing={playing}
      revision={revision}
      onStep={(i) => {
        setIndex(i);
        if (i === stage.moves.length) setPlaying(false);
      }}
      onPause={() => setPlaying(false)}
      onPlay={() => {
        if (index === stage.moves.length) setIndex(0);
        setPlaying(true);
      }}
      onSeek={seek}
    />
  );
}

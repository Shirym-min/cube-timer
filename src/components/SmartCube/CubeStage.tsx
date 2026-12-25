import { useEffect, useRef, useState } from "react";
import { gripReader } from "../../lib/calibratedGrip";
import { center, cubeState, trackMoves, trackPose, useCube, type Turn } from "../../lib/smartCube";
import { goal, outer, progress, practiceFrame, practiceGoal, inFrame, type Trace } from "../../lib/smartLogic";
import { formatTime, inspectionPenalty } from "../../lib/model";
import type { TimerProps } from "../TimerStage/TimerStage";
import { LiveCube } from "./SmartCube";

export function CubeStage(props: TimerProps) {
  const { enabled, target = "", practice, settings, latest, pending, onPhase } = props;
  const c = useCube(),
    flash = !!practice && c.flash;
  const rotation = practice ? practiceFrame(c.practiceTop, c.practiceFront).rotation : "";
  const sensorView = c.gyro && c.hasGyro && !flash && !c.flat;
  const excludeAuf = !!practice && c.excludeAuf;
  const [alg, setAlg] = useState("");
  const [hint, setHint] = useState("");
  const [wrong, setWrong] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [reset, restart] = useState(0);
  const finish = useRef(props.onFinish);
  finish.current = props.onFinish;
  useEffect(() => {
    const base = cubeState().current.kpuzzle.defaultPattern();
    const sequence = outer(base, target);
    const sensorSequence = rotation ? outer(base, rotation + " " + sequence) : sequence;
    const check = progress(base, sensorSequence);
    const localMove = (move: string) => inFrame(base, move, "D", rotation);
    let virtual = base.applyAlg(sequence),
      display = sequence;
    let ready: number | undefined, started: number | undefined;
    const moves: Trace["moves"] = [];
    const recent: string[] = [];
    let readGrip: ReturnType<typeof gripReader> | undefined;
    const preview: NonNullable<Trace["poses"]> = [];
    let beforeFirst: Trace["beforeFirst"];
    function calibrate(event: KeyboardEvent) {
      if (event.code !== "Space" || event.defaultPrevented || event.isComposing ||
          event.metaKey || event.ctrlKey || event.altKey || event.shiftKey ||
          !enabled || practice || done || started !== undefined ||
          document.querySelector("dialog[open], :popover-open") ||
          (event.target instanceof HTMLElement &&
            event.target.closest('input, textarea, select, button, a, summary, [contenteditable=true]'))) return;
      event.preventDefault();
      if (!event.repeat) {
        preview.length = 0;
        center();
      }
    }
    const poses: NonNullable<Trace["poses"]> = [];
    const mistakes: string[] = [];
    let following = !!check(cubeState().current);
    let frame = 0,
      done = false,
      deviceStart: number | undefined;
    const inspection = settings.inspection && !practice;
    function tick() {
      if (started !== undefined) setElapsed(performance.now() - started);
      else if (inspection && ready !== undefined) setElapsed(performance.now() - ready);
      frame = requestAnimationFrame(tick);
    }
    function guide() {
      const { current, history } = cubeState();
      setAlg(flash ? display : !history ? history : localMove(history));
      const step = check(current);
      setWrong(!flash && !step);
      if (!enabled || !target) {
        setHint("準備中…");
        return;
      }
      if (flash || step?.done) {
        ready = performance.now();
        setHint((flash ? "フラッシュ" : "スクランブル完了") + (excludeAuf ? " · U以外の1手で開始" : " · 最初の1手で開始"));
        if (inspection) {
          setInspecting(true);
          tick();
        }
      } else if (step) {
        following = true;
        mistakes.length = 0;
        setHint("次の手　" + localMove(step.next!) + "　·　" + step.index + " / " + sequence.split(" ").length);
      } else {
        const m = following && mistakes.length ? localMove(mistakes.at(-1)!) : undefined;
        setHint(
          m
            ? "戻す　" + (m.endsWith("'") ? m[0] : m.endsWith("2") ? m : m + "'")
            : "実機を揃えてからスクランブルしてください",
        );
      }
    }
    setElapsed(0);
    setRunning(false);
    setInspecting(false);
    guide();
    const offPose = trackPose((q) => {
      if (!q || practice || done) return;
      if (started === undefined) {
        if (ready === undefined) return;
        const ms = performance.now();
        while (preview.length && preview[0].ms < ms - 165) preview.shift();
        preview.push({ ms, pose: q });
        return;
      }
      const ms = Math.round(performance.now() - started);
      if (!practice && !done && poses.length < 18000 && ms - (poses.at(-1)?.ms ?? -32) >= 32) {
        poses.push({ ms, pose: q });
      }
    });
    function turn(t?: Turn) {
      if (done || !enabled) return;
      if (!t || document.querySelector("dialog[open]")) {
        ready = undefined;
        cancelAnimationFrame(frame);
        if (!flash) {
          mistakes.length = 0;
          following = !!check(cubeState().current);
          guide();
        } else ready = performance.now();
        return;
      }
      if (ready === undefined) {
        if (mistakes.at(-1)?.[0] === t.move[0] && mistakes.at(-1) !== t.move) mistakes.pop();
        else mistakes.push(t.move);
        guide();
        return;
      }
      const move = localMove(t.move);
      if (practice) {
        virtual = virtual.applyMove(move);
        display += " " + move;
        setAlg(display);
        if (started === undefined && excludeAuf && move.startsWith("U")) {
          setHint("AUF · U以外の1手で開始");
          return;
        }
      }
      if (started === undefined) {
        started = t.time;
        deviceStart = t.deviceTime;
        const initialPose = cubeState().pose;
        if (!practice && initialPose) {
          const prior = preview.find(p => p.ms >= started! - 165 && p.ms <= started! - 65);
          if (prior) beforeFirst = { ms: Math.round(prior.ms - started), pose: prior.pose };
          poses.push({ ms: 0, pose: initialPose });
          if (cubeState().calibrated) readGrip = gripReader(base);
        }
        setInspecting(false);
        setRunning(true);
        onPhase("running");
        cancelAnimationFrame(frame);
        tick();
      }
      const device =
        t.deviceTime !== undefined && deviceStart !== undefined ? t.deviceTime - deviceStart : NaN;
      const local = t.time - started;
      const ms = Math.max(moves.at(-1)?.ms ?? 0, Math.round(Math.abs(device - local) < 300 ? device : local));
      moves.push({ move, ms, pose: cubeState().pose });
      const { current, history } = cubeState();
      if (!practice) setAlg(history || algForFinish());
      recent.push(readGrip ? readGrip(move, cubeState().pose).text : move);
      if (recent.length > 6) recent.shift();
      setHint(moves.length + " 手　·　" + recent.join(" "));
      function algForFinish() {
        return sequence + " " + moves.map((m) => m.move).join(" ");
      }
      if (practice ? !practiceGoal(virtual, practice, excludeAuf) : !goal(current)) return;
      done = true;
      cancelAnimationFrame(frame);
      setRunning(false);
      onPhase("idle");
      const wait = Math.round(started - ready);
      finish.current(ms, inspection ? inspectionPenalty(wait) : "OK", [], {
        moves,
        beforeFirst,
        calibrated: readGrip ? true : undefined,
        poses: poses.length > 1 ? poses : undefined,
        inspection: wait,
      });
    }
    window.addEventListener("keydown", calibrate);
    const off = trackMoves(turn);
    return () => {
      window.removeEventListener("keydown", calibrate);
      off();
      offPose();
      cancelAnimationFrame(frame);
      onPhase("idle");
    };
  }, [enabled, target, flash, practice, rotation, excludeAuf, reset, onPhase, settings.inspection, latest?.id]);
  return (
    <section className="timer-stage bt-stage">
      <strong className={wrong ? "bt-wrong" : ""}>{hint}</strong>
      <LiveCube
        alg={practice && sensorView ? cubeState().history : alg}
        frame={practice && !sensorView ? rotation : undefined}
        flat={!!practice && c.flat}
        sides={c.sides}
        rows={practice === "F2L" ? 3 : 1}
        gyro={c.gyro && !flash}
      />
      <output>
        {inspecting
          ? elapsed >= 15000
            ? inspectionPenalty(elapsed)
            : Math.ceil((15000 - elapsed) / 1000)
          : running && settings.hideRunning
            ? "計測中"
            : formatTime(running ? elapsed : (latest?.ms ?? 0), settings.precision)}
      </output>
      {running ? (
        <button onClick={() => restart((x) => x + 1)}>計測を中止</button>
      ) : pending ? (
        <button onClick={() => void props.retry().catch(() => {})}>再保存</button>
      ) : (
        <div className="bt-row">
          {!practice && c.gyro && c.hasGyro && (
            <button type="button" className="text-button bt-calibrate" disabled={!enabled} onClick={center}
              aria-keyshortcuts="Space" aria-live="polite">
              {c.calibrated ? "設定済み · 白を上、緑を手前にして再設定" : "白を上、緑を手前にして向きを設定"} <kbd>Space</kbd>
            </button>
          )}
          {latest && (
            <button className="text-button" onClick={() => props.edit(latest)}>
              前回 {formatTime(latest.ms, settings.precision)} {latest.smart ? "· 分析" : ""}
            </button>
          )}
          {props.manualMode && (
            <button className="text-button" onClick={props.manualMode}>
              手入力
            </button>
          )}
        </div>
      )}
    </section>
  );
}

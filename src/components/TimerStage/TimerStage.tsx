import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { Keyboard, Maximize2, Minimize2 } from "lucide-react";
import { ContactLight } from "../ContactLight/ContactLight";
import { LastSolveActions } from "../LastSolveActions/LastSolveActions";
import { useTimer, type Phase } from "../../lib/useTimer";
import {
  average,
  formatTime,
  type Settings,
  type EventId,
  type Solve,
  type Penalty,
} from "../../lib/model";
import { useCube } from "../../lib/smartCube";
import { CubeStage } from "../SmartCube/CubeStage";
export type TimerProps = {
  cubeEnabled?:boolean;
  target?:string;
  practice?:string;
  settings: Settings;
  event: EventId;
  enabled: boolean;
  onFinish: (ms: number, penalty: Penalty, splits: number[],trace?:Solve["smart"]) => void;
  onPhase: (p: Phase) => void;
  pending: Solve | null;
  retry: () => Promise<void>;
  latest: Solve | undefined;
  patch: (s: Solve, p: Partial<Solve>) => Promise<void>;
  edit: (s: Solve) => void;
  remove: (s: Solve) => Promise<void>;
  solves: Solve[];
  best: number | null;
  focus: boolean;
  setFocus: (f: boolean) => void;
  separateStats?: boolean;
  manualMode?: () => void;
};
export function TimerStage(props:TimerProps){
  const c=useCube();
  const active=c.connected&&(props.practice?c.practice:c.timer&&["333","333oh"].includes(props.event));
  return active?<CubeStage {...props} enabled={props.enabled&&props.cubeEnabled!==false}/>:<ManualStage {...props}/>;
}
function ManualStage({
  settings,
  event,
  enabled,
  onFinish,
  onPhase,
  pending,
  retry,
  latest,
  patch,
  edit,
  remove,
  solves,
  best,
  focus,
  setFocus,
  separateStats,
  manualMode,
}: TimerProps) {
  const timer = useTimer(
    {
      ...settings,
      inspection:
        settings.inspection &&
        !["333bf", "444bf", "555bf", "333mbf", "333fm"].includes(event),
    },
    enabled,
    onFinish,
  );
  const touchRef = useRef<HTMLDivElement>(null);
  const contact = useRef<HTMLDivElement>(null);
  const surfacePress = useRef<{ id: number; x: number; y: number } | null>(null);
  const [stopPointer, setStopPointer] = useState<number | null>(null);
  const running = timer.phase === "running";
  const stopSurface = running || stopPointer !== null;
  useLayoutEffect(() => {
    const element = touchRef.current;
    const readout = element?.parentElement;
    if (!element || !readout || (timer.phase !== "running" && !timer.inspecting)) return;
    const position = () => {
      const rect = readout.getBoundingClientRect();
      const fixed = getComputedStyle(readout).position === "fixed";
      element.style.setProperty("--timer-shift-x", `${fixed ? 0 : (innerWidth - rect.width) / 2 - rect.left}px`);
      element.style.setProperty("--timer-shift-y", `${fixed ? 0 : (innerHeight - rect.height) / 2 - rect.top}px`);
    };
    position();
    window.addEventListener('resize', position);
    return () => { window.removeEventListener('resize', position); };
  }, [timer.phase, timer.inspecting]);
  useLayoutEffect(() => {
    if (timer.phase === "stopped" || timer.phase === "idle") surfacePress.current = null;
    onPhase(timer.inspecting ? "inspection" : timer.phase);
  }, [timer.phase, timer.inspecting, onPhase]);
  const precision = settings.precision,
    timed = !["333fm", "333mbf"].includes(event);
  const showClock = timer.phase === "running" && !settings.hideRunning;
  const timeDisplay = timer.inspecting
    ? timer.elapsed >= 17000
      ? "DNF"
      : timer.elapsed >= 15000
        ? "+2"
        : String(settings.inspectionClock === "elapsed" ? Math.floor(timer.elapsed / 1000) : Math.ceil((15000 - timer.elapsed) / 1000))
    : timer.phase === "running"
      ? "計測中"
      : formatTime(timer.elapsed, precision);
  const status =
    timer.phase === "ready"
      ? "離してスタート"
      : timer.phase === "holding"
        ? "そのまま長押し"
        : timer.inspecting
          ? "インスペクション"
          : "";
  function press(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !event.isPrimary || surfacePress.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    surfacePress.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    timer.down();
  }

  function cancelPress(event: PointerEvent<HTMLDivElement>) {
    if (surfacePress.current?.id !== event.pointerId) return;
    surfacePress.current = null;
    timer.cancelHold();
  }

  function movePress(event: PointerEvent<HTMLDivElement>) {
    const start = surfacePress.current;
    if (start?.id !== event.pointerId || running) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const distance = Math.hypot(dx, dy);
    const limit = 44;
    const factor = Math.min(1, limit / (distance || 1));
    if (contact.current) {
      contact.current.style.left = start.x + dx * factor + "px";
      contact.current.style.top = start.y + dy * factor + "px";
    }
    if (distance > limit) cancelPress(event);
  }

  function release(event: PointerEvent<HTMLDivElement>) {
    if (surfacePress.current?.id !== event.pointerId) return;
    event.preventDefault();
    surfacePress.current = null;
    timer.up();
  }

  const gestures = {
    onPointerDown: press,
    onPointerMove: movePress,
    onPointerUp: release,
    onPointerCancel: cancelPress,
    onLostPointerCapture: cancelPress,
    onContextMenu: (event: MouseEvent) => event.preventDefault(),
  };

  return (
    <>
      <ContactLight start={contact} phase={timer.phase} inspecting={timer.inspecting}
        hold={settings.hold} press={surfacePress} clock={touchRef} />
      <section className={`timer-stage ${timer.phase} ${timer.inspecting ? "inspecting" : ""}`} aria-label="タイマー">
        {(enabled || stopSurface) && (
          <div
            className={stopSurface ? "timer-stop-surface" : "timer-start-surface"}
            aria-hidden="true"
            {...gestures}
            onPointerDown={(e) => {
              press(e);
              if (running && surfacePress.current?.id === e.pointerId) {
                setStopPointer(e.pointerId);
              }
            }}
            onPointerUp={(e) => {
              release(e);
              if (stopPointer === e.pointerId) {
                // Keep the tap on the stop surface until its click has been dispatched.
                requestAnimationFrame(() => setStopPointer(null));
              }
            }}
            onPointerCancel={(e) => {
              cancelPress(e);
              if (stopPointer === e.pointerId) setStopPointer(null);
            }}
            onLostPointerCapture={(e) => {
              cancelPress(e);
              if (stopPointer === e.pointerId) requestAnimationFrame(() => setStopPointer(null));
            }}
          />
        )}
        <div className="timer-tools">
          {manualMode && <button type="button" className="icon-button timer-mode-button" aria-label="手入力" title="手入力"
            onClick={manualMode} disabled={!enabled || timer.active}>
            <Keyboard size={19} aria-hidden="true" />
          </button>}
          <button
            className="icon-button"
            aria-label="集中表示"
            aria-pressed={focus}
            title={focus ? "集中表示を終了" : "集中表示"}
            onClick={() => setFocus(!focus)}
          >
            {focus ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          </button>
        </div>
        <div className="timer-readout" data-size={settings.digitSize}
          data-font={settings.digitFont} data-decimals={settings.decimals}>
          <span className="sr-only" aria-live="polite">{status}</span>
          <div
            className="timer-touch"
            ref={touchRef}
            style={{ "--hold-duration": `${settings.hold}ms` } as React.CSSProperties}
            role="button"
            aria-disabled={!enabled && timer.phase !== "running"}
            tabIndex={0}
            aria-label="長押しして離すと計測開始。計測中はどのキーでも停止"
            onKeyDown={(e) => {
              if (e.code === "Enter" && !e.repeat && !running) {
                e.preventDefault();
                timer.down();
              }
            }}
            onKeyUp={(e) => {
              if (e.code === "Enter" && !running) {
                e.preventDefault();
                timer.up();
              }
            }}
            {...gestures}
          >
            {showClock ? (
              <RunningTime startedAt={timer.startedAt} precision={precision} display={settings.runningPrecision} />
            ) : (
              <TimerDigits value={timeDisplay} />
            )}
          </div>
        </div>
        {timer.phase === "running" && settings.phases > 1 && (
          <span className="sr-only" role="status">
            区間 {timer.parts.length + 1} / {settings.phases}
          </span>
        )}
        <div className="timer-details">
          {pending && timed && (
            <div className="unsaved" role="status">
              記録を保存中です。保存に失敗した場合は再試行してください。
              <button onClick={() => void retry().catch(() => {})}>再保存</button>
            </div>
          )}
          {latest && !timer.active && !pending && (
            <LastSolveActions
              key={latest.id}
              solve={latest}
              precision={precision}
              timed={timed}
              patch={patch}
              edit={edit}
              remove={remove}
            />
          )}
          {!separateStats && <QuickStats {...{ settings, event, best, solves }} />}
        </div>
      </section>
    </>
  );
}

function RunningTime({
  startedAt,
  display,
  precision,
}: {
  startedAt: number;
  display: Settings["runningPrecision"];
  precision: Settings["precision"];
}) {
  function formatRunning(ms: number) {
    const time = formatTime(ms, precision);
    if (display === "full") return time;
    return time.slice(0, time.indexOf(".") + (display === "tenths" ? 2 : 0));
  }
  const [value, setValue] = useState(() => formatRunning(0));
  useEffect(() => {
    let frame = requestAnimationFrame(tick);
    function tick() {
      setValue(formatRunning(Math.floor(performance.now() - startedAt)));
      frame = requestAnimationFrame(tick);
    }
    return () => cancelAnimationFrame(frame);
  }, [startedAt, precision, display]);
  return <TimerDigits value={value} running />;
}

function TimerDigits({ value, running }: { value: string; running?: boolean }) {
  const [integer, decimal] = value.split(".");
  const digits = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = digits.current!;
    const surface = element.parentElement!;
    const fit = () => {
      const limit = (surface.clientWidth - 8) / Math.max(1, element.offsetWidth);
      element.style.setProperty("--fit", String(Math.max(0, limit)));
    };
    const observer = new ResizeObserver(fit);
    observer.observe(surface);
    observer.observe(element);
    fit();
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <div
        ref={digits}
        className={`timer-digits ${!decimal && !running ? "text-value" : integer.length > 2 ? "long-value" : ""}`}
        aria-hidden="true"
      >
        <span>{integer}</span>
        {decimal && (
          <>
            <span className="decimal-dot">.</span>
            <span className="decimals">{decimal}</span>
          </>
        )}
      </div>
      <span className="sr-only">{value}</span>
    </>
  );
}

export function QuickStats({ settings, event, best, solves }: Pick<TimerProps, "settings" | "event" | "best" | "solves">) {
  const precision = settings.precision;
  const statsFormat = (n: number | null) =>
    event === "333fm"
      ? n === null
        ? "—"
        : Number.isFinite(n)
          ? n.toFixed(2)
          : "DNF"
      : formatTime(n, precision);
  if (event === "333mbf") return null;
  const windows = event === "333fm" ? [3] : [3, 5, 12, 50, 100];
  const metrics = [
    { label: "ベスト", count: 0 },
    ...windows.map(count => ({ label: count === 3 ? "mo3" : `ao${count}`, count })),
  ].filter(({ label }) => !settings.hiddenStats.includes(label));
  if (!metrics.length) return null;
  return (
    <div className="quick-stats">
      {metrics.map(({ label, count }) => (
        <div key={label}>
          <span>{label}</span>
          <strong>{statsFormat(count ? average(solves, count) : best)}</strong>
        </div>
      ))}
    </div>
  );
}

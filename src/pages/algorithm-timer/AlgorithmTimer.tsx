import { ScrambleGuide } from "../../components/SmartCube/MoveGuide";
import {configure,cubeState,useCube} from "../../lib/smartCube";
import {outer, practiceFrame} from "../../lib/smartLogic";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ChartNoAxesCombined, Shuffle, Timer } from "lucide-react";
import library from "../../data/algorithm-library.json";
import { CasePattern, type AlgorithmCase, type AlgorithmSet } from "../../components/AlgorithmDetail";
import { Modal } from "../../components/Modal/Modal";
import { TimerSettings } from "../../components/TimerSettings/TimerSettings";
import { TimerStage } from "../../components/TimerStage/TimerStage";
import { AlgorithmOverview, AlgorithmPatternResults } from "../../components/AlgorithmResults/AlgorithmResults";
import { effective, type Solve } from "../../lib/model";
import { analyzePractice, choosePracticePattern } from "../../lib/algorithmPractice";
import type { useStore } from "../../lib/useStore";
import type { useTimerSession } from "../timer/useTimerSession";
import { pageURL, type FollowPage } from "../../navigation";
import "./AlgorithmTimer.css";

const faceNames: Record<string, string> = { U: "白", D: "黄", F: "緑", B: "青", L: "橙", R: "赤" };

type View = "timer" | "results" | "patterns";

export default function AlgorithmTimer({ store, timer, blocked, settingsOpen, closeSettings, edit, focus, setFocus, followPage }: {
  store: ReturnType<typeof useStore>;
  timer: ReturnType<typeof useTimerSession>;
  blocked: boolean;
  settingsOpen: boolean;
  closeSettings: () => void;
  edit: (s: Solve) => void;
  focus: boolean;
  setFocus: (focus: boolean) => void;
  followPage: FollowPage;
}) {
  const [set, setSet] = useState<AlgorithmSet>("PLL");
  const learningKey = `split-smart-practice:${store.storageScope}`;
  const [smart, setSmart] = useState(() => {
    try { return localStorage.getItem(learningKey) === "true"; } catch { return false; }
  });
  const [showAnswer, setShowAnswer] = useState(false);
  const [entry, setEntry] = useState(() => choosePracticePattern(
    library.PLL, undefined,
    smart ? analyzePractice(library.PLL, store.solves.filter(s => s.practice?.algorithm === "PLL")) : undefined,
  ));
  const [view, setView] = useState<View>("timer");
  const main = useRef<HTMLElement>(null);
  const previousView = useRef<View>(view);
  const [pending, setPending] = useState<Solve | null>(null);
  const [cooling, setCooling] = useState(false);
  useLayoutEffect(() => {
    if (!cooling) return;
    const timeout = window.setTimeout(() => setCooling(false), 400);
    return () => clearTimeout(timeout);
  }, [cooling]);
  const locked = timer.locked || !!pending;
  const scramble = entry.variants[0].setup;
  const cube=useCube();
  const linked=cube.connected&&cube.practice;
  const frame = practiceFrame(cube.practiceTop, cube.practiceFront);
  const prompt=linked?outer(cubeState().current.kpuzzle.defaultPattern(),scramble):scramble;
  const sensorSequence = linked ? outer(cubeState().current.kpuzzle.defaultPattern(), [frame.rotation, prompt].filter(Boolean).join(" ")) : prompt;
  const cases = library[set];
  const records = useMemo(() => store.solves.filter(s => s.practice?.algorithm === set), [store.solves, set]);
  const learning = useMemo(() => analyzePractice(cases, records), [cases, records]);
  const times = records.map(effective).filter(Number.isFinite);
  const best = times.length ? times.reduce((a, b) => Math.min(a, b)) : null;
  const precision = store.settings.precision;
  const resultProps = { set, cases, learning, precision, edit, startPractice };

  function changePattern(pattern: AlgorithmCase) {
    setShowAnswer(false);
    setEntry(pattern);
  }

  function startPractice(pattern: AlgorithmCase) {
    changePattern(pattern);
    setView("timer");
  }

  function toggleSmart() {
    const next = !smart;
    setSmart(next);
    try { localStorage.setItem(learningKey, String(next)); } catch { /* Continue for this visit. */ }
  }

  useLayoutEffect(() => {
    const previous = previousView.current;
    previousView.current = view;
    if (previous === view) return;
    main.current?.scrollTo(0, 0);
    window.scrollTo(0, 0);
    if (view === "timer") {
      main.current?.querySelector<HTMLElement>(".timer-touch")?.focus({ preventScroll: true });
    } else if (view === "patterns" || previous === "patterns") {
      main.current?.focus({ preventScroll: true });
    }
  }, [view]);

  async function save(s: Solve) {
    await store.commit("solve", s.id, s);
    setPending(null);
  }

  return <main ref={main} id="main-content" tabIndex={-1} className="page-content algorithm-timer" data-view={view}>
    <h1 className="sr-only">アルゴリズム計測</h1>
    <header className="timer-tabs algorithm-controls">
      {view === "patterns" ? (
        <button className="icon-button" type="button" aria-label="総合結果に戻る" title="総合結果に戻る" onClick={() => setView("results")}>
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
      ) : (
        <a className="action-link icon-button" href={locked ? undefined : pageURL("practice")}
          aria-disabled={locked || undefined} aria-label="ツールに戻る" title="ツールに戻る"
          onClick={(event) => followPage(event, "practice")}>
          <ArrowLeft size={18} aria-hidden="true" />
        </a>
      )}
      <div className="algorithm-view-switch" role="group" aria-label="表示切り替え">
        <button type="button" aria-label="計測" title="計測" disabled={locked} aria-pressed={view === "timer"}
          className={view === "timer" ? "selected" : ""} onClick={() => setView("timer")}>
          <Timer size={19} aria-hidden="true" />
        </button>
        <button type="button" aria-label="結果" title="結果" disabled={locked} aria-pressed={view !== "timer"}
          className={view !== "timer" ? "selected" : ""} onClick={() => setView("results")}>
          <ChartNoAxesCombined size={19} aria-hidden="true" />
        </button>
      </div>
    </header>
    {settingsOpen && <Modal title="タイマー設定" wide onClose={closeSettings}>
      <TimerSettings value={store.settings} save={s => store.commit("settings", "settings", s)}
        practiceOptions={<>
          <label>アルゴリズム
            <select aria-label="アルゴリズム" value={set} onChange={(event) => {
              const next = event.target.value as AlgorithmSet;
              const nextRecords = store.solves.filter(s => s.practice?.algorithm === next);
              setSet(next);
              changePattern(choosePracticePattern(library[next], undefined,
                smart ? analyzePractice(library[next], nextRecords) : undefined));
            }}>
              {Object.keys(library).map(name => <option key={name}>{name}</option>)}
            </select>
          </label>
          <label className="toggle-row">スマート学習
            <input type="checkbox" role="switch" checked={smart} onChange={toggleSmart} />
          </label>
          <div className="inline-fields">
            <label>上面 <select aria-label="上面" value={frame.up} onChange={e => {
              const next = practiceFrame(e.target.value, frame.front);
              configure({ practiceTop: next.up, practiceFront: next.front });
            }}>
              {Object.keys(faceNames).map(f => <option key={f} value={f}>{faceNames[f]}</option>)}
            </select></label>
            <label>手前 <select aria-label="手前" value={frame.front} onChange={e => configure({ practiceFront: e.target.value })}>
              {frame.options.map(f => <option key={f} value={f}>{faceNames[f]}</option>)}
            </select></label>
            <label>側面の数 <select value={cube.sides}
              onChange={e => configure({ sides: Number(e.target.value) })}>
              {[2, 3, 4].map(n => <option key={n} value={n}>{n}面</option>)}
            </select></label>
          </div>
          <label className="toggle-row" title="スマートキューブ接続時に、手順の前後のU回転を計測から除きます">
            前後のAUFを除外{!linked && "（スマートキューブ）"}
            <input type="checkbox" role="switch" checked={cube.excludeAuf}
              onChange={e => configure({ excludeAuf: e.target.checked })} />
          </label>
        </>} />
    </Modal>}
    {view === "results" && <AlgorithmOverview key={set} {...resultProps} records={records} openPatterns={() => setView("patterns")} />}
    {view === "patterns" && <AlgorithmPatternResults key={set} {...resultProps} />}
    {view === "timer" && <>
      <section className="algorithm-prompt" aria-label="出題パターン">
        <CasePattern frame={frame.rotation} key={scramble} setup={prompt} sides={cube.sides} set={set} showHarrisBaum={false} />
        <div>
          <div className="algorithm-question">
            <h2>{entry.name}</h2>
            <button type="button" className="text-button" aria-expanded={showAnswer} disabled={locked}
              onClick={() => {
                setShowAnswer(!showAnswer);
                main.current?.querySelector<HTMLElement>(".timer-touch")?.focus({ preventScroll: true });
              }}>
              {showAnswer ? "手順を隠す" : "手順を見る"}
            </button>
          </div>
          {linked&&cube.flash?<p>実機を崩さずに開始</p>:<p translate="no"><ScrambleGuide sensorSequence={sensorSequence} sequence={prompt} practice /></p>}
        </div>
        <button className="icon-button" aria-label="次のパターン" title="次のパターン" disabled={locked}
          onClick={() => changePattern(choosePracticePattern(cases, entry.name, smart ? learning : undefined))}><Shuffle size={18} /></button>
        {showAnswer && <code className="algorithm-answer" translate="no">{entry.variants[0].alg}</code>}
      </section>
      <TimerStage practice={set} target={scramble} key={set} settings={{ ...store.settings, inspection: false }} event="333" enabled={!blocked && !pending && !cooling}
        onPhase={timer.setTimerPhase} onFinish={(ms, penalty, splits) => {
          const result: Solve = { id: crypto.randomUUID(), sessionId: "algorithm-practice", event: "333",
            practice: { algorithm: set, pattern: entry.name }, ms, penalty, splits, scramble, comment: "", createdAt: Date.now() };
          setCooling(true);
          setPending(result);
          changePattern(choosePracticePattern(cases, entry.name, smart ? analyzePractice(cases, [...records, result]) : undefined));
          void save(result).catch(() => {});
        }}
        pending={pending} retry={() => pending ? save(pending) : Promise.resolve()}
        latest={records.at(-1)} solves={records} best={best} patch={timer.patch} remove={timer.removeSolve}
        edit={edit} focus={focus} setFocus={setFocus} />
    </>}
  </main>;
}

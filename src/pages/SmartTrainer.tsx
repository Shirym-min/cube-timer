import { useEffect, useMemo, useRef, useState } from "react";
import { Pin, PinOff } from "lucide-react";
import { configure, cubeState, trackMoves, useCube } from "../lib/smartCube";
import { inFrame, outer, progress, trainerFrames } from "../lib/smartLogic";
import { MoveGuide } from "../components/SmartCube/MoveGuide";
import { CaseRecognition } from "../components/SmartCube/CaseRecognition";
import { CubeButton, CubeSettings, LiveCube } from "../components/SmartCube/SmartCube";
import { ToolPageHeader, type ToolBackLink } from "../components/ToolPageHeader/ToolPageHeader";

export default function SmartTrainer({ crossFace, ...props }: ToolBackLink & { crossFace: string }) {
  const c = useCube();
  return (
    <main id="main-content" tabIndex={-1} className="page-content tool-page">
      <ToolPageHeader {...props} title="スマートトレイナー">
        {c.connected && <CubeButton mode="trainer" />}
      </ToolPageHeader>
      <div className="bt-trainer">
        {c.connected ? (
          <Playground bottom={crossFace ?? "D"} />
        ) : (
          <>
            <h2>キューブを接続してください</h2>
            <p>今の状態からクロス、F2L、最終層の手順を提案します。</p>
            <CubeSettings />
          </>
        )}
      </div>
    </main>
  );
}

const colors: Record<string, [string, string]> = {
  U: ["白", "#fff"],
  D: ["黄", "#ffda12"],
  F: ["緑", "#00b767"],
  B: ["青", "#1563ee"],
  L: ["橙", "#ff8418"],
  R: ["赤", "#ee2534"],
};
type Advice = { name: string; alg: string };
type Snapshot = { alg: string; rotation: string; front: string; advice: Advice[] };

function Playground({ bottom }: { bottom: string }) {
  const { front, gyro, hasGyro, manualRefresh } = useCube();
  const [alg, setAlg] = useState(cubeState().history);
  const [base] = useState(() => cubeState().current.kpuzzle.defaultPattern());
  const options = trainerFrames(base, bottom);
  const selected = options.find((option) => option.front === front) ?? options[0];
  // The sensor pose already includes the rotation from white-up, green-front.
  const tracking = gyro && hasGyro;
  const display = useMemo(
    () => (tracking ? alg : inFrame(base, alg, bottom, selected.rotation)),
    [tracking, base, alg, bottom, selected.rotation],
  );
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [pinned, setPinned] = useState<string>();
  const [note, setNote] = useState("");
  const worker = useRef<Worker | null>(null);
  const id = useRef(0);

  useEffect(() => {
    const w = new Worker(new URL("../lib/smart.worker.ts", import.meta.url), { type: "module" });
    worker.current = w;
    w.onmessage = ({ data }) => {
      if (data.id !== id.current) return;
      setSnapshot({ ...data.request, advice: data.result ?? [] });
      setNote(data.error || (!data.result?.length ? "探索時間内に候補が見つかりませんでした。" : ""));
    };
    w.onerror = () => setNote("解析機能を読み込めませんでした。");
    const off = trackMoves(() => setAlg(cubeState().history));
    return () => {
      off();
      w.terminate();
    };
  }, []);

  const guides = useMemo(() => {
    if (!snapshot) return [];
    const start = base.applyAlg(snapshot.alg);
    return snapshot.advice.map((item) => ({
      ...item,
      check: progress(start, outer(base, snapshot.rotation + " " + item.alg)),
    }));
  }, [snapshot, base]);
  const rows = guides.map((item) => ({ ...item, step: item.check(cubeState().current) }));
  const following = rows.some(({ step }) => step && !step.done);
  const sameFrame = snapshot?.rotation === selected.rotation;
  const keep = sameFrame && (snapshot?.alg === alg || following);
  function refresh() {
    worker.current?.postMessage({ alg, face: bottom, ...selected, id: ++id.current });
    setNote("手順を探索中…");
  }
  useEffect(() => {
    if (manualRefresh || pinned) return;
    if (keep) return;
    setSnapshot(undefined);
    const timeout = setTimeout(refresh, 110);
    return () => {
      id.current++;
      clearTimeout(timeout);
    };
  }, [alg, bottom, selected.rotation, keep, manualRefresh, pinned]);

  return (
    <>
      <div className="bt-row">
        <span>クロス　{colors[bottom][0]}を下</span>
        <select
          aria-label="手順の更新方法"
          value={manualRefresh ? "manual" : "live"}
          onChange={(event) => {
            id.current++;
            setNote("");
            configure({ manualRefresh: event.target.value === "manual" });
          }}
        >
          <option value="live">リアルタイム</option>
          <option value="manual">更新ボタン</option>
        </select>
        {manualRefresh && (
          <button className="primary" disabled={!!pinned} onClick={refresh}>
            更新
          </button>
        )}
      </div>
      <div className="bt-row bt-front" role="group" aria-label="手前の色">
        <span>手前</span>
        {options.map(({ front: face }) => (
          <button
            key={face}
            aria-pressed={face === selected.front}
            onClick={() => configure({ front: face })}
          >
            <i style={{ backgroundColor: colors[face][1] }} />
            {colors[face][0]}
          </button>
        ))}
      </div>
      <LiveCube alg={display} frame={tracking ? undefined : selected.rotation} gyro={tracking} />
      <div className="bt-suggestions" aria-live="polite">
        {note && <p>{note}</p>}
        {manualRefresh && !snapshot && !note && <p>手順を表示するには「更新」を押してください。</p>}
        {(manualRefresh || pinned) && snapshot && !sameFrame && (
          <p>表示中の手順は{colors[snapshot.front][0]}を手前にした向きです。</p>
        )}
        {rows
          .filter((row) => !pinned || row.name === pinned)
          .map(({ name, alg: moves, step }) => (
            <div className="bt-card" key={name}>
              {moves ? (
                <button
                  type="button"
                  className="bt-pin"
                  aria-pressed={pinned === name}
                  aria-label={name + (pinned ? " の固定を解除" : " を固定")}
                  onClick={() => {
                    id.current++;
                    setNote("");
                    setPinned(pinned ? undefined : name);
                  }}
                >
                  <span>
                    {pinned ? <PinOff size={15} /> : <Pin size={15} />}
                    {pinned ? "固定を解除" : "固定"}
                  </span>
                  <strong>{name}</strong>
                  <code>
                    <MoveGuide sequence={moves} index={step?.index ?? -1} />
                  </code>
                </button>
              ) : (
                <strong>{name}</strong>
              )}
              {snapshot && <CaseRecognition name={name} setup={snapshot.alg + " " + snapshot.rotation} />}
            </div>
          ))}
      </div>
    </>
  );
}

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { ToolPageHeader, type ToolBackLink } from "../ToolPageHeader/ToolPageHeader";
import { RotateCcw, Shuffle } from "lucide-react";
import { randomScrambleForEvent } from "cubing/scramble";
import { createCubeRenderer, type CubeRenderer } from "../../lib/cubeRenderer";
import { cubeKeyRows, keyboardCubeMove, viewedCubeMove, pickCubeFace, swipeCubeMove, type CubeHit } from "../../lib/virtualCube";
import "./VirtualCube.css";

type Gesture = {
  id: number;
  x: number;
  y: number;
  hit?: CubeHit;
  roll: boolean;
};

const initialView = { latitude: 35, longitude: 30 };
// Keep R/R′ on the right and L/L′ on the left, including their wide turns.
const pads = [
  [
    "L", "L'", "U'", "F'", "D", "D'", "B", "B'",
    "Lw", "Lw'", "Uw'", "Fw'", "Dw", "Dw'", "Bw", "Bw'",
    "M'", "E", "S'", "x'", "y'", "z'",
  ],
  [
    "U", "R", "R'", "F", "D", "D'", "B", "B'",
    "Uw", "Rw", "Rw'", "Fw", "Dw", "Dw'", "Bw", "Bw'",
    "M", "E'", "S", "x", "y", "z",
  ],
];


export function VirtualCube({ backURL, onBack }: ToolBackLink) {
  const host = useRef<HTMLDivElement>(null);
  const controls = useRef<CubeRenderer>(null);
  const gesture = useRef<Gesture>(null);
  const wide = useRef({ left: false, right: false });
  const [wideLayers, setWideLayers] = useState(wide.current);
  const [ready, setReady] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [scramble, setScramble] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!host.current) return;
    try {
      const cube = createCubeRenderer(host.current);
      cube.setView(initialView.latitude, initialView.longitude);
      controls.current = cube;
      setReady(true);
      return () => {
        controls.current = null;
        gesture.current = null;
        cube.dispose();
      };
    } catch {
      setError("3D キューブを読み込めませんでした。");
    }
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!controls.current || generating || event.defaultPrevented || event.repeat || event.isComposing ||
          event.ctrlKey || event.altKey || event.metaKey || event.shiftKey ||
          document.querySelector("dialog[open], :popover-open")) return;
      if (event.target instanceof HTMLElement &&
          (event.target.isContentEditable || event.target.closest("input, textarea, select") ||
           (event.code === "Space" && event.target.closest("button, summary")))) return;

      const { left, right } = wide.current;
      const move = keyboardCubeMove(event.code, left, right);
      if (move) {
        event.preventDefault();
        controls.current.turn(viewedCubeMove(move, controls.current.camera));
        return;
      }
      switch (event.code) {
        case "Digit3": wide.current = { left: false, right }; break;
        case "Digit4": wide.current = { left: true, right }; break;
        case "Digit7": wide.current = { left, right: true }; break;
        case "Digit8": wide.current = { left, right: false }; break;
        case "Space": wide.current = { left: false, right: false }; break;
        default: return;
      }
      event.preventDefault();
      setWideLayers(wide.current);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [generating]);

  async function scrambleCube() {
    if (!controls.current || generating) return;
    const cube = controls.current;
    setGenerating(true);
    setError("");
    try {
      const sequence = (await randomScrambleForEvent("333")).toString();
      if (controls.current !== cube) return;
      cube.setPosition(sequence);
      setScramble(sequence);
    } catch {
      if (controls.current === cube) setError("スクランブルを作成できませんでした。");
    } finally {
      if (controls.current === cube) setGenerating(false);
    }
  }

  function startSwipe(event: PointerEvent<HTMLDivElement>) {
    const cube = controls.current;
    if (!cube || generating || !event.isPrimary || event.button !== 0) return;
    const point = { x: event.clientX, y: event.clientY };
    const bounds = cube.canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const hit = event.shiftKey || event.altKey ? undefined : pickCubeFace(cube.camera, bounds, point);
    gesture.current = { id: event.pointerId, ...point, hit, roll:event.altKey };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function changeView(event: PointerEvent<HTMLDivElement>) {
    const drag = gesture.current;
    const cube = controls.current;
    if (!drag || drag.id !== event.pointerId || drag.hit || !cube) return;
    const dx=(event.clientX-drag.x)*0.45;
    if(drag.roll) cube.rotateView(0,0,dx);
    else cube.rotateView(dx,(event.clientY-drag.y)*0.45);
    drag.x=event.clientX;
    drag.y=event.clientY;
  }

  function finishSwipe(event: PointerEvent<HTMLDivElement>) {
    const drag = gesture.current;
    if (!drag || drag.id !== event.pointerId) return;
    gesture.current = null;
    const cube = controls.current;
    if (!cube || !drag.hit || generating) return;
    const move = swipeCubeMove(cube.camera, cube.canvas.getBoundingClientRect(), drag.hit, drag,
      { x: event.clientX, y: event.clientY });
    if (move) cube.turn(move);
  }

  const disabled = !ready || generating;
  return (
    <main className="page-content tool-page virtual-cube-page" id="main-content" tabIndex={-1}>
      <ToolPageHeader title="バーチャルキューブ" backURL={backURL} onBack={onBack}>
        <button type="button" disabled={disabled} onClick={() => void scrambleCube()}>
          <Shuffle size={16} aria-hidden="true" />{generating ? "生成中…" : "スクランブル"}
        </button>
        <button type="button" disabled={disabled} onClick={() => {
          controls.current?.setPosition("");
          setScramble("");
          setError("");
        }}>
          <RotateCcw size={16} aria-hidden="true" />リセット
        </button>
      </ToolPageHeader>
      <div className="virtual-cube-tool">
        {scramble && <p className="virtual-cube-scramble"><code translate="no">{scramble}</code></p>}
        {error && <p role="alert">{error}</p>}
        <div className="virtual-cube-board">
          <div className="virtual-cube-stage">
            <div ref={host} className="virtual-cube-player" role="group" tabIndex={0} aria-label="操作できる3Dキューブ"
              title="Shiftを押しながらドラッグで視点を回転、Altで傾き調整、ダブルクリックで視点を戻す"
              onDoubleClick={()=>controls.current?.setView(initialView.latitude,initialView.longitude)}
              onPointerDown={startSwipe} onPointerMove={changeView} onPointerUp={finishSwipe}
              onLostPointerCapture={() => { gesture.current = null; }} />
            {!ready && !error && <p className="virtual-cube-loading" role="status">読み込み中…</p>}
          </div>
          {pads.map((moves, index) => (
            <div key={moves[0]} className={`virtual-cube-pad ${index === 0 ? "pad-left" : "pad-right"}`}
              role="group" aria-label={index === 0 ? "左手の回転ボタン" : "右手の回転ボタン"}>
              {moves.map((move, moveIndex) => (
                <button key={move} type="button" disabled={disabled}
                  className={moveIndex < 4 ? "virtual-cube-primary-turn" : undefined}
                  onClick={() => controls.current?.turn(viewedCubeMove(move, controls.current.camera))}>
                  {move.replace("'", "′")}
                </button>
              ))}
            </div>
          ))}
        </div>
        <p className="virtual-cube-gesture muted">ステッカーをスワイプすると層が回ります。背景をドラッグすると視点が変わり、キーとボタンもその向きに対応します。</p>
        <details className="virtual-cube-keyboard">
          <summary>csTimer のキー配置</summary>
          <p className="muted">3 / 4 で左手側、7 / 8 で右手側の回転幅を変更し、Space で戻します。</p>
          <p className="muted">回転幅　左 {wideLayers.left ? 2 : 1} 層／右 {wideLayers.right ? 2 : 1} 層</p>
          <dl>
            {cubeKeyRows.map(([move, first, second]) => (
              <div key={move}><dt>{move}</dt><dd>{first} / {second}</dd></div>
            ))}
          </dl>
        </details>
      </div>
    </main>
  );
}

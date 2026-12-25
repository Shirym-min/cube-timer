import { useLayoutEffect, useRef, useState } from "react";
import { createCubeRenderer, type CubeRenderer, type ReplayFrame } from "../../lib/cubeRenderer";
import { trackPose } from "../../lib/smartCube";

export type CubeViewProps = {
  alg: string;
  gyro?: boolean;
  replay?: ReplayFrame;
  frame?: string;
  highlight?: number[];
};

export default function CubeView({ alg, gyro, replay, highlight, frame }: CubeViewProps) {
  const host = useRef<HTMLDivElement>(null);
  const renderer = useRef<CubeRenderer | null>(null);
  const previous = useRef<string | undefined>(undefined);
  const isReplay = !!replay;
  const [failed, setFailed] = useState(false);
  useLayoutEffect(() => {
    if (!host.current) return;
    try {
      const cube = createCubeRenderer(host.current, highlight, frame);
      renderer.current = cube;
      if (view.current.saved) {
        cube.camera.quaternion.copy(view.current.saved);
        cube.rotateView(0, 0);
      }
      return () => {
        view.current.saved = cube.camera.quaternion.clone();
        cube.dispose();
        renderer.current = null;
        previous.current = undefined;
      };
    } catch {
      setFailed(true);
    }
  }, [highlight, frame]);
  useLayoutEffect(() => {
    const cube = renderer.current;
    if (!cube) return;
    try {
      if (replay) {
        cube.replay(alg, replay);
        return;
      }
      const last = previous.current;
      if (last === alg) return;
      const prefix = last ? last + " " : "";
      if (last !== undefined && alg && alg.startsWith(prefix)) cube.turn(alg.slice(prefix.length));
      else {
        const angle = cube.setPosition(alg);
        if (angle !== undefined) view.current.initialLongitude = angle;
      }
      previous.current = alg;
    } catch {
      setFailed(true);
    }
  }, [alg, replay, highlight, frame]);
  useLayoutEffect(() => {
    const cube = renderer.current;
    if (!cube) return;
    if (gyro) return trackPose(cube.setPose);
    if (!isReplay) cube.setPose();
  }, [gyro, isReplay, highlight, frame]);
  const view = useRef({
    x: 0,
    y: 0,
    initialLongitude: 30,
    saved: undefined as CubeRenderer["camera"]["quaternion"] | undefined,
  });
  function resetView() {
    renderer.current?.setView(28, view.current.initialLongitude);
  }
  if (!failed)
    return (
      <div
        ref={host}
        className={highlight ? "bt-view bt-pair" : "bt-view"}
        role="group"
        tabIndex={0}
        aria-label={
          (highlight ? "F2Lのペア" : "3Dキューブ") +
          "。ドラッグまたは矢印キーで回転。ダブルクリックまたはHomeキーで視点を戻す"
        }
        title="ドラッグで回転、Shiftを押しながらドラッグで傾き調整、ダブルクリックで視点を戻す"
        onDoubleClick={resetView}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          view.current.x = e.clientX;
          view.current.y = e.clientY;
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const dx = e.clientX - view.current.x;
          if (e.shiftKey) renderer.current?.rotateView(0, 0, dx);
          else renderer.current?.rotateView(dx, e.clientY - view.current.y);
          view.current.x = e.clientX;
          view.current.y = e.clientY;
        }}
        onKeyDown={(e) => {
          if (e.key === "Home") {
            e.preventDefault();
            resetView();
            return;
          }
          if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
          e.preventDefault();
          renderer.current?.rotateView(
            e.key === "ArrowLeft" ? -45 : e.key === "ArrowRight" ? 45 : 0,
            e.key === "ArrowUp" ? 30 : e.key === "ArrowDown" ? -30 : 0,
          );
        }}
      />
    );
  return <p role="alert">3D キューブを読み込めませんでした。</p>;
}

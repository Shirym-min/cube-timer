import { useEffect, useState } from "react";
import { cubeState, trackMoves, useCube } from "../../lib/smartCube";
import { progress } from "../../lib/smartLogic";
import "./SmartCube.css";

export function MoveGuide({ sequence, index }: { sequence: string; index: number }) {
  return (
    <span translate="no" className="bt-guide">
      {sequence.split(" ").map((move, i) => (
        <span key={i}>
          {i > 0 && " "}
          <span className={i < index ? "bt-done" : undefined} aria-current={i === index ? "step" : undefined}>
            {move}
          </span>
        </span>
      ))}
    </span>
  );
}

export function ScrambleGuide({ sequence, sensorSequence = sequence, practice = false }: { sequence: string; sensorSequence?: string; practice?: boolean }) {
  const cube = useCube();
  const active = cube.connected && (practice ? cube.practice && !cube.flash : cube.timer);
  const [index, setIndex] = useState(-1);
  useEffect(() => {
    if (!active || !sequence) return;
    const check = progress(cubeState().current.kpuzzle.defaultPattern(), sensorSequence);
    function sync() {
      const step = check(cubeState().current);
      setIndex(step ? step.index : -1);
    }
    sync();
    return trackMoves(sync);
  }, [active, sequence, sensorSequence]);
  return active && index >= 0 ? <MoveGuide sequence={sequence} index={index} /> : <>{sequence}</>;
}

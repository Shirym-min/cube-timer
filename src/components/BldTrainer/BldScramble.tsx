import { useEffect, useState } from "react";
import { Check, Undo2 } from "lucide-react";
import { cubeState, trackMoves, useCube } from "../../lib/smartCube";
import { progress } from "../../lib/smartLogic";
import { MoveGuide } from "../SmartCube/MoveGuide";

export function BldScramble({ sequence }: { sequence: string }) {
  const c = useCube();
  const enabled = c.connected && c.bld;
  const [guide, setGuide] = useState({ index: -1, hint: "", wrong: false, done: false });
  useEffect(() => {
    if (!enabled) return;
    const base = cubeState().current.kpuzzle.defaultPattern();
    const check = progress(base, sequence);
    let last = -1;
    const undo: string[] = [];
    function sync(move?: string) {
      const step = check(cubeState().current);
      if (step) {
        last = step.index;
        undo.length = 0;
        setGuide({
          index: last,
          hint: step.done ? "スクランブル一致" : "次の手　" + step.next,
          wrong: false,
          done: step.done,
        });
      } else {
        if (move && last !== -1) {
          if (undo.at(-1) === move) undo.pop();
          else undo.push(move.endsWith("2") ? move : move.endsWith("'") ? move[0] : move + "'");
        } else {
          last = -1;
          undo.length = 0;
        }
        setGuide({
          index: last,
          hint: undo.length ? "戻す　" + undo.at(-1) : "実機を6面完成に戻してください",
          wrong: true,
          done: false,
        });
      }
    }
    sync();
    return trackMoves((t) => sync(t?.move));
  }, [enabled, sequence]);
  const total = sequence.split(" ").length;
  return (
    <div className="bld-sequence">
      <div className="bld-mono" translate="no">
        {enabled ? <MoveGuide sequence={sequence} index={guide.index} /> : sequence}
      </div>
      {enabled && (
        <div className="bld-progress" data-wrong={guide.wrong} role="status">
          {guide.wrong ? <Undo2 size={16} /> : guide.done ? <Check size={16} /> : null}
          <strong>{guide.hint}</strong>
          <progress value={Math.max(0, guide.index)} max={total} />
          <span>
            {Math.max(0, guide.index)} / {total}
          </span>
        </div>
      )}
    </div>
  );
}

import { SkipForward } from "lucide-react";
import { useMemo } from "react";
import type { analyze } from "../../lib/smartAnalysis";
import type { Trace } from "../../lib/smartLogic";
import { stageColors } from "./AnalysisSheet";

type Stages = Awaited<ReturnType<typeof analyze>>["stages"];
const phases = [
  { name: "Cross", from: 0, to: 1 },
  { name: "F2L", from: 1, to: 5 },
  { name: "OLL", from: 5, to: 6 },
  { name: "PLL", from: 6, to: 7 },
];
const seconds = (ms: number) => (ms / 1000).toFixed(2);

export function SolveTimeline({ stages, moves, time, jump }: {
  stages: Stages;
  moves: Trace["moves"];
  time: number;
  jump: (ms: number) => void;
}) {
  const duration = moves.at(-1)!.ms;
  const { groups, segments, longest } = useMemo(() => {
    const groups = phases.map(({ name, from, to }) => {
      const parts = stages.slice(from, to);
      const ms = parts.reduce((total, part) => total + part.ms, 0);
      return { name, ms, at: parts[0].at, color: stageColors[from], skipped: parts.every(s => s.start === s.end) };
    });
    let longest = { name: "", at: 0, ms: 0 };
    const segments = stages.map((stage, index) => {
      const stops: string[] = [];
      for (let i = stage.start; i < stage.end; i++) {
        const start = moves[i - 1]?.ms ?? 0;
        const gap = moves[i].ms - start;
        if (gap < 300) continue;
        if (gap > longest.ms) longest = { name: stage.name, at: start, ms: gap };
        const left = ((start - stage.at) / stage.ms) * 100;
        const right = ((moves[i].ms - stage.at) / stage.ms) * 100;
        stops.push(`transparent ${left}%, #0006 ${left}% ${right}%, transparent ${right}%`);
      }
      return {
        ...stage, color: stageColors[index],
        shading: stops.length ? `linear-gradient(to right, ${stops.join(", ")})` : undefined,
      };
    });
    return { groups, segments, longest };
  }, [stages, moves]);
  if (!duration) return null;
  const columns = groups.map(group => `minmax(min(25%, 74px), ${group.ms}fr)`).join(" ");
  return (
    <section className="bt-timeline" aria-label="CFOPの工程別タイム">
      <div className="bt-phase-grid" style={{ gridTemplateColumns: columns }}>
        {groups.map(({ name, ms, at, color, skipped }) => (
          <button type="button" key={name} disabled={!ms} onClick={() => jump(at)}
            aria-label={skipped ? name + " スキップ" : name + " " + seconds(ms) + "秒、" + Math.round(ms / duration * 100) + "%。再生位置を移動"}
            aria-current={time >= at && time < at + ms ? "step" : undefined}>
            <strong>{skipped ? "—" : seconds(ms)}</strong>
            <span><i className="bt-dot" style={{ background: color }} />{name}</span>
            <small>{skipped ? "スキップ" : Math.round(ms / duration * 100) + "%"}</small>
          </button>
        ))}
      </div>
      <div className="bt-track">
        {segments.map(s => s.ms > 0 && (
          <button key={s.name} type="button" style={{ width: s.ms / duration * 100 + "%" }}
            title={s.name + " " + seconds(s.ms) + "秒"} aria-label={s.name + "を再生位置に設定"}
            onClick={() => jump(s.at)}>
            <span style={{ backgroundColor: s.color, backgroundImage: s.shading }} />
          </button>
        ))}
        {time > 0 && <i style={{ left: Math.min(100, time / duration * 100) + "%" }} />}
      </div>
      <div className="bt-track-note">
        <span>単位は秒{longest.ms > 0 && " · 濃い部分は0.30秒以上の停止"}</span>
        {longest.ms > 0 && (
          <button type="button" className="text-button" title="最長の停止に移動" onClick={() => jump(longest.at)}>
            最長の停止　{longest.name} で {seconds(longest.ms)}秒 <SkipForward size={15}/>
          </button>
        )}
      </div>
    </section>
  );
}

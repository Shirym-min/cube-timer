import { Play, ChevronDown, ChevronUp } from "lucide-react";
import { Fragment, useState } from "react";
import { StagePicture } from "../SmartCube/CaseRecognition";
import { stageColors } from "../SmartCube/AnalysisSheet";
import type { analyze } from "../../lib/smartAnalysis";
import { faceNames } from "../../lib/smartLogic";
import "./SolveStages.css";

type Analysis = Awaited<ReturnType<typeof analyze>>;
const sec = (ms: number) => (ms / 1000).toFixed(2);
export function SolveStages({
  value,
  active,
  jump,
  replay,
}: {
  value: Analysis;
  active?: string;
  jump: (ms: number) => void;
  replay: (ms: number) => void;
}) {
  const [open, setOpen] = useState<string[]>([]);
  return (
    <div className="solve-stages">
      <div className="stage-line stage-head">
        {["工程", "時間", "手数", "TPS", "初動", "停止"].map((h) => (
          <span key={h}>{h}</span>
        ))}
      </div>
      {value.stages.map((s, k) => {
        const d = value.details[k];
        const notation = value.notation.slice(s.start, s.end);
        const orientation = notation[0]?.orientation;
        const expanded = open.includes(s.name);
        const short = d.shorter ?? (s.match && s.match.alg.split(" ").length < s.stm ? s.match : undefined);
        const options: { name: string; alg: string; count: number }[] = [];
        function add(name: string, alg: string) {
          if (!alg || alg === s.turns.join(" ") || options.some((o) => o.alg === alg)) return;
          options.push({ name, alg, count: alg.split(" ").length });
        }
        if (d.compact && d.compact.split(" ").length < s.stm) add("同じ結果", d.compact);
        if (short) add(k === 0 ? "最短クロス" : k < 5 ? "同じペア" : "短縮案", short.alg);
        for (const alt of d.alternatives) add(alt.name, alt.alg);
        if (s.match && !short && s.match.alg !== d.compact) add("別手順", s.match.alg);
        const saved = Math.max(0, ...options.map((o) => s.stm - o.count));
        const scale = Math.max(s.stm, ...options.map((o) => o.count));
        return (
          <section key={s.name}>
            <div className={"stage-line" + (active === s.name ? " bt-active" : "")}>
              <button className="text-button bt-step" onClick={() => jump(s.at)}>
                <i className="bt-dot" style={{ backgroundColor: stageColors[k] }} />
                {s.name}
              </button>
              <strong>{sec(s.ms)}</strong>
              <span>{s.stm}</span>
              <span>{s.ms ? ((s.stm * 1000) / s.ms).toFixed(2) : "—"}</span>
              <span>{sec(s.recognition)}</span>
              <span>{sec(s.pause)}</span>
              <button
                className="stage-toggle"
                aria-label={s.name + " の詳細"} title={s.name + " の詳細"}
                aria-expanded={expanded}
                onClick={() => setOpen(expanded ? open.filter((n) => n !== s.name) : [...open, s.name])}
              >
                {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </button>
              <small>
                {s.label || "追加の手順なし"}
                {d.detected && " · " + d.detected.name + " 相当"}
                {saved > 0 && <b className="stage-saving">−{saved}手</b>}
              </small>
            </div>
            {expanded && (
              <div className="bt-card stage-body">
                {s.turns.length ? (
                  <>
                    <StagePicture stage={s} detail={d} face={value.face}>
                      <div className="stage-summary">
                        <strong>{d.pairName ?? (k === 0 ? "Cross" : s.label)}</strong>
                        <div className="stage-stats">
                          <span>
                            実行 <b>{sec(s.ms - s.recognition)}秒</b>
                          </span>
                          <span>
                            QTM <b>{s.qtm}</b>
                          </span>
                          {value.rotations && (
                            <span>
                              持ち替え推定 <b>{value.rotations[k]}回</b>
                            </span>
                          )}
                        </div>
                        <button className="icon-button" aria-label="ここから再生" title="ここから再生" onClick={() => replay(s.at)}>
                          <Play size={14} fill="currentColor" />
                        </button>
                      </div>
                    </StagePicture>
                    <div className="stage-compare">
                      <div className="stage-count">
                        <strong>実測</strong>
                        <i>
                          <span style={{ width: (s.stm / scale) * 100 + "%", background: stageColors[k] }} />
                        </i>
                        <b>{s.stm}手</b>
                      </div>
                      <code translate="no">
                        {notation.map(({ before, turn }, i) => turn && (
                          <Fragment key={i}>
                            {before.map((rotation, j) => (
                              <b className="stage-rotation" key={j}>
                                {rotation}{" "}
                              </b>
                            ))}
                            {d.skipped.includes(i) ? <del>{turn} </del> : turn + " "}
                          </Fragment>
                        ))}
                      </code>
                    </div>
                    {d.slices.length > 0 && (
                      <p>
                        中層回転の推定　
                        {d.slices
                          .map((t) => t.move + "（" + (t.from + 1) + "〜" + (t.to + 1) + "回転目）")
                          .join("、")}
                      </p>
                    )}
                    {options.map((o) => (
                      <div className="stage-compare" key={o.alg}>
                        <div className="stage-count">
                          <strong>{o.name}</strong>
                          <i>
                            <span style={{ width: (o.count / scale) * 100 + "%" }} />
                          </i>
                          <b>{o.count}手</b>
                          {o.count < s.stm && <b className="stage-saving">−{s.stm - o.count}手</b>}
                        </div>
                        <code translate="no">{o.alg}</code>
                      </div>
                    ))}
                    <details className="stage-note">
                      <summary>手順の向き</summary>
                      <small>実測開始時　上面 {faceNames[orientation[0]]}・手前 {faceNames[orientation[2]]}</small>
                      {options.length > 0 && <small>候補　クロス面が下</small>}
                    </details>
                  </>
                ) : (
                  <small>追加の手順なし</small>
                )}
              </div>
            )}
          </section>
        );
      })}
      <details className="stage-note">
        <summary>計測指標と工程の判定</summary>
        <small>
          時間は秒、手数はSTMです。初動は前工程の終了から最初の回転までの時間で、0.30秒以上なら停止にも含めます。工程は最初に完成したクロスを基準に推定しています。
        </small>
      </details>
    </div>
  );
}

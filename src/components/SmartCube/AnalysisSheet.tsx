import type { analyze } from "../../lib/smartAnalysis";
import type { RecallFaces } from "../../lib/recallFaces";
export const stageColors = ["#9966c7", "#6362ba", "#7876cc", "#6362ba", "#7876cc", "#338dd0", "#29a38a"];
type Analysis = Awaited<ReturnType<typeof analyze>>;
const seconds = (ms: number) => (Math.round(ms / 10) / 100).toFixed(2);
const palette: Record<string, string> = {
  white: "#ffffff",
  limegreen: "#28bd7a",
  red: "#f04d43",
  yellow: "#ffdb42",
  orange: "#ff902c",
  "#26f": "#3979ec",
};
function Cube({ faces }: { faces: RecallFaces }) {
  return (
    <g stroke="#1b2842" strokeWidth="1.8" strokeLinejoin="round">
      {(["U", "F", "R"] as const).map((face, i) => (
        <g
          key={face}
          transform={
            ["matrix(1 .46 -1 .46 54 0)", "matrix(1 .46 0 1 0 24.84)", "matrix(1 -.46 0 1 54 49.68)"][i]
          }
        >
          <rect width="54" height="54" rx="3" fill="#1b2842" />
          {faces[face].map((color, k) => (
            <rect
              key={k}
              x={(k % 3) * 18}
              y={Math.floor(k / 3) * 18}
              width="18"
              height="18"
              rx="3"
              fill={palette[color] ?? color}
            />
          ))}
        </g>
      ))}
    </g>
  );
}
export function AnalysisSheet({
  analysis,
  faces,
  mobile = false,
  sample = false,
}: {
  analysis: Analysis;
  faces: RecallFaces;
  mobile?: boolean;
  sample?: boolean;
}) {
  const { stages, details } = analysis;
  const w = mobile ? 390 : 720,
    pad = mobile ? 18 : 30,
    inner = w - pad * 2;
  const ms = stages.reduce((n, s) => n + s.ms, 0);
  const total = stages.reduce((n, s) => n + s.stm, 0);
  const pause = stages.reduce((n, s) => n + s.pause, 0);
  const row = mobile ? 78 : 62;
  const y = mobile ? 251 : 249;
  const loss = details.findIndex((d) => d.loops.length > 0);
  const alt = details.findIndex((d) => !!d.shorter);
  const focus = loss >= 0 ? loss : alt;
  const bottom = y + 7 * row;
  const height = bottom + (focus >= 0 ? 126 : 32);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={"0 0 " + w + " " + height}
      width={w}
      height={height}
      role="img"
      aria-label="ソルブ分析シート"
      fontFamily="system-ui, Hiragino Sans, sans-serif"
      fill="#202b40"
      fontSize="13"
    >
      <rect width={w} height={height} fill="#fff" rx="16" />
      <g transform={"translate(" + pad + " 0)"}>
        <text y="32" fontSize="12" fill="#2459e0" fontWeight="700" letterSpacing="1.2">
          SPLIT　/　3×3×3
        </text>
        <text y="65" fontSize="21" fontWeight="700">
          ソルブ分析{sample ? "  ·  サンプル" : ""}
        </text>
        <text y="115" fontWeight="700" fontSize="44" letterSpacing="-1.6">
          {(ms / 1000).toFixed(3)}
        </text>
        <text y="112" x={String((ms / 1000).toFixed(3)).length * 23 + 8} fontSize="16">
          秒
        </text>
        <g
          transform={
            "translate(" + (inner - (mobile ? 86 : 125)) + " 26) scale(" + (mobile ? 0.77 : 1.06) + ")"
          }
        >
          <Cube faces={faces} />
        </g>
        {[
          [total + " 手", "STM"],
          [ms ? ((1000 * total) / ms).toFixed(2) : "—", "TPS"],
          [seconds(pause) + " 秒", "停止"],
          [seconds(stages.slice(1, 5).reduce((n, s) => n + s.ms, 0)) + " 秒", "F2L"],
        ].map(([v, k], i) => (
          <g key={k} transform={"translate(" + (inner * i) / 4 + " 136)"}>
            <text fontSize="11" fill="#65718a">
              {k}
            </text>
            <text y="23" fontWeight="650" fontSize="16">
              {v}
            </text>
          </g>
        ))}
        {stages.map(
          (s, i) =>
            s.ms > 0 && (
              <rect
                key={s.name}
                y="179"
                height="12"
                rx="2"
                x={(s.at * inner) / ms}
                width={Math.max(1, (s.ms * inner) / ms - 2)}
                fill={stageColors[i]}
              />
            ),
        )}
        <text y="221" fill="#65718a" fontSize="12">
          工程・手順
        </text>
        {["秒", "手数", "TPS", "停止"].map((v, i) => (
          <text
            key={v}
            x={inner - (3 - i) * (mobile ? 49 : 72)}
            y="221"
            fill="#65718a"
            fontSize="12"
            textAnchor="end"
          >
            {v}
          </text>
        ))}
        {stages.map((s, i) => {
          const d = details[i];
          const notation = analysis.notation.slice(s.start, s.end);
          const line = notation.map((t) => t.text).filter(Boolean).join(" ") || "—";
          const limit = mobile ? 40 : 74;
          const stride = (mobile ? 12 : 13) * 0.602;
          const baseline = mobile ? 46 : 30;
          return (
            <g key={s.name} transform={"translate(0 " + (y + i * row) + ")"}>
              <path d={"M0 -15H" + inner} stroke="#e6eaf1" />
              <circle cx="5" cy="2" r="4.5" fill={stageColors[i]} />
              <text x="16" y="7" fontWeight="700">
                {s.name}
              </text>
              <text x={mobile ? 16 : 84} y={mobile ? 24 : 7} fill="#65718a" fontSize="11">
                {s.label}
              </text>
              {[seconds(s.ms), s.stm, s.ms ? ((1000 * s.stm) / s.ms).toFixed(2) : "—", seconds(s.pause)].map(
                (v, j) => (
                  <text
                    key={j}
                    x={inner - (3 - j) * (mobile ? 49 : 72)}
                    y="7"
                    textAnchor="end"
                    fontWeight={j === 0 ? "650" : "400"}
                  >
                    {v}
                  </text>
                ),
              )}
              <text
                x="16"
                y={baseline}
                fontFamily="Menlo,monospace"
                fontSize={mobile ? 12 : 13}
                fill="#425370"
              >
                {line.length > limit ? line.slice(0, limit - 1) + "…" : line}
              </text>
              {line.length <= limit &&
                d.skipped.map((index) => {
                  const item = notation[index];
                  const x =
                    16 +
                    stride *
                      (notation.slice(0, index).reduce((n, t) => n + (t.text ? t.text.length + 1 : 0), 0) +
                        item.text.length -
                        item.turn.length);
                  const width = stride * item.turn.length;
                  return (
                    <path
                      key={index}
                      d={"M" + x + " " + (baseline - 4) + "h" + width}
                      stroke="#d44b1f"
                      strokeWidth="2"
                    />
                  );
                })}
            </g>
          );
        })}
        {focus >= 0 && (
          <g transform={"translate(0 " + (bottom - 5) + ")"}>
            <rect width={inner} height="90" rx="10" fill="#eef4ff" />
            <text x="15" y="24" fontWeight="700" fill="#2459e0">
              {stages[focus].name}　{loss >= 0 ? "相殺した回転" : "短縮候補"}
            </text>
            <text x="15" y="46">
              {loss >= 0
                ? details[focus].skipped.length + "回転を省いても同じ状態になります。"
                : details[focus].shorter?.name}
            </text>
            <text x="15" y="70" fontFamily="Menlo,monospace">
              {(
                (loss >= 0 ? details[focus].compact : details[focus].shorter?.alg) || "追加の回転なし"
              ).replace(mobile ? /^(.{38}).+/ : /^(.{71}).+/, "$1…")}
            </text>
          </g>
        )}
        <text y={height - 14} fontSize="11" fill="#65718a">
          クロス面 {analysis.face}　·　停止は0.30秒以上の回転間隔
        </text>
      </g>
    </svg>
  );
}

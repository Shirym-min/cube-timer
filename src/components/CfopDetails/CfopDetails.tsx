import { Play, RotateCcw, Save, Target, X } from "lucide-react";
import { useEffect, useRef, useMemo, useState, useSyncExternalStore } from "react";
import type { Sample } from "../../lib/smartAnalysis";
import { standardTpsRadius, type CfopProfile, type speedChart } from "../../lib/cfopProfile";
import { stageColors } from "../SmartCube/AnalysisSheet";
import "./CfopDetails.css";

const colors = [stageColors[0], stageColors[1], stageColors[5], stageColors[6]];
const sec = (n: number) => (n / 1000).toFixed(2) + "秒";
const pct = (ratio: number) => (100 * ratio).toFixed(1) + "%";
const tps = (s: CfopProfile["splits"][number]) => s.ms ? (1000 * s.turns / s.ms).toFixed(2) : "—";
type Props = {
  profile: CfopProfile;
  jump?: (ms: number) => void;
  time?: number;
  references?: Sample[];
  review?: (index: number) => void;
};
type Chart = ReturnType<typeof speedChart>;

function useChart(profile: CfopProfile, references: Sample[] | undefined, aligned: boolean, radius: number) {
  const worker = useRef<Worker | null>(null);
  const [chart, setChart] = useState<Chart>();
  const [error, setError] = useState(false);
  const serial = useRef(0);
  useEffect(() => {
    const instance = new Worker(new URL("../../lib/smart.worker.ts", import.meta.url), { type: "module" });
    worker.current = instance;
    serial.current = 0;
    instance.onmessage = ({ data }) => {
      if (serial.current !== data.id) return;
      setChart(data.result);
      setError(!!data.error);
    };
    instance.onerror = () => setError(true);
    return () => instance.terminate();
  }, [profile, references]);
  useEffect(() => {
    setChart(undefined);
    setError(false);
    const instance = worker.current!;
    const initial = !serial.current;
    instance.postMessage({ chart: true, id: ++serial.current, aligned, radius,
      ...(initial ? { profile, references } : {}) });
  }, [profile, references, aligned, radius]);
  return { chart, error };
}

// Break the line and band where a skipped stage has no comparable data.
function overlays(samples: Chart["samples"], top: number) {
  const x = (i: number) => (1000 * i / (samples.length - 1)).toFixed(3);
  const point = (i: number, rate: number) => x(i) + "," + (200 - rate * 200 / top).toFixed(2);
  let line = "", band = "";
  const stops = [];
  for (let i = 0; i < samples.length; i++) {
    const { fast, low, high, stopRate } = samples[i];
    if (fast !== null) line += (samples[i-1]?.fast == null ? "M" : "L") + point(i, fast);
    if (high !== null && low !== null) {
      band += (samples[i-1]?.high == null ? "M" : "L") + point(i, high);
      if (samples[i+1]?.high == null) {
        for (let j = i; j >= 0 && samples[j].low !== null; j--) band += "L" + point(j, samples[j].low!);
        band += "Z";
      }
    }
    if (stopRate && samples[i-1]?.stopRate !== stopRate) {
      let end = i + 1;
      while (end < samples.length - 1 && samples[end].stopRate === stopRate) end++;
      stops.push(<rect key={i} x={x(i)} width={+x(end) - +x(i)} height="200"
        fill="#ed9027" opacity={.38 * Math.sqrt(stopRate)}/>);
    }
  }
  return <>
    <g className="cf-stops">{stops}</g>
    <path d={band} fill="#8170d9" opacity=".21"/>
    <path d={line} stroke="#9671e4" strokeWidth="2" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" fill="none"/>
  </>;
}

function SpeedChart({ profile, jump, time, references, review }: Props) {
  const { splits, duration } = profile;
  const [aligned, setAligned] = useState(true);
  const [radius, smooth] = useState(standardTpsRadius);
  const { chart, error } = useChart(profile, references, aligned, radius);
  const { data, peak, top, layers } = useMemo(() => {
    const data = chart?.samples.map(s => s.rate) ?? (aligned ? profile.aligned : profile.linear);
    const max = Math.max(...data);
    const ceiling = chart?.samples.reduce((n,s) => Math.max(n, s.high ?? 0, s.fast ?? 0), max) ?? max;
    const top = Math.max(4, Math.ceil((ceiling + .1) / 4) * 4);
    return { data, peak: data.indexOf(max), top, layers: chart && overlays(chart.samples, top) };
  }, [profile, aligned, chart]);
  const playhead = time == null || !duration ? undefined : Math.min(1, time / duration);
  const [cursor, setCursor] = useState<number>();
  function pointAt(input: HTMLInputElement, x: number) {
    const box = input.getBoundingClientRect();
    setCursor(Math.round(Math.max(0, Math.min(1, (x - box.left) / box.width)) * (data.length - 1)));
  }
  const index = cursor ?? (playhead == null ? peak : Math.round(playhead * (data.length - 1)));
  const sample = chart?.samples[index];
  const fraction = index / (data.length - 1);
  const points = useMemo(() => data.map((rate, i) =>
    (1000 * i / (data.length - 1)).toFixed(2) + "," + (200 - rate * 200 / top).toFixed(2)).join(" "), [data, top]);
  const stop = jump && profile.traces[0].stops?.find(([a,b]) => a <= duration * fraction && duration * fraction < b);
  const phase = splits.find(s => s.start + s.ms > fraction * duration) ?? splits.filter(s => s.ms).at(-1);
  const showStages = aligned || !!jump;
  return <section className="cf-speed">
    <div className="cf-heading">
      <h3>TPSの推移</h3>
      <div role="group" aria-label="TPSの表示方法">
        {["工程別", "連続"].map((label, i) => <button key={label} aria-pressed={aligned === (i === 0)}
          onClick={() => { setAligned(i === 0); setCursor(undefined); }}>{label}</button>)}
      </div>
    </div>
    <div className="cf-series">
      <span><i/>{jump ? "今回" : "平均"}</span>
      {!!chart?.fastCount && <>
        <span><i className="cf-fast"/>上位20%（{chart.fastCount}件）</span>
        <span><i className="cf-band"/>中央50%</span>
      </>}
      <span><i className="cf-stop"/>{jump ? "停止" : "停止率"}</span>
      <label>平滑化<select value={radius} onChange={e => smooth(+e.target.value)}>
        <option value={0}>生データ</option><option value={60}>弱</option>
        <option value={standardTpsRadius}>標準</option><option value={300}>強</option>
      </select></label>
    </div>
    <div className="cf-readout">
      <strong>{cursor === undefined && playhead == null ? "ピーク " : ""}{data[index].toFixed(2)} TPS</strong>
      <span>{showStages && phase?.name} {jump ? sec(duration * fraction) : pct(fraction)}</span>
      {review && sample?.example != null && <button title="この位置の平均速度に近い記録を見る"
        aria-label="この位置の平均速度に近い記録を見る" onClick={() => review(sample.example)}><Play size={17}/></button>}
      {jump && <button title="この位置を再生" aria-label="この位置を再生" onClick={() => { setCursor(undefined); jump(duration * fraction); }}><Play size={17} /></button>}
    </div>
    <div className="cf-comparison">
      {error ? "比較を読み込めませんでした。" : !chart ? "速度を計算中…" : <>
        {chart.count < 2 ? <span>完走記録が2件そろうと比較できます。</span> : <>
          <span>上位 {sample?.fast?.toFixed(2) ?? "—"}</span>
          <span>中央50% {sample?.low == null ? "—" : sample.low.toFixed(2) + "〜" + sample.high!.toFixed(2)} TPS</span>
        </>}
        <span>{jump ? stop ? "停止 " + sec(stop[1] - stop[0]) : "回転中" : "停止率 " + pct(sample?.stopRate ?? 0)}</span>
      </>}
    </div>
    <div className="cf-legend">{splits.map((s,i) => s.ms > 0 &&
      <span key={s.name}><i style={{ background: colors[i] }}/>{s.name}</span>)}</div>
    <div className="cf-plot">
      {[0,1,2,3,4].map(n => <div className="cf-grid" key={n} style={{ bottom: n * 25 + "%" }}>
        <span>{top * n / 4}</span>
      </div>)}
      {splits.map((s, i) => s.ms > 0 && <div key={s.name} className="cf-boundary"
        style={{ left: s.start / duration * 100 + "%", width: s.ms / duration * 100 + "%", borderColor: colors[i] }}>
        <span style={{ borderColor: colors[i] }}>{s.name}</span>
      </div>)}
      <svg viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true">
        {layers}
        <polygon points={"0,200 " + points + " 1000,200"} fill="currentColor" fillOpacity=".12"/>
        <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round"/>
      </svg>
      {playhead != null && <div className="cf-playhead" style={{ left: playhead * 100 + "%" }}/>}
      <div className="cf-guide" style={{left: 100 * fraction + "%"}}>
        <i style={{ bottom: data[index] * 100 / top + "%" }}/>
      </div>
      <input type="range" min={0} max={data.length - 1} value={index} aria-label="TPSを確認する位置"
        aria-valuetext={pct(fraction) + "、" + data[index].toFixed(2) + " TPS"}
        onChange={e => setCursor(+e.target.value)}
        onPointerDown={e => {
          e.preventDefault();
          e.currentTarget.focus({preventScroll: true});
          e.currentTarget.setPointerCapture(e.pointerId);
          pointAt(e.currentTarget, e.clientX);
        }}
        onPointerMove={e => {
          if (e.pointerType === "mouse" || e.currentTarget.hasPointerCapture(e.pointerId))
            pointAt(e.currentTarget, e.clientX);
        }}/>
      </div>
    <div className="cf-axis">{[0,25,50,75,100].map(n =>
      <span key={n} style={{left: n + "%"}}>{jump ? (duration * n / 100000).toFixed(1) + "秒" : n + "%"}</span>)}</div>
    <p className="cf-note">{radius ? (radius * 2 / 1000).toFixed(2) + "秒移動平均" : "1手ごとのTPS"} · 停止判定 0.30秒以上</p>
  </section>;
}

const defaultGoal = [4000, 15500, 4500, 6000];
const goalKey = "split-cfop-goal";
const sum = (values: number[]) => values.reduce((n, v) => n + v, 0);
function loadGoal(): number[] {
  try {
    const values = JSON.parse(localStorage.getItem(goalKey) || "null");
    if (Array.isArray(values) && values.length === 4 && values.every(n => Number.isFinite(n) && n > 0)) return values;
  } catch { /* Use the default when storage is unavailable. */ }
  return defaultGoal;
}

let savedGoal = loadGoal();
const goalListeners = new Set<() => void>();
function subscribeGoal(notify: () => void) {
  goalListeners.add(notify);
  return () => { goalListeners.delete(notify); };
}

function GoalEditor({ profile, goal, save, close }: {
  profile: CfopProfile; goal: number[]; save: (values: number[]) => void; close: () => void;
}) {
  const [draft, setDraft] = useState(goal);
  const [proportions, setProportions] = useState(goal);
  const [total, setTotal] = useState(String(sum(goal) / 1000));
  const valid = Number(total) > 0 && draft.every(n => Number.isFinite(n) && n >= 10);
  return <div className="cf-editor">
    <label>合計（秒）<input type="number" step="0.01" min="0.04" value={total}
      onChange={e => {
        const raw = e.target.value;
        setTotal(raw);
        if (!(+raw > 0)) return;
        const next = proportions.map(n => Math.round(+raw * 100 * n / sum(proportions)) * 10);
        next[1] += Math.round(+raw * 100) * 10 - sum(next);
        setDraft(next);
      }}/></label>
    {profile.splits.map((s,i) => <label key={s.name}>{s.name}（秒）
      <input type="number" min="0.01" step="0.01" value={draft[i] ? draft[i] / 1000 : ""}
        onChange={e => {
          const next = draft.map((n,j) => j === i ? Math.round(+e.target.value * 100) * 10 : n);
          setDraft(next);
          if (next.every(n => n > 0)) setProportions(next);
          setTotal(String(sum(next) / 1000));
        }}/>
    </label>)}
    <div>
      <button title="初期値に戻す" aria-label="初期値に戻す" onClick={() => { setDraft(defaultGoal); setProportions(defaultGoal); setTotal("30"); }}><RotateCcw size={17}/></button>
      <button title="キャンセル" aria-label="キャンセル" onClick={close}><X size={18}/></button>
      <button className="primary" title="保存" aria-label="保存" disabled={!valid} onClick={() => save(draft)}><Save size={17}/></button>
    </div>
  </div>;
}

export function CfopDetails({ profile, jump, ...chartProps }: Props) {
  const { splits, duration, count } = profile;
  const goal = useSyncExternalStore(subscribeGoal, () => savedGoal, () => defaultGoal);
  const [editing, setEditing] = useState(false);
  const [active, select] = useState(0);
  const [hover, preview] = useState<number>();
  const selected = hover ?? active;
  const part = splits[selected];
  const target = sum(goal);
  const diff = (n: number) => (n >= 5 ? "+" : n <= -5 ? "−" : "") + sec(Math.abs(n));
  const worst = splits.reduce((best, s, i) => s.ms - goal[i] > splits[best].ms - goal[best] ? i : best, 0);
  if (!duration) return <p>回転時間が記録されていません。</p>;
  return <div className="cf-details">
    <div className="cf-heading">
      <h3>{jump ? "CFOPの内訳" : "CFOPの平均内訳 · " + count + "件"}</h3>
      <button aria-expanded={editing} title="目標を変更" aria-label="目標を変更" onClick={() => setEditing(!editing)}><Target size={18}/></button>
    </div>
    {editing && <GoalEditor profile={profile} goal={goal} close={() => setEditing(false)}
      save={values => {
        try { localStorage.setItem(goalKey, JSON.stringify(values)); } catch { /* In-memory only. */ }
        savedGoal = values;
        goalListeners.forEach(notify => notify());
        setEditing(false);
      }}/>}
    {[false, true].map(isGoal => {
      const total = isGoal ? target : duration;
      return <div key={String(isGoal)} className="cf-track">
        <div className="cf-label"><span>{isGoal ? "目標" : jump ? "今回" : "平均"}</span><strong>{sec(total)}</strong></div>
        <div className="cf-bar" onMouseLeave={() => preview(undefined)}>
          {splits.map((s,i) => {
            const ms = isGoal ? goal[i] : s.ms;
            if (!ms) return null;
            return <button key={s.name} style={{ width: (100 * ms / total) + "%", backgroundColor: colors[i] }}
              aria-label={(isGoal ? "目標 " : "実績 ") + s.name + " " + sec(ms) + " " + pct(ms / total)}
              onMouseEnter={() => preview(i)} onClick={() => select(i)}>
              {!isGoal && <i style={{ width: pct(s.recognition / ms) }}/>}
              <span>{sec(ms)}<br/>{pct(ms / total)}</span>
            </button>;
          })}
        </div>
      </div>;
    })}
    <div className="cf-cards" onMouseLeave={() => preview(undefined)}>
      {splits.map((s,i) => {
        const delta = s.ms - goal[i];
        const share = (s.ms / duration - goal[i] / target) * 100;
        return <button key={s.name} onClick={() => select(i)} onMouseEnter={() => preview(i)}
          aria-pressed={selected === i} style={{ borderColor: selected === i ? colors[i] : undefined }}>
          <strong><i style={{ backgroundColor: colors[i] }}/>{s.name}</strong>
          <span>{sec(s.ms)} <b className={delta > 0 ? "cf-over" : "cf-under"}>{diff(delta)}</b></span>
          <span>{pct(s.ms / duration)} <b>{share >= 0 ? "+" : ""}{share.toFixed(1)}pt</b></span>
          <span>{tps(s)} TPS · {Number(s.turns.toFixed(1))}手</span>
        </button>;
      })}
    </div>
    <div className="cf-breakdown" aria-live="polite">
      <div className="cf-heading">
        <strong>{part.name} の詳細</strong>
        <span>目標 {sec(goal[selected])}（{pct(goal[selected] / target)}）</span>
      </div>
      <dl>
        {[
          ["合計", sec(part.ms)], ["初動", sec(part.recognition)], ["実行", sec(part.ms - part.recognition)],
          ["TPS", tps(part)], ["手数", Number(part.turns.toFixed(1)) + "手"], ["割合", pct(part.ms / duration)],
        ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
    </div>
    <p className="cf-tip">{splits[worst].ms - goal[worst] >= 5
      ? splits[worst].name + "が目標を" + sec(splits[worst].ms - goal[worst]) + "上回っています。" + (splits[worst].recognition > splits[worst].ms * 0.25 ? "最初の1手までのつなぎを見直しましょう。" : "実行中の停止や手数を確認しましょう。")
      : "すべての工程が目標タイム以内です。"}</p>
    {!jump && <p className="cf-note">平均にはスキップを含みます。</p>}
    <SpeedChart {...chartProps} profile={profile} jump={jump}/>
  </div>;
}

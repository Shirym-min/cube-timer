import { CfopDetails } from "../CfopDetails/CfopDetails";
import { useMemo, useState } from "react";
import { ChevronRight, Target, Play } from "lucide-react";
import { formatResult, type Solve } from "../../lib/model";
import type { trends } from "../../lib/smartAnalysis";
import { useAnalysis } from "../SmartCube/Analysis";
import "./CubeAdvice.css";

type Report = Awaited<ReturnType<typeof trends>>;
type Comparison = Report["stages"][number];
const seconds = (ms: number) => (ms / 1000).toFixed(2) + "秒";

function drill({ name, usual, quick, gap }: Comparison) {
  const first = usual.first - quick.first;
  const pause = usual.pause - quick.pause;
  const moves = usual.moves - quick.moves;
  if (name !== "Cross" && first >= Math.max(100, pause, gap * 0.25)) {
    const entry = usual.entry - quick.entry;
    if (name === "F2L" && entry >= first / 2) {
      return {
        title: "クロスから1ペア目につなげる",
        evidence: "クロス完成から1ペア目を回し始めるまでに" + seconds(entry) + "の差があります。",
        task: "次の5回はクロスの最後の2手をゆっくり回しながら、1ペア目のコーナーとエッジを探しましょう。クロスの直後に続けて回せるか確認します。",
      };
    }
    return {
      title: name === "F2L" ? "ペアを入れながら次を探す" : name + "の判断を早める",
      evidence: (name === "F2L" ? "4ペアの初動の合計" : "最初の1手までの時間") + "に" + seconds(first) + "の差があります。",
      task: name === "F2L"
        ? "次の5回は少しゆっくり回し、ペアを入れる前に次のコーナーを見つけましょう。最後のペアではU面に視線を移します。"
        : name === "OLL"
          ? "F2Lの最後のペアを入れたら、U面と側面の上段を見て、回し始める前に手順を決める練習を5回繰り返しましょう。"
          : "OLL後に正面と右側の上段を見て、同じ色が並ぶ位置を確認します。U面を回して探す回数を減らせるか、5回試しましょう。",
    };
  }
  if (pause >= Math.max(100, gap * 0.25)) {
    return {
      title: name + "の途中で手を止めない",
      evidence: "途中の0.30秒以上の回転間隔を合計すると、" + seconds(pause) + "の差があります。",
      task: name === "Cross"
        ? "インスペクションで4本目までの手順を決め、目を閉じてクロスだけを揃えます。同じスクランブルで3回続けて試しましょう。"
        : name === "F2L"
          ? "記録を再生し、手が止まったペアを探します。そのペアをどう組んで入れるか決めてから、一定の速さで3回繰り返しましょう。"
          : "記録を再生して、間が空いた手の前後を確認します。指の使い方を決め、ゆっくりでも手順が途切れずに回せるまで3回繰り返しましょう。",
    };
  }
  if (moves >= 1) {
    return {
      title: name + "の手数を減らす",
      evidence: "速いときより手数の中央値が" + moves + "手多くなっています。",
      task: name === "Cross"
        ? "記録のクロスと最短手順を比べ、同じスクランブルで短い手順を3回再現しましょう。"
        : name === "F2L"
          ? "記録で手数の多いペアを選び、別のペアから先に入れてみましょう。4ペアの合計手数を比べます。"
          : "記録の手順の前後に余分なU回転がないか確認します。同じケースを開始位置を変えて3回解いてみましょう。",
    };
  }
  return {
    title: name + "を一定のリズムで回す",
    evidence: "工程全体の中央値に" + seconds(gap) + "の差があります。",
    task: name === "Cross" ? "次の5回はクロスの全手順と最初の持ち方を決めてから計測し、最後まで一定の速さで回しましょう。"
      : name === "F2L" ? "次の5回はペアを組む前に入れ方まで決め、途中で速度を変えずに回してみましょう。"
      : "同じケースをゆっくり3回解き、持ち替える位置を揃えましょう。続けて2回、リズムを保ったまま速度を上げてみましょう。",
  };
}

type Props = { solves: Solve[]; onReview: (solve: Solve) => void };

export function CubeAdvice({ solves, onReview }: Props) {
  const records = useMemo(() => solves.filter(s => s.smart?.moves.length && s.penalty !== "DNF"), [solves]);
  if (!records.length) return null;
  return (
    <section className="cube-advice" aria-label="スマートキューブの練習アドバイス">
      <header><Target size={17} />練習の優先順位<small>スマートキューブ · {records.length}件</small></header>
      <ComparisonView solves={records} onReview={onReview} />
    </section>
  );
}

function ComparisonView({ solves, onReview }: Props) {
  const request = useMemo(() => ({ samples: solves.map(s => ({ scramble: s.scramble, smart: s.smart! })) }), [solves]);
  const { value, error } = useAnalysis<Report>(request);
  if (!value) return <p role="status">{error || "工程ごとのタイムを比較しています…"}</p>;
  const rows = value.stages.filter(r => r.gap >= 10);
  return <>
    {rows.length ? <Practice rows={rows} fastCount={value.fastCount} solves={solves} onReview={onReview} />
      : solves.length < 6 ? <p>あと{6 - solves.length}回完走すると、自分の速いソルブと比べて練習する工程を提案します。</p>
      : <p>比較できる工程に明確な差が見つかりませんでした。記録を増やすか、集計期間を広げてください。</p>}
    <StageDetails profile={value.profile} details={value.details} solves={solves} onReview={onReview} />
  </>;
}

function Practice({ rows, fastCount, solves, onReview }: Props & { rows: Comparison[]; fastCount: number }) {
  const [selected, select] = useState(0);
  const row = rows[selected] ?? rows[0];
  const advice = drill(row);
  return <>
    <div className="advice-layout">
      <div className="advice-ranking">
        <small>速い{fastCount}件との中央値の差が大きい順</small>
        {rows.map((r, i) => (
          <button key={r.name} aria-pressed={row === r} onClick={() => select(i)}>
            {r.name}<span><i style={{ width: (100 * r.gap / rows[0].gap) + "%" }} /></span>
            {seconds(r.gap)}<ChevronRight size={15} />
          </button>
        ))}
      </div>
      <div className="advice-detail" aria-live="polite">
        <h3>{advice.title}</h3>
        <div className="advice-examples">
          {([["ほかの記録", row.usual], ["速い記録", row.quick]] as const).map(([label, group]) => {
            const solve = solves[group.index];
            return <button key={label} onClick={() => onReview(solve)}
              aria-label={label + "の中央値に近いソルブを見る（" + formatResult(solve, 2) + "）"}>
              <small>{label} · {group.count}件</small>
              <strong>{seconds(group.ms)}</strong><ChevronRight size={15} />
            </button>;
          })}
        </div>
        <p>{advice.evidence}{advice.task}</p>
      </div>
    </div>
    <details>
      <summary>比較方法</summary>
      <p>加算前のタイムで上位約3分の1と残りの記録に分け、工程ごとの中央値を比べます。DNFとスキップは除きます。</p>
    </details>
  </>;
}

type Details = Report["details"];
const signed = (ms: number) => (ms >= 5 ? "+" : ms <= -5 ? "−" : "") + seconds(Math.abs(ms));
const transition = ["クロス → 1ペア目", "1 → 2ペア目", "2 → 3ペア目", "3 → 4ペア目"];

function StageDetails({ profile, details, solves, onReview }: Props & { profile: Report["profile"]; details: Details }) {
  const [tab, setTab] = useState("工程別");
  const [selected, setSelected] = useState(0);
  const [percent, setPercent] = useState(50);
  const stages = details.filter(({ name }) => !name.startsWith("F2L "));
  const stage = stages[selected];
  const stats = stage.stats;
  const pairs = details.filter(({ name }) => name.startsWith("F2L "));
  const total = pairs.reduce((n, p) => n + p.count, 0);
  const smooth = pairs.reduce((n, p) => n + (p.stats?.smooth ?? 0), 0);
  const slowest = pairs.reduce((a, b) => (a.stats?.entry ?? -1) >= (b.stats?.entry ?? -1) ? a : b);
  const opportunities = details.flatMap(({ name, stats }) => {
    if (!stats?.comparison || name === "F2L") return [];
    const { rest, fast } = stats.comparison;
    const gap = rest.ms - fast.ms;
    if (gap < 10) return [];
    const parts = [
      { label: "初動", diff: rest.entry - fast.entry },
      { label: "途中の停止", diff: rest.pause - fast.pause },
      { label: "その他の回転", diff: rest.execution - fast.execution },
    ].sort((a,b) => b.diff - a.diff);
    return [{ name, gap, rest, fast, parts }];
  }).sort((a,b) => b.gap - a.gap);

  return <div className="advice-insights">
    <div className="advice-tabs" role="group" aria-label="詳しい分析">
      {["工程別", "CFOP・TPS", "LookAhead", "短縮のヒント"].map(label =>
        <button key={label} aria-pressed={tab === label} onClick={() => setTab(label)}>{label}</button>)}
    </div>
    {tab === "CFOP・TPS" && <CfopDetails profile={profile} review={index => onReview(solves[index])} />}
    {tab === "工程別" && <>
      <div className="advice-stages">
        <div className="advice-stage-row"><span>工程</span><span>平均</span><span>手数</span><span>TPS</span></div>
        {stages.map(({ name, stats: s }, i) =>
          <button className="advice-stage-row" key={name} aria-pressed={selected === i}
            onClick={() => setSelected(i)}>
            <span>{name}</span>
            <span>{s ? seconds(s.ms) : "—"}</span><span>{s?.moves.toFixed(1) ?? "—"}</span>
            <span>{s?.tps?.toFixed(2) ?? "—"}</span>
          </button>)}
      </div>
      <div className="advice-metrics">
        <h4>{stage.name} · {stage.count}件</h4>
        {stats ? <>
          <dl>{[
            ["中央値", seconds(stats.median)], ["標準偏差", seconds(stats.deviation)],
            [stage.name === "F2L" ? "初動の合計平均" : "平均初動", seconds(stats.entry)],
            ["平均停止時間", seconds(stats.pause)], ["その他の回転", seconds(stats.execution)],
            ["前半からの変化", stats.change === null ? "—" : signed(stats.change)],
          ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          <div className="advice-review">最速　{seconds(stats.best.ms)}
            <button aria-label="最速の記録を見る" title="最速の記録を見る" onClick={() => onReview(solves[stats.best.index])}><Play size={16}/></button>
          </div>
        </> : <p>この工程の回転記録がありません。</p>}
      </div>
      <p className="advice-caption">DNFとスキップは除きます。停止は初動を除く0.30秒以上の回転間隔です。</p>
    </>}
    {tab === "LookAhead" && (total && slowest.stats ? <div className="advice-wide">
      <h4>次のペアに0.30秒未満で移れた割合　{Math.round(100 * smooth / total)}%</h4>
      <p>全{total}回のうち{smooth}回です。平均初動が最も長いのは{transition[pairs.indexOf(slowest)]}で、{seconds(slowest.stats.entry)}です。</p>
      {pairs.map(({ name, stats: s, count }, i) =>
        <div key={name} className="advice-transition">
          <strong>{transition[i]}</strong>
          {s ? <>
            <span>{seconds(s.entry)}</span>
            <span>{s.smooth} / {count}回</span>
            <div><i style={{width: 100 * s.smooth / count + "%"}} /></div>
          </> : <span>記録なし</span>}
        </div>)}
      <h4>F2L中の停止は平均{profile.f2lPauses.frequency.toFixed(1)}回です</h4>
      <p>クロス直後からF2L完了までの0.30秒以上の回転間隔をすべて0.30秒まで縮めると、1ソルブあたり平均{seconds(profile.f2lPauses.excess)}短くなります。</p>
      <p>{slowest === pairs[0] ? "クロスの最後の2手を見ずに回し、その間に1ペア目のコーナーを追ってみましょう。"
        : (pairs.indexOf(slowest)) + "ペア目を入れる手順を決めたら、手元から目を離し、次のコーナーとエッジを追ってみましょう。"}</p>
      <div className="advice-review">最長のつなぎ　{seconds(slowest.stats.longest.entry)}
        <button aria-label="このつなぎが最も長い記録を見る" title="このつなぎが最も長い記録を見る" onClick={() => onReview(solves[slowest.stats!.longest.index])}><Play size={16}/></button>
      </div>
      <p className="advice-caption">工程間の回転間隔から先読みを推定しています。</p>
    </div> : <p>ペアの回転記録がありません。</p>)}
    {tab === "短縮のヒント" && <div className="advice-wide">
      {opportunities.length ? <>
        <h4>速いソルブとの平均差が大きい工程</h4>
        <p>まずは{opportunities[0].name}の{opportunities[0].parts[0].label}を見直しましょう。速いグループでは、この工程を平均{seconds(opportunities[0].fast.ms)}で終えています。</p>
        <label className="advice-target">
          <span>速い記録との差を{percent}%縮めた場合</span>
          <input type="range" min="10" max="100" step="10" value={percent}
            aria-label="速い記録との差を縮める割合" aria-valuetext={percent + "%"}
            onChange={e => setPercent(Number(e.target.value))} />
        </label>
        {opportunities.map(({ name, rest, fast, gap, parts }) =>
          <details className="advice-gap" key={name}>
            <summary>{name}　{seconds(gap)}差　·　{parts[0].label}
              <span>目標 {seconds(rest.ms - gap * percent / 100)}（{seconds(gap * percent / 100)}短縮）</span>
            </summary>
            <p>ほかの記録 {seconds(rest.ms)}　速い記録 {seconds(fast.ms)}</p>
            <dl>{parts.map(({ label, diff }) => <div key={label}><dt>{label}</dt><dd>{signed(diff)}</dd></div>)}</dl>
            <p>{parts[0].label === "初動" ? (name.startsWith("F2L") ? "直前の工程を回しながら、このペアを探してみましょう。" : "直前の工程の最後に上面と側面を確認し、手順を決めてから回しましょう。")
              : parts[0].label === "途中の停止" ? "リプレイで回転が途切れた箇所を探し、その前後を続けて3回練習しましょう。"
              : rest.moves - fast.moves >= 1 ? "平均で" + (rest.moves - fast.moves).toFixed(1) + "手多く回しています。戻し手や余分なU回転を確認しましょう。"
              : "手順をゆっくり再現して指の使い方を揃え、同じリズムを保てる範囲で回転を速めましょう。"}</p>
          </details>)}
        <p className="advice-caption">短縮の目安は、上位約3分の1と残りの記録の平均差です。</p>
      </> : <p>6件以上の完走記録から、両グループに2件以上あり平均で0.01秒以上の差がある工程を表示します。</p>}
    </div>}
  </div>;
}

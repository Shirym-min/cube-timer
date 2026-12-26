import { CubeSettings } from "../SmartCube/SmartCube";
import { Segmented } from "../Segmented/Segmented";
import { useState } from "react";
import { DEFAULT_SETTINGS, type Settings as Preferences } from "../../lib/model";
import { desktopLayout, phoneLayout, mobileQuery, overlaps, statNames, visiblePanels } from "../../lib/timerLayout";
import { defaultTimerDisplay, holdTimes, timerDisplayOptions, type TimerDisplay } from "../../lib/timerDisplay";
import { LayoutEditor } from "./LayoutEditor";

export function TimerSettings({ value, save, practiceOptions }: {
  value: Preferences; save: (settings: Preferences) => Promise<void>; practiceOptions?: React.ReactNode;
}) {
  const algorithm = !!practiceOptions;
  const [draft, setDraft] = useState(value);
  const [section, setSection] = useState(algorithm ? "出題" : "計測");
  const [phone, setPhone] = useState(() => matchMedia(mobileQuery).matches);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  function change(patch: Partial<Preferences>) {
    setDraft(prev => ({ ...prev, ...patch }));
    setMessage("");
  }
  function set<K extends keyof Preferences>(key: K, v: Preferences[K]) {
    change({ [key]: v });
  }
  function choice(key: keyof TimerDisplay, label: string, labels: string[]) {
    return <label>{label}
      <select value={draft[key]} onChange={e => set(key, e.target.value as TimerDisplay[typeof key])}>
        {timerDisplayOptions[key].map((v, i) => <option key={v} value={v}>{labels[i]}</option>)}
      </select>
    </label>;
  }
  function toggle(key: "inspection" | "sound" | "showDiagram" | "showTrend", label: string) {
    return <label className="toggle-row">{label}
      <input role="switch" type="checkbox" checked={draft[key]} onChange={e => set(key, e.target.checked)} />
    </label>;
  }
  const visible = (mobile: boolean) => visiblePanels(mobile, draft.showDiagram, draft.showTrend, draft.hiddenStats);
  const layoutKey = phone ? "phoneLayout" : "desktopLayout";
  const conflict = !algorithm && (draft.desktopLayout && overlaps(draft.desktopLayout, visible(false)) ? "PC"
    : draft.phoneLayout && overlaps(draft.phoneLayout, visible(true)) ? "スマホ" : "");
  const sections = algorithm ? ["出題", "計測", "表示"] : ["計測", "表示", "スクランブル", "配置"];
  function reset() {
    const d = DEFAULT_SETTINGS;
    change({
      hold: d.hold, phases: d.phases, hideRunning: d.hideRunning, runningPrecision: d.runningPrecision,
      digitSize: d.digitSize, digitFont: d.digitFont, decimals: d.decimals,
      hiddenStats: algorithm ? draft.hiddenStats.filter(n => statNames.indexOf(n) > 5) : [],
      ...(!algorithm && { ...defaultTimerDisplay, inspection: d.inspection, sound: d.sound,
        showDiagram: d.showDiagram, hintFace: d.hintFace, hintType: d.hintType,
        showTrend: d.showTrend, desktopLayout: undefined, phoneLayout: undefined }),
    });
  }
  return <form className="settings-form timer-preferences" onSubmit={async e => {
    e.preventDefault();
    if (section === "出題" || busy || conflict) return;
    setBusy(true);
    try {
      await save(draft);
      setMessage("設定を保存しました。");
    } catch {
      setMessage("保存できません。もう一度試してください。");
    } finally { setBusy(false); }
  }}>
    <Segmented role="group" aria-label="設定項目">
      {sections.map(name => <button key={name} type="button" aria-pressed={section === name}
        className={section === name ? "selected" : ""} onClick={() => setSection(name)}>{name}</button>)}
    </Segmented>
    {section === "出題" && <>
      {practiceOptions}
      <CubeSettings mode="practice" />
    </>}
    {section === "計測" && <>
      {!algorithm && <CubeSettings mode="timer" />}
      <div className="inline-fields">
        <label>開始までの長押し
          <select value={draft.hold} onChange={e => set("hold", Number(e.target.value))}>
            {holdTimes.map(ms =>
              <option key={ms} value={ms}>{ms ? ms / 1000 + "秒" : "なし"}</option>)}
          </select>
        </label>
        <label>区間数
          <select value={draft.phases} onChange={e => set("phases", Number(e.target.value))}>
            {Array.from({length: 10}, (_, i) => <option key={i} value={i + 1}>{i ? i + 1 + "区間" : "区間なし"}</option>)}
          </select>
        </label>
      </div>
      <label>計測中の表示
        <select value={draft.hideRunning ? "hide" : draft.runningPrecision}
          onChange={e => change(e.target.value === "hide" ? { hideRunning: true } :
            { hideRunning: false, runningPrecision: e.target.value as Preferences["runningPrecision"] })}>
          <option value="full">全体設定と同じ（小数{draft.precision}桁）</option>
          <option value="tenths">0.1秒単位</option><option value="seconds">秒単位</option>
          <option value="hide">タイムを隠す</option>
        </select>
      </label>
      <p className="muted">ここまでの設定は通常タイマーとアルゴリズム計測で共通です。</p>
      {!algorithm && <>
        {toggle("inspection", "15秒インスペクション")}
        {draft.inspection && <>
          {choice("inspectionClock", "インスペクション中の表示", ["残り時間", "経過時間"])}
          {toggle("sound", "8秒・12秒の通知音")}
        </>}
      </>}
    </>}
    {section === "表示" && <>
      <div className="timer-sample timer-readout" data-size={draft.digitSize} data-font={draft.digitFont} data-decimals={draft.decimals}>
        <div className="timer-digits">12<span className="decimal-dot">.</span><span className="decimals">{draft.precision === 3 ? "345" : "34"}</span></div>
      </div>
      <div className="inline-fields">
        {choice("digitSize", "数字の大きさ", ["小さめ", "標準", "大きめ"])}
        {choice("digitFont", "書体", ["標準", "等幅", "太字"])}
      </div>
      {choice("decimals", "小数部分", ["小さく表示", "整数と同じ大きさ"])}
      <h3>タイマー下の統計</h3>
      <div className="stat-options">
        {statNames.slice(0, algorithm ? 6 : undefined).map(name => {
          const hidden = draft.hiddenStats.includes(name);
          return <button type="button" key={name} aria-pressed={!hidden} onClick={() =>
            set("hiddenStats", hidden ? draft.hiddenStats.filter(n => n !== name) : [...draft.hiddenStats, name])}>{name}</button>;
        })}
      </div>
      <p className="muted">数字と統計は両タイマーで共通です。{!algorithm && "通常タイマーのmo3はPC、平均・ワースト・記録数はスマホで表示します。"}</p>
    </>}
    {section === "スクランブル" && <>
      <div className="inline-fields">
        {choice("scrambleSize", "文字の大きさ", ["小さめ", "標準", "大きめ"])}
        {choice("scrambleAlign", "文字の配置", ["中央揃え", "左揃え"])}
      </div>
      {toggle("showDiagram", "スクランブルの展開図")}
      {draft.showDiagram && <>
        <h3>クロスのヒント</h3>
        <div className="inline-fields">
          <label>
            対象の面
            <select
              aria-label="ヒントの対象面"
              value={draft.hintFace}
              onChange={(e) =>
                set("hintFace", e.target.value as Preferences["hintFace"])
              }
            >
              {(
                [
                  ["D", "D · 黄"],
                  ["U", "U · 白"],
                  ["F", "F · 緑"],
                  ["B", "B · 青"],
                  ["R", "R · 赤"],
                  ["L", "L · 橙"],
                ] as const
              ).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label>
            種類
            <select
              aria-label="ヒントの種類"
              value={draft.hintType}
              onChange={(e) =>
                set("hintType", e.target.value as Preferences["hintType"])
              }
            >
              <option value="cross">クロス</option>
              <option value="xcross">X-cross</option>
            </select>
          </label>
        </div>
      </>}
    </>}
    {section === "配置" && <>
      <Segmented role="group" aria-label="編集する画面">
        {["PC", "スマホ"].map((name, i) => <button type="button" key={name} className={phone === !!i ? "selected" : ""}
          aria-pressed={phone === !!i} onClick={() => setPhone(!!i)}>{name}</button>)}
      </Segmented>
      <LayoutEditor key={layoutKey} phone={phone} layout={draft[layoutKey] ?? (phone ? phoneLayout : desktopLayout)}
        visible={visible(phone)} update={layout => set(layoutKey, layout)} />
      {!phone && toggle("showTrend", "タイムの推移グラフ")}
    </>}
    {conflict && <p role="alert" className="error-text">「配置」で{conflict}のパネルが重ならないように調整してください。</p>}
    {message && <p role="status" className="form-message">{message}</p>}
    {section !== "出題" && <div className="timer-save">
      <button type="button" className="text-button" onClick={reset}>初期値に戻す</button>
      <button className="primary" disabled={busy || !!conflict}>{message === "設定を保存しました。" ? "保存済み" : "設定を保存"}</button>
    </div>}
  </form>;
}

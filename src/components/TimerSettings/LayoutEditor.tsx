import { useRef, useState, type PointerEvent } from "react";
import { MoveDiagonal2 } from "lucide-react";
import { adjust, panelNames, type Layout, type Panel, type Rect } from "../../lib/timerLayout";

export function LayoutEditor({ layout, visible, update, phone }: {
  layout: Layout; visible: Panel[]; update: (layout: Layout | undefined) => void; phone: boolean;
}) {
  const [selected, select] = useState<Panel>("clock");
  const board = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; start: Rect; resize: boolean } | null>(null);
  function start(e: PointerEvent<HTMLButtonElement>, key: Panel, resize: boolean) {
    if (!e.isPrimary || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    select(key);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start: layout[key], resize };
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const { width, height } = board.current!.getBoundingClientRect();
    update({ ...layout, [selected]: adjust(d.start, (e.clientX - d.x) * 100 / width, (e.clientY - d.y) * 100 / height, d.resize) });
  }
  const active = visible.includes(selected) ? selected : "clock";
  const rect = layout[active];
  return <>
    <div className="layout-instructions">
      <span>{phone ? "スマホ" : "PC"}用の配置</span>
      <button type="button" className="text-button" onClick={() => update(undefined)}>自動配置に戻す</button>
    </div>
    <p className="muted">パネルをドラッグして移動し、右下の矢印でサイズを変えられます。</p>
    <div className="layout-board" data-phone={phone} ref={board} onPointerMove={move}
      onLostPointerCapture={() => { drag.current = null; }}>
      {visible.map(key => {
        const r = layout[key];
        return <div key={key} className="layout-tile" data-selected={key === active}
          style={{ left: r.x + "%", top: r.y + "%", width: r.w + "%", height: r.h + "%" }}>
          <button type="button" aria-pressed={active === key} onPointerDown={e => start(e, key, false)}
            onClick={() => select(key)}>{panelNames[key]}</button>
          <button type="button" aria-label={panelNames[key] + "のサイズ変更"} onPointerDown={e => start(e, key, true)}
            onClick={() => select(key)}><MoveDiagonal2 size={16} /></button>
        </div>;
      })}
    </div>
    <div className="layout-values">
      <select aria-label="調整するパネル" value={active} onChange={e => select(e.target.value as Panel)}>
        {visible.map(key => <option key={key} value={key}>{panelNames[key]}</option>)}
      </select>
      {(["x", "y", "w", "h"] as const).map((key, i) => <label key={key}>
        {["左", "上", "幅", "高さ"][i]} {rect[key]}%
        <input type="range" min={[0, 0, 10, 8][i]} max={100 - rect[(["w", "h", "x", "y"] as const)[i]]}
          value={rect[key]} onChange={e => update({ ...layout, [active]: { ...rect, [key]: Number(e.target.value) } })} />
      </label>)}
    </div>
  </>;
}

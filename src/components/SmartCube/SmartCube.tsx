import { lazy, Suspense, useEffect, useState } from "react";
import { Bluetooth, BluetoothConnected } from "lucide-react";
import type { CubeViewProps } from "./CubeView";
import {
  center,
  configure,
  disconnect,
  pair,
  prepareDriver,
  solvedOrigin,
  useCube,
} from "../../lib/smartCube";
import { RecallCube } from "../RecallCube";
import { Modal } from "../Modal/Modal";
import "./SmartCube.css";

const Example = lazy(() => import("./Example"));
type Mode = "timer" | "practice" | "bld" | "trainer";
export function CubeButton({ mode, locked = false }: { mode: Mode; locked?: boolean }) {
  const c = useCube();
  const [open, setOpen] = useState(false);
  if (mode === "timer" && !c.name) return null;
  const on = c.connected && (mode === "trainer" || c[mode]);
  return (
    <>
      <button
        type="button"
        className={"icon-button account-button bt-button" + (on ? " selected" : "")}
        disabled={locked}
        aria-label="スマートキューブ設定"
        title="スマートキューブ設定"
        onClick={() => setOpen(true)}
      >
        {on ? <BluetoothConnected size={20} /> : <Bluetooth size={20} />}
      </button>
      {open && (
        <Modal title="スマートキューブ" onClose={() => setOpen(false)}>
          <CubeSettings mode={mode} />
        </Modal>
      )}
    </>
  );
}

function hasWebBluetooth() {
  return window.isSecureContext && typeof navigator.bluetooth?.requestDevice === "function";
}

export function CubeSettings({ mode }: { mode?: Mode }) {
  const c = useCube();
  const [example, show] = useState(false);
  const [supported, setSupported] = useState(hasWebBluetooth);
  useEffect(() => {
    if (!window.isSecureContext) return;
    // Safari extensions can inject Web Bluetooth after the panel opens.
    const check = () => setSupported(hasWebBluetooth());
    const timer = supported ? undefined : window.setInterval(check, 1000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [supported]);
  const [loaded, setLoaded] = useState("loading");
  function load() {
    setLoaded("loading");
    prepareDriver().then(
      () => setLoaded("ok"),
      () => setLoaded("failed"),
    );
  }
  useEffect(() => {
    if (supported && !c.legacy && !c.connected) load();
  }, [supported, c.legacy, c.connected]);
  return (
    <section className="bt-panel">
      <strong>
        <Bluetooth size={17} /> {c.name || "スマートキューブ"} ·{" "}
        {c.busy ? "接続中…" : c.connected ? "接続済み" : "未接続"}{" "}
        {c.battery !== undefined && c.battery + "%"}
      </strong>
      {!c.connected && !window.isSecureContext ? (
        <p>Bluetooth で接続するには、HTTPS のページを開いてください。</p>
      ) : !c.connected && !supported ? (
        <p>
          Web Bluetooth が利用できません。Safari では PolyBLE などの機能拡張を有効にし、
          このサイトへのアクセスを許可してください。PC の Chrome・Edge または Android の Chrome でも接続できます。
        </p>
      ) : !c.connected ? (
        <>
          <p>
            キューブを数回回して起動し、ほかのアプリとの接続を解除してから選択してください。初回は白を上、緑を手前にします。
          </p>
          <select
            aria-label="接続方式"
            value={Number(c.legacy)}
            disabled={c.busy}
            onChange={(e) => configure({ legacy: e.target.value === "1" })}
          >
            <option value="0">GAN・MoYu・QiYi</option>
            <option value="1">GoCube・GiiKER・旧型 GAN など</option>
          </select>
          {c.legacy && <p>初期状態を取得できない機種では、全面を揃えてから接続してください。</p>}
          {!c.legacy && loaded === "failed" ? (
            <button type="button" onClick={load}>
              通信機能を再読み込み
            </button>
          ) : (
            <button
              type="button"
              className="primary"
              disabled={c.busy || (!c.legacy && loaded !== "ok")}
              onClick={() => void pair()}
            >
              {c.busy ? "接続中…" : "Bluetooth で接続"}
            </button>
          )}
          {c.name && !c.busy && (
            <button type="button" onClick={() => configure({ name: "" })}>
              登録名を削除
            </button>
          )}
        </>
      ) : (
        <>
          <div className="button-row">
            <button type="button" onClick={() => disconnect()}>
              切断
            </button>
            <button type="button" disabled={!c.gyro || !c.hasGyro} onClick={center}>
              白を上、緑を手前にして向きをリセット
            </button>
            <button
              type="button"
              onClick={() => {
                if (confirm("実機の6面が揃っていますか？ 現在の状態を完成状態として扱います。"))
                  solvedOrigin();
              }}
            >
              完成状態に同期
            </button>
          </div>
          <label className="toggle-row">
            ジャイロ {c.hasGyro ? "受信済み" : "（対応機種のみ）"}
            <input
              type="checkbox"
              role="switch"
              checked={c.gyro}
              onChange={() => configure({ gyro: !c.gyro })}
            />
          </label>
        </>
      )}
      {(!mode || mode === "timer") && (
        <button type="button" onClick={() => show(true)}>
          ソルブ分析のサンプルを見る
        </button>
      )}
      {example && (
        <Suspense fallback={<p>読み込み中…</p>}>
          <Example close={() => show(false)} />
        </Suspense>
      )}
      {c.error && (
        <p className="error-text" role="alert">
          {c.error}
        </p>
      )}
      {mode && mode !== "trainer" && (
        <label className="toggle-row">
          {mode === "timer"
            ? "3×3・片手で自動計測"
            : mode === "bld"
              ? "実機でBLDを練習"
              : "アルゴリズムを自動計測"}
          <input
            type="checkbox"
            role="switch"
            checked={c[mode]}
            onChange={() => configure({ [mode]: !c[mode] })}
          />
        </label>
      )}
      {mode === "practice" && (
        <>
          <select
            aria-label="出題方法"
            value={Number(c.flash)}
            onChange={(e) => configure({ flash: e.target.value === "1" })}
          >
            <option value="1">フラッシュ · そのまま解く</option>
            <option value="0">スクランブル · 実機を崩して解く</option>
          </select>
          <label className="toggle-row">
            平面図で表示
            <input
              type="checkbox"
              role="switch"
              checked={c.flat}
              onChange={() => configure({ flat: !c.flat })}
            />
          </label>
        </>
      )}
    </section>
  );
}

const CubeView = lazy(() => import("./CubeView"));

export function LiveCube({ flat, sides = 4, rows = 3, ...props }: CubeViewProps & { flat?: boolean; sides?: number; rows?: 1 | 3 }) {
  return (
    <div className="bt-cube">
      {flat ? (
        <RecallCube alg="" auf={[props.frame, props.alg].filter(Boolean).join(" ")} view="net" top={props.frame === undefined ? "yellow" : "white"} sides={sides} rows={rows} />
      ) : (
        <Suspense fallback={null}>
          <CubeView {...props} />
        </Suspense>
      )}
    </div>
  );
}

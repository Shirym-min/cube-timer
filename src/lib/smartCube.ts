import { useSyncExternalStore } from "react";
import { KPattern } from "cubing/kpuzzle";
import { puzzles } from "cubing/puzzles";
import { connectSmartPuzzle } from "cubing/bluetooth";

export type Quaternion = { x: number; y: number; z: number; w: number };
type Stream<T> = { subscribe: (callback: (value: T) => void) => unknown };
type Device = {
  device: BluetoothDevice;
  events: {
    state: Stream<{ pattern: KPattern }>;
    moves: Stream<{ move: string; cubeTimestamp?: number }>;
    orientation?: Stream<{ quaternion: Quaternion }>;
    connection?: Stream<{ type: string }>;
    diagnostics?: Stream<{ type: string }>;
    info: Stream<{ type: string; battery?: number }>;
  };
  commands: {
    disconnect(): Promise<void>;
    setGyro?: (on: boolean) => Promise<void>;
    requestBattery?(): Promise<void>;
  };
};
type Driver = {
  connectSmartCube(options: {
    requestMacAddress: (d: BluetoothDevice) => Promise<string | null>;
  }): Promise<Device>;
};
// The package's browser ESM distribution includes its dependencies.
const url = "https://cdn.jsdelivr.net/npm/btcube-web@2.0.1/dist/index.js";
let driver: Driver | undefined;
export async function prepareDriver() {
  driver ??= await import(/* @vite-ignore */ url);
}
function read(key: string) {
  try {
    return localStorage.getItem("split-cube-" + key) || "";
  } catch {
    return "";
  }
}
const prefs = {
  bld: read("bld") !== "false",
  name: read("name"),
  legacy: read("legacy") === "true",
  timer: read("timer") !== "false",
  practice: read("practice") !== "false",
  flash: read("flash") !== "false",
  flat: read("flat") === "true",
  gyro: read("gyro") !== "false",
  sides: [2, 3, 4].includes(Number(read("sides"))) ? Number(read("sides")) : 4,
  practiceTop: read("practiceTop") || "D",
  practiceFront: read("practiceFront") || "B",
  excludeAuf: read("excludeAuf") !== "false",
  front: read("front") || "F",
  manualRefresh: read("manualRefresh") === "true",
};
let status = {
  ...prefs,
  connected: false,
  busy: false,
  error: "",
  battery: undefined as number | undefined,
  hasGyro: false,
  calibrated: false,
};
const listeners = new Set<() => void>();
function update(patch: Partial<typeof status>) {
  status = { ...status, ...patch };
  listeners.forEach((f) => f());
}
export function useCube() {
  return useSyncExternalStore(subscribe, () => status);
}
function subscribe(f: () => void) {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}
export function configure(patch: Partial<typeof prefs>) {
  for (const [key, v] of Object.entries(patch)) {
    try {
      localStorage.setItem("split-cube-" + key, String(v));
    } catch {
      /* session only */
    }
  }
  update(patch);
  if (patch.gyro !== undefined) {
    if (!patch.gyro) orient(undefined);
    void controlGyro?.(patch.gyro).catch(() => update({ error: "ジャイロの切り替えに失敗しました。" }));
  }
}
export type Turn = { move: string; time: number; deviceTime?: number };
let current: KPattern;
let history = "";
let pose: Quaternion | undefined;
let origin: Quaternion | undefined;
let lastSensorPose: Quaternion | undefined;
let close: (() => void) | undefined;
let controlGyro: Device["commands"]["setGyro"];
let generation = 0;
const turns = new Set<(t?: Turn) => void>();
const poses = new Set<(q?: Quaternion) => void>();
export const cubeState = () => ({ current, history, pose, calibrated: status.calibrated });
export function trackMoves(f: (t?: Turn) => void) {
  turns.add(f);
  return () => {
    turns.delete(f);
  };
}
export function trackPose(f: (q?: Quaternion) => void) {
  poses.add(f);
  f(pose);
  return () => {
    poses.delete(f);
  };
}
function orient(q?: Quaternion) {
  if (!q) {
    lastSensorPose = origin = pose = undefined;
    if (status.calibrated) update({ calibrated: false });
  } else {
    if (!status.gyro) return;
    const norm = Math.hypot(q.x, q.y, q.z, q.w);
    if (!Number.isFinite(norm) || !norm) return;
    q = { x: q.x / norm, y: q.y / norm, z: q.z / norm, w: q.w / norm };
    lastSensorPose = q;
    if (!status.hasGyro) update({ hasGyro: true });
    const { x, y, z, w } = (origin ??= q);
    // Express the sensor rotation in the calibrated cube frame: inverse(origin) * q.
    pose = {
      x: w * q.x - x * q.w - y * q.z + z * q.y,
      y: w * q.y - y * q.w - z * q.x + x * q.z,
      z: w * q.z - z * q.w - x * q.y + y * q.x,
      w: q.w * w + q.x * x + q.y * y + q.z * z,
    };
  }
  poses.forEach((f) => f(pose));
}
export function center() {
  if (!status.gyro || !lastSensorPose) return;
  // Stationary cubes may stop sending packets. Retain the last measured pose
  // instead of treating the next movement as the reference.
  origin = lastSensorPose;
  orient(lastSensorPose);
  update({ calibrated: true });
}
export function solvedOrigin() {
  current = current.kpuzzle.defaultPattern();
  history = "";
  turns.forEach((f) => f());
}
function receive(move: string, deviceTime?: number) {
  if (!/^[URFDLB](2|')?$/.test(move)) {
    disconnect("未対応の回転を受信しました。再接続してください。");
    return;
  }
  current = current.applyMove(move);
  history = current.isIdentical(current.kpuzzle.defaultPattern()) ? "" : (history + " " + move).trim();
  const time = performance.now();
  turns.forEach((f) => f({ move, time, deviceTime }));
}
export function disconnect(error = "") {
  generation++;
  const stop = close;
  close = controlGyro = undefined;
  update({ connected: false, busy: false, error, battery: undefined, hasGyro: false });
  orient();
  stop?.();
}
export async function pair() {
  if (status.busy || status.connected) return;
  const id = ++generation;
  const active = () => generation === id;
  update({ busy: true, error: "" });
  const queue: Turn[] = [];
  const move = (m: string, deviceTime?: number) => {
    if (!active()) return;
    if (status.connected) receive(m, deviceTime);
    else queue.push({ move: m, time: performance.now(), deviceTime });
  };
  const lost = () => {
    if (active()) disconnect("接続が切れました。再接続してください。");
  };
  const rotation = (e: { quaternion: Quaternion }) => {
    if (active()) orient(e.quaternion);
  };
  try {
    let initial: KPattern | undefined, name: string;
    if (status.legacy) {
      const device = await connectSmartPuzzle();
      close = () => device.disconnect();
      name = device.name() || "Smart Cube";
      device.addEventListener("disconnect", lost);
      device.addOrientationListener(rotation);
      device.addAlgLeafListener((e) => move(e.latestAlgLeaf.toString()));
      initial = await device.getPattern().catch(() => undefined);
    } else {
      if (!driver) throw Error("通信ライブラリを読み込めません。ネットワークを確認してください。");
      const cube = await driver.connectSmartCube({
        requestMacAddress: async (device) =>
          prompt(
            (device.name || "キューブ") +
              " の Bluetooth MAC アドレスを入力してください（例 AA:BB:CC:DD:EE:FF）",
          ),
      });
      close = () => void cube.commands.disconnect().catch(() => {});
      name = cube.device.name || "Smart Cube";
      cube.device.addEventListener("gattserverdisconnected", lost, { once: true });
      cube.events.connection?.subscribe((e) => {
        if (e.type === "disconnected") lost();
      });
      cube.events.state.subscribe((e) => {
        if (!initial) initial = e.pattern;
      });
      cube.events.diagnostics?.subscribe((e) => {
        if (active() && e.type === "gap") disconnect("回転データが欠落しました。再接続してください。");
      });
      cube.events.moves.subscribe((e) => move(e.move, e.cubeTimestamp));
      cube.events.orientation?.subscribe(rotation);
      cube.events.info.subscribe((e) => {
        if (active() && e.type === "battery") update({ battery: e.battery });
      });
      controlGyro = cube.commands.setGyro?.bind(cube.commands);
      void controlGyro?.(status.gyro).catch(() => {});
      void cube.commands.requestBattery?.().catch(() => {});
    }
    const k = await puzzles["3x3x3"].kpuzzle();
    const base = k.defaultPattern();
    const p = initial ? new KPattern(k, { ...initial.patternData, CENTERS: base.patternData.CENTERS }) : base;
    const setup = p.isIdentical(base)
      ? ""
      : (await (await import("cubing/search")).experimentalSolve3x3x3IgnoringCenters(p)).invert().toString();
    if (!active()) return;
    current = base.applyAlg(setup);
    history = setup;
    configure({ name });
    update({ connected: true, busy: false });
    for (const t of queue) move(t.move, t.deviceTime);
  } catch (e) {
    if (active())
      disconnect(
        e instanceof Error && e.name === "NotFoundError"
          ? "選択をキャンセルしました。"
          : "接続できませんでした。" + (e instanceof Error ? e.message : ""),
      );
  }
}

import { expect, test, vi } from "vitest";
import { puzzles } from "cubing/puzzles";
import { connectSmartPuzzle } from "cubing/bluetooth";
import {
  configure,
  center,
  cubeState,
  disconnect,
  pair,
  trackMoves,
  solvedOrigin,
  trackPose,
} from "../src/lib/smartCube";
import { sampleSolve } from "../src/lib/sampleSolve";
import { validOperation } from "../src/lib/model";
vi.mock("cubing/bluetooth", () => ({ connectSmartPuzzle: vi.fn() }));
test("device stream, calibration, disconnection and stale moves", async () => {
  const base = (await puzzles["3x3x3"].kpuzzle()).defaultPattern();
  const device = new EventTarget();
  let move: (e: { latestAlgLeaf: string }) => void;
  let gyro: (e: { quaternion: { x: number; y: number; z: number; w: number } }) => void;
  const stop = vi.fn();
  vi.mocked(connectSmartPuzzle).mockResolvedValue(
    Object.assign(device, {
      name: () => "test cube",
      getPattern: async () => base,
      disconnect: stop,
      addAlgLeafListener: (listener: typeof move) => (move = listener),
      addOrientationListener: (listener: typeof gyro) => (gyro = listener),
    }) as unknown as Awaited<ReturnType<typeof connectSmartPuzzle>>,
  );
  configure({ legacy: true });
  const off = trackMoves(vi.fn()),
    watch = trackPose(vi.fn());
  await pair();
  move!({ latestAlgLeaf: "U" });
  expect(cubeState().current.isIdentical(base.applyMove("U"))).toBe(true);
  gyro!({ quaternion: { x: 0, y: 0, z: 0, w: 1 } });
  gyro!({ quaternion: { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 } });
  expect(cubeState().pose?.y).toBeCloseTo(Math.SQRT1_2);
  center();
  // Calibrate with a 90° yaw, then turn 90° about the cube's local X axis.
  gyro!({ quaternion: { x: 0.5, y: 0.5, z: -0.5, w: 0.5 } });
  expect(cubeState().pose?.x).toBeCloseTo(Math.SQRT1_2);
  expect(cubeState().pose?.z).toBeCloseTo(0);
  solvedOrigin();
  expect(cubeState().history).toBe("");
  device.dispatchEvent(new Event("disconnect"));
  move!({ latestAlgLeaf: "F" });
  expect(cubeState().current.isIdentical(base)).toBe(true);
  expect(stop).toHaveBeenCalledTimes(1);
  off();
  watch();
  disconnect();
});
test("backup retains timing and rejects invalid turns and sensor data", () => {
  const op = {
    id: crypto.randomUUID(),
    stamp: 1,
    kind: "solve",
    entityId: sampleSolve.id,
    value: structuredClone(sampleSolve),
  };
  expect(validOperation(JSON.parse(JSON.stringify(op)))).toBe(true);
  const initial = { ms: -120, pose: {x:0, y:0, z:0, w:1} };
  op.value.smart!.beforeFirst = initial;
  expect(validOperation(JSON.parse(JSON.stringify(op)))).toBe(true);
  initial.ms = 10;
  expect(validOperation(op)).toBe(false);
  delete op.value.smart!.beforeFirst;
  const t = op.value.smart!.moves[1];
  t.pose = { x: 0, y: 0, z: 0, w: Infinity };
  expect(validOperation(op)).toBe(false);
  delete t.pose;
  t.ms = -10;
  expect(validOperation(op)).toBe(false);
  t.ms = 20;
  t.move = "invalid";
  expect(validOperation(op)).toBe(false);
});

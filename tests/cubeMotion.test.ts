import { expect, test } from "vitest";
import { Quaternion, Vector3 } from "three";
import { CubeOrientation, ReplayOrientation } from "../src/lib/cubeOrientation";
import { CubePosition, homes, turnsFor } from "../src/lib/cubeMotion";
import { recallFaces } from "../src/lib/recallFaces";

const colors = [
  ["orange", "red"],
  ["yellow", "white"],
  ["#26f", "limegreen"],
];

test("rendered stickers agree with cubing.js after outer, slice, wide and whole cube turns", async () => {
  const position = new CubePosition();
  const sequence = "R U2 F' B L2 D M' E S x y' z2 Rw Uw' Dw Fw2 Bw Lw' r u f l d b";
  const moves = sequence.split(" ");
  for (let step = 0; step < moves.length; step++) {
    position.apply(turnsFor(moves[step])[0]);
    const expected = await recallFaces("", "white", moves.slice(0, step + 1).join(" "));
    const actual = Array<string>(9);
    for (const [i, matrix] of position.pieces.entries()) {
      const { x, y, z } = new Vector3().setFromMatrixPosition(matrix);
      if (z !== 1) continue;
      const local = new Vector3(0, 0, 1).transformDirection(matrix.clone().invert());
      const axis = local.toArray().findIndex((value) => value !== 0);
      const sign = homes[i].getComponent(axis);
      expect(sign).toBe(local.getComponent(axis));
      actual[(1 - y) * 3 + x + 1] = colors[axis][sign > 0 ? 1 : 0];
    }
    expect(actual, moves[step]).toEqual(expected.F);
  }
});

test("long sequences and resets keep every cubie on its exact grid point", () => {
  const position = new CubePosition();
  const turns = turnsFor("(R U R' U')6");
  for (let i = 0; i < 100; i++) for (const turn of turns) position.apply(turn);
  const centers = () =>
    position.pieces.map((piece) => new Vector3().setFromMatrixPosition(piece).toArray().join());
  expect(centers()).toEqual(homes.map((home) => home.toArray().join()));
  position.reset(turnsFor("R2 U'"));
  position.reset([]);
  expect(centers()).toEqual(homes.map((home) => home.toArray().join()));
});

test("gyro interpolation crosses 180 degrees without reversing or pausing at each packet", () => {
  const orientation = new CubeOrientation();
  const axis = new Vector3(0, 1, 0);
  const current = new Quaternion();
  const speeds: number[] = [];
  const previous = current.clone();
  for (let time = 0; time <= 1500; time += 10) {
    if (time % 60 === 0 && time <= 1200) {
      const pose = new Quaternion().setFromAxisAngle(axis, (time * Math.PI) / 1000);
      if (pose.w < 0) pose.set(-pose.x, -pose.y, -pose.z, -pose.w);
      orientation.push(pose, time);
    }
    orientation.update(current, time, 10, false);
    if (time > 200 && time < 1200) speeds.push(current.angleTo(previous));
    previous.copy(current);
  }
  expect(Math.max(...speeds) - Math.min(...speeds)).toBeLessThan(0.001);
  expect(current.angleTo(new Quaternion().setFromAxisAngle(axis, 1.2 * Math.PI))).toBeLessThan(0.0001);
  orientation.reset();
  current.identity();
  expect(orientation.update(current, 1510, 10, false)).toBe(false);
  expect(current.w).toBe(1);
});

test("only a stationary return near the calibrated orientation is corrected", () => {
  const orientation = new CubeOrientation();
  const axis = new Vector3(0, 1, 0);
  const current = new Quaternion();
  const degree = Math.PI / 180;
  let time = 0;
  function hold(angle: number, frames = 40) {
    const measured = new Quaternion().setFromAxisAngle(axis, angle * degree);
    orientation.push(measured, time);
    for (let frame = 0; frame < frames; frame++) {
      time += 10;
      orientation.update(current, time, 10, false);
    }
    return current.angleTo(new Quaternion()) / degree;
  }
  expect(hold(0)).toBeCloseTo(0);
  expect(hold(2)).toBeCloseTo(2);
  expect(hold(10)).toBeCloseTo(10);
  expect(hold(4)).toBeCloseTo(4);
  expect(hold(1.6, 10)).toBeGreaterThan(1);
  expect(hold(1.6)).toBeCloseTo(0);
  expect(hold(2.5)).toBeCloseTo(2.5);
  expect(hold(90)).toBeCloseTo(90);
  expect(hold(-2)).toBeCloseTo(0);
  orientation.reset();
  expect(hold(-2)).toBeCloseTo(2);
});

test("replay follows regrips between moves, seeks backward and preserves endpoints", () => {
  const y = new Vector3(0, 1, 0);
  const pose = new Quaternion();
  const replay = new ReplayOrientation(
    [0, 1, 0].map((angle, i) => ({
      ms: i * 200,
      pose: new Quaternion().setFromAxisAngle(y, angle),
    })),
  );
  for (const ms of [0, 100, 300, 400, 100]) {
    replay.sample(ms, pose);
    expect(pose.angleTo(new Quaternion())).toBeCloseTo(ms === 0 || ms === 400 ? 0 : 0.5);
  }
  replay.sample(200, pose);
  expect(pose.angleTo(new Quaternion())).toBeCloseTo(0.925);
});

test("keyboard moves stay relative to the view after crossing the pole and rolling", async () => {
  const { PerspectiveCamera } = await import("three");
  const { viewedCubeMove } = await import("../src/lib/virtualCube");
  const camera = new PerspectiveCamera();
  camera.rotateX(Math.PI);
  camera.updateMatrixWorld();
  expect(viewedCubeMove("U", camera)).toBe("D");
  expect(viewedCubeMove("F", camera)).toBe("B");
  expect(viewedCubeMove("R", camera)).toBe("R");
  camera.rotateZ(Math.PI / 2);
  camera.updateMatrixWorld();
  expect(viewedCubeMove("R", camera)).toBe("D");
  expect(viewedCubeMove("U", camera)).toBe("L");
  expect(viewedCubeMove("Fw'", camera)).toBe("Bw'");
});

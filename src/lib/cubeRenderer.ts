import {
  Color,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Path,
  MeshStandardMaterial,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Shape,
  ShapeGeometry,
  WebGLRenderer,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { CubeOrientation, ReplayOrientation } from "./cubeOrientation";
import { axes, CubePosition, homes, turnsFor, replaySections, type LayerTurn } from "./cubeMotion";
import type { Quaternion as Pose } from "./smartCube";
import type { Trace } from "./smartLogic";

export type ReplayFrame = {
  moves: Trace["moves"];
  sensorMoves?: Trace["moves"];
  plan?: import("./sliceReplay").SliceReplay;
  poses?: Trace["poses"];
  gyro?: boolean;
  /** Optional lesson playback, in the current turn's starting coordinates. */
  turnProgress?: number;
  focus?: string[];
  distinguishCorners?: boolean;
  index: number;
  time: number;
};

const colors = [
  ["#ff8418", "#ee2534"],
  ["#ffda12", "#fafafa"],
  ["#1563ee", "#00b767"],
];

function stickerShape(edge: number) {
  const shape = new Shape();
  const flat = edge - 0.081;
  shape.moveTo(-flat, -edge);
  shape.lineTo(flat, -edge);
  shape.quadraticCurveTo(edge, -edge, edge, -flat);
  shape.lineTo(edge, flat);
  shape.quadraticCurveTo(edge, edge, flat, edge);
  shape.lineTo(-flat, edge);
  shape.quadraticCurveTo(-edge, edge, -edge, flat);
  shape.lineTo(-edge, -flat);
  shape.quadraticCurveTo(-edge, -edge, -flat, -edge);
  return shape;
}

function makeStickers() {
  return new InstancedMesh(new ShapeGeometry(stickerShape(0.456), 5), new MeshBasicMaterial(), 54);
}

// Outline both visible sides of the destination, fixed to the slot
// rather than the cubies currently occupying it.
function slotFrames(slots: number[]) {
  const shape = new Shape();
  shape.moveTo(-.5, -1).lineTo(.5, -1).lineTo(.5, 1).lineTo(-.5, 1).closePath();
  const hole = new Path();
  hole.moveTo(-.405, -.905).lineTo(-.405, .905).lineTo(.405, .905).lineTo(.405, -.905).closePath();
  shape.holes.push(hole);
  const geometry = new ShapeGeometry(shape);
  const material = new MeshBasicMaterial({ color: "#17e2ff" });
  const group = new Group();
  for (const slot of slots) {
    const x = slot === 0 || slot === 3 ? 1 : -1;
    const z = slot < 2 ? 1 : -1;
    const front = new Mesh(geometry, material);
    front.position.set(x, -.5, z * 1.505);
    front.rotation.y = z > 0 ? 0 : Math.PI;
    const side = new Mesh(geometry, material);
    side.position.set(x * 1.505, -.5, z);
    side.rotation.y = x * Math.PI / 2;
    group.add(front, side);
  }
  return { group, dispose() { geometry.dispose(); material.dispose(); } };
}

export function createCubeRenderer(host: HTMLElement, highlight?: number[], frameRotation = "") {
  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  const canvas = renderer.domElement;
  host.replaceChildren(canvas);
  const scene = new Scene();
  const camera = new PerspectiveCamera(25, 1, 0.1, 30);
  const cube = new Group();
  cube.scale.setScalar(1 / 3);
  const bodies = new InstancedMesh(
    new RoundedBoxGeometry(0.986, 0.986, 0.986, 2, 0.085),
    new MeshStandardMaterial({ color: 0x21242b, roughness: 0.55 }),
    26,
  );
  const stickers = makeStickers();
  cube.add(bodies, stickers);
  const frames = highlight?.length ? slotFrames(highlight) : undefined;
  if (frames) cube.add(frames.group);
  const muted = new Color("#858c98");
  scene.add(cube, new HemisphereLight(0xffffff, 0xc2cee0, 3));
  const basis = turnsFor(frameRotation);
  basis.reverse();
  const markedPieces: number[] = [];
  let sticker = 0;
  const faces = homes.map((home, index) => {
    const offsets: Matrix4[] = [];
    const slot = home.z > 0 ? (home.x > 0 ? 0 : 1) : home.x < 0 ? 2 : 3;
    const marked = home.x !== 0 && home.z !== 0 && home.y <= 0 && highlight?.includes(slot);
    if (marked) markedPieces.push(index);
    axes.forEach((axis, i) => {
      const sign = home.getComponent(i);
      if (!sign) return;
      const original = axis.clone().multiplyScalar(sign);
      for (const turn of basis) original.applyAxisAngle(turn.axis, -turn.angle);
      const source = original.toArray().findIndex((n) => Math.abs(n) > 0.5);
      const color = colors[source][original.getComponent(source) > 0 ? 1 : 0];
      const tint = new Color(color);
      if (frames && !marked) tint.lerp(muted, .77);
      stickers.setColorAt(sticker++, tint);
      const normal = axis.clone().multiplyScalar(sign);
      const rotation = new Quaternion().setFromUnitVectors(axes[2], normal);
      offsets.push(
        new Matrix4().makeRotationFromQuaternion(rotation).setPosition(normal.multiplyScalar(0.496)),
      );
    });
    return offsets;
  });
  // Attach markers to sticker transforms so they follow the turning layer.
  function makeMarkers() {
    const layers = [
      { outer: 0.484, inner: 0.336, color: "#00dfff", opacity: 0.32 },
      { outer: 0.475, inner: 0.383, color: "#00c9ff", opacity: 1 },
      { outer: 0.446, inner: 0.413, color: "#edffff", opacity: 1 },
    ];
    return layers.map(({ outer, inner, color, opacity }, i) => {
      const ring = stickerShape(outer);
      ring.holes.push(stickerShape(inner));
      const geometry = new ShapeGeometry(ring, 5).translate(0, 0, 0.004 * (i + 1));
      const material = new MeshBasicMaterial({ opacity, transparent: opacity < 1 });
      const mesh = new InstancedMesh(geometry, material, 54);
      mesh.frustumCulled = false;
      cube.add(mesh);
      return { mesh, normal: new Color(color), corner: new Color(i === 2 ? "#fff3fd" : "#ec39c9") };
    });
  }
  let markers: ReturnType<typeof makeMarkers> | undefined;
  const position = new CubePosition();
  const partial = new Matrix4(),
    transform = new Matrix4(),
    faceMatrix = new Matrix4();
  function drawPieces(turn?: LayerTurn, fraction = 0, focus?: string[], distinguishCorners = false) {
    if (focus?.length) markers ??= makeMarkers();
    let count = 0;
    if (turn) partial.makeRotationAxis(turn.axis, turn.angle * fraction);
    let index = 0;
    position.pieces.forEach((piece, i) => {
      transform.copy(piece);
      if (turn?.includes(piece)) transform.premultiply(partial);
      bodies.setMatrixAt(i, transform);
      let marked = false;
      if (focus?.length) {
        const e = piece.elements;
        const name = (e[13] > 0 ? "U" : e[13] < 0 ? "D" : "") +
          (e[14] > 0 ? "F" : e[14] < 0 ? "B" : "") +
          (e[12] > 0 ? "R" : e[12] < 0 ? "L" : "");
        marked = focus.includes(name);
      }
      for (const face of faces[i]) {
        stickers.setMatrixAt(index++, faceMatrix.multiplyMatrices(transform, face));
        if (marked && markers) {
          for (const {mesh, normal, corner} of markers) {
            mesh.setMatrixAt(count, faceMatrix);
            mesh.setColorAt(count, distinguishCorners && faces[i].length === 3 ? corner : normal);
          }
          count++;
        }
      }
    });
    markers?.forEach(({mesh: marker}) => {
      if (marker.instanceColor) marker.instanceColor.needsUpdate = true;
      marker.count = count;
      marker.instanceMatrix.needsUpdate = true;
    });
    bodies.instanceMatrix.needsUpdate = stickers.instanceMatrix.needsUpdate = true;
  }

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const orientation = new CubeOrientation();
  const nextPose = new Quaternion();
  let replayMoves: Trace["moves"] | undefined;
  let replayTurns: LayerTurn[] = [];
  let replayIndex = 0;
  let replayPose = new ReplayOrientation([]);
  const sliceWindows: { from: number; to: number; correction: Quaternion; end: Quaternion }[] = [];
  let replayScramble = "";
  const pending: LayerTurn[] = [];
  let frame = 0,
    lastFrame = 0,
    progress = 0,
    dirty = true;
  function requestDraw() {
    if (!frame) {
      lastFrame = performance.now();
      frame = requestAnimationFrame(render);
    }
  }
  function render(now: number) {
    frame = 0;
    const elapsed = Math.max(0, now - lastFrame);
    lastFrame = now;
    if (pending.length) {
      // Accelerate bursts without interrupting the current layer or losing turns.
      progress += reduced.matches ? pending.length : (elapsed * Math.min(4, pending.length)) / 105;
      while (pending.length && progress >= 1) {
        position.apply(pending.shift()!);
        progress--;
      }
      if (!pending.length) progress = 0;
      dirty = true;
    }
    if (dirty) {
      drawPieces(pending[0], progress * progress * (3 - 2 * progress));
      dirty = false;
    }
    const rotating = orientation.update(cube.quaternion, now, elapsed, reduced.matches);
    renderer.render(scene, camera);
    if (pending.length || rotating) frame = requestAnimationFrame(render);
  }
  function setView(latitude: number, longitude: number) {
    camera.position.setFromSphericalCoords(
      4.05,
      ((90 - latitude) * Math.PI) / 180,
      (longitude * Math.PI) / 180,
    );
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    requestDraw();
  }
  function resize() {
    const width = host.clientWidth,
      height = host.clientHeight;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.zoom = Math.min(1, camera.aspect);
    camera.updateProjectionMatrix();
    requestDraw();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  setView(28, 30);
  resize();
  canvas.addEventListener("webglcontextrestored", requestDraw);
  return {
    canvas,
    camera,
    setView,
    rotateView(dx: number, dy: number, roll = 0) {
      // Rotate about screen axes. Recomputing lookAt with world-up would
      // flip the view when the camera crosses either pole.
      const rad = Math.PI / 180;
      camera.rotateX(-dy * rad);
      camera.rotateY(-dx * rad);
      camera.rotateZ(roll * rad);
      camera.quaternion.normalize();
      camera.position.set(0, 0, 4.05).applyQuaternion(camera.quaternion);
      camera.updateMatrixWorld();
      requestDraw();
    },
    turn(sequence: string) {
      pending.push(...turnsFor(sequence));
      while (pending.length > 5) {
        position.apply(pending.shift()!);
        progress = 0;
      }
      requestDraw();
    },
    setPosition(sequence: string) {
      position.reset(turnsFor(sequence));
      pending.length = 0;
      progress = 0;
      dirty = true;
      requestDraw();
      if (!markedPieces.length) return;
      // Favor views showing both pieces and at least one side of the slot.
      let best = -1,
        longitude = 30;
      for (const angle of [35, -35, 145, -145]) {
        const counts = markedPieces.map((i) => {
          const [x, y, z] = position.pieces[i].elements.slice(12);
          return Number(x * angle > 0) + Number(y > 0) + Number(z * (90 - Math.abs(angle)) > 0);
        });
        const sides = (x: number, z: number) => Number(x * angle > 0) + Number(z * (90 - Math.abs(angle)) > 0);
        const slots = markedPieces.filter(i => homes[i].y === 0).map(i => sides(homes[i].x, homes[i].z));
        const score = 12 * counts.filter(Boolean).length + 9 * slots.filter(Boolean).length +
          counts.reduce((a,b) => a+b, 0) + slots.reduce((a,b) => a+b, 0);
        if (score > best) {
          best = score;
          longitude = angle;
        }
      }
      setView(28, longitude);
      return longitude;
    },
    replay(scramble: string, { moves, sensorMoves = moves, plan, poses, index, time, gyro = true, turnProgress, focus, distinguishCorners }: ReplayFrame) {
      // Use the solve clock directly, so pausing and seeking never leave queued turns.
      if (moves !== replayMoves) {
        replayMoves = moves;
        const samples = poses?.length
          ? [...poses]
          : sensorMoves.flatMap(({ ms, pose }) => (pose ? [{ ms, pose }] : []));
        const final = sensorMoves.at(-1)!;
        if (poses?.length && final.pose && final.ms > poses[poses.length - 1].ms) {
          samples.push({ ms: final.ms, pose: final.pose });
        }
        replayPose = new ReplayOrientation(samples);
        replayTurns = moves.slice(0, plan?.start ?? moves.length).map(({ move }) => turnsFor(move)[0]);
        sliceWindows.length = 0;
        if (plan) {
          for (const { turns, centers, inverse } of replaySections(plan)) {
            replayTurns.push(...turns);
            if (!centers.length) continue;
            const first = centers[0], last = centers.at(-1)!;
            const from = Math.max(sensorMoves[first.from - 1]?.ms ?? 0, sensorMoves[first.from].ms - 120,
              sliceWindows.at(-1)?.to ?? 0);
            const to = Math.max(from, Math.min(final.ms, sensorMoves[last.to].ms + 100));
            const correction = new Quaternion();
            for (const t of turnsFor(inverse)) correction.premultiply(new Quaternion().setFromAxisAngle(t.axis, t.angle));
            const end = new Quaternion();
            replayPose.sample(to, end, reduced.matches);
            end.multiply(correction);
            sliceWindows.push({ from, to, correction, end });
          }
        }
        replayIndex = -1;
      }
      if (index < replayIndex || replayIndex < 0 || scramble !== replayScramble) {
        replayScramble = scramble;
        position.reset(turnsFor(scramble));
        replayIndex = 0;
      }
      while (replayIndex < index) position.apply(replayTurns[replayIndex++]);
      const last = moves[Math.max(0, index - 1)];
      const next = moves[index];
      const gap = next ? next.ms - last.ms : 0;
      const remaining = next ? next.ms - time : 0;
      const interpolate = !reduced.matches && gap > 0 && time > last.ms;
      const fraction = turnProgress !== undefined && !reduced.matches
        ? turnProgress
        : interpolate ? Math.max(0, 1 - remaining / Math.min(110, gap)) : 0;
      drawPieces(replayTurns[index], fraction * fraction * (3 - 2 * fraction), focus, distinguishCorners);
      dirty = false;
      // Center motion during a reconstructed slice or wide turn is already
      // part of the layer animation. Applying it again would twist the cube.
      if (!gyro) cube.quaternion.identity();
      else {
        const active = sliceWindows.find(w => time > w.from && time < w.to);
        replayPose.sample(active?.from ?? time, cube.quaternion, reduced.matches);
        for (let i = sliceWindows.length - 1; i >= 0; i--) {
          if (time < sliceWindows[i].to) continue;
          cube.quaternion.multiply(sliceWindows[i].correction);
          break;
        }
        if (active && !reduced.matches) cube.quaternion.slerp(active.end, (time - active.from) / (active.to - active.from));
      }
      requestDraw();
    },
    setPose(pose?: Pose) {
      if (pose) {
        orientation.push(pose, performance.now());
        if (!frame && cube.quaternion.angleTo(nextPose.copy(pose)) < 0.001) return;
      } else {
        orientation.reset();
        cube.quaternion.identity();
      }
      requestDraw();
    },
    dispose() {
      observer.disconnect();
      cancelAnimationFrame(frame);
      canvas.removeEventListener("webglcontextrestored", requestDraw);
      for (const mesh of [bodies, stickers, ...(markers?.map(({mesh}) => mesh) ?? [])]) {
        mesh.dispose();
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      frames?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
export type CubeRenderer = ReturnType<typeof createCubeRenderer>;

import { wideNotation } from "./wideTurns";
import type { KPattern } from "cubing/kpuzzle";
import type { Quaternion } from "./smartCube";

const faces = "ULFRBD";
const rotations = ["x", "x'", "x2", "y", "y'", "y2", "z", "z'", "z2"];

function grips(base: KPattern) {
  // Breadth first so the change between any two grips uses the fewest rotations.
  const list = [{ order: faces, path: [] as string[] }];
  const turns = rotations.map(move => base.applyMove(move).patternData.CENTERS.pieces);
  for (const grip of list) {
    turns.forEach((indices, i) => {
      const order = indices.map(j => grip.order[j]).join("");
      if (!list.some(g => g.order === order)) list.push({ order, path: [...grip.path, rotations[i]] });
    });
  }
  return list;
}

// A 37° tip from a side grip toward cross-down is enough to favor it.
// This is the vertical component of the physical cross face.
export function crossPointsDown(pose: Quaternion | undefined, cross: string) {
  if (!pose) return false;
  const { x, y, z, w } = pose;
  const r = 2*(x*y+z*w), u = 1-2*(x*x+z*z), f = 2*(y*z-x*w);
  return [u, -r, f, r, -f, -u][faces.indexOf(cross)] <= -0.6;
}

let orientations: ReturnType<typeof grips> | undefined;
export function gripReader(base: KPattern) {
  const list = orientations ??= grips(base);
  let current = faces;
  let initialized = false;
  return (move: string, pose?: Quaternion, lockTop = false, cross?: string, wide?: { half: boolean }) => {
    let before: string[] = [];
    const previous = current;
    if (pose) {
      const { x, y, z, w } = pose;
      // Rows of the measured rotation matrix, indexed by the physical face.
      const row = (r: number, u: number, f: number) => [u, -r, f, r, -f, -u];
      const right = row(1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w));
      const up = row(2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w));
      const front = row(2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y));
      const score = (order: string) => right[faces.indexOf(order[3])] +
        up[faces.indexOf(order[0])] + front[faces.indexOf(order[2])];
      const closest = (options: typeof list) =>
        options.reduce((a, b) => score(a.order) >= score(b.order) ? a : b);
      // Only the cross-down correction can override a locked F2L grip.
      const correct = cross && current[5] !== cross && crossPointsDown(pose, cross);
      const upright = correct ? closest(list.filter(g => g.order[5] === cross)) : closest(list);
      const tilt = initialized && upright.order[0] !== current[0];
      const rejectTilt = tilt && !correct && (lockTop || up[faces.indexOf(upright.order[0])] < 0.9);
      const best = rejectTilt ? closest(list.filter(g => g.order[0] === current[0])) : upright;
      // At extreme tilts even yaw is ambiguous.
      if (!initialized || correct || ((!rejectTilt || up[faces.indexOf(current[0])] > 0.3) &&
          score(best.order) > score(current) + 0.35)) {
        if (initialized) {
          const relative = [...best.order].map(face => faces[current.indexOf(face)]).join("");
          before = list.find(g => g.order === relative)!.path;
        }
        current = best.order;
      }
    }
    let turn = faces[current.indexOf(move[0])] + move.slice(1);
    const orientation = initialized ? previous : current;
    if (wide) {
      const { turn: name, rotation } = wideNotation(turn, wide.half);
      const order = list.find(g => g.path.length === 1 && g.path[0] === rotation)!.order;
      current = [...order].map(face => current[faces.indexOf(face)]).join("");
      turn = name;
    }
    initialized = true;
    return { before, turn, orientation, text: [...before, turn].join(" ") };
  };
}

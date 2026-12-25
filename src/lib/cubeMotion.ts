import { Alg, Move } from "cubing/alg";
import { Matrix4, Vector3 } from "three";
import { moveAxes } from "./virtualCube";

export const axes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
export const homes: Vector3[] = [];
for (let x = -1; x <= 1; x++) {
  for (let y = -1; y <= 1; y++) {
    for (let z = -1; z <= 1; z++) {
      if (x || y || z) homes.push(new Vector3(x, y, z));
    }
  }
}

export function layerTurn(move: Move) {
  const family = move.family;
  const wide = family.endsWith("w") || /^[urfdlb]$/.test(family);
  const face = wide ? family[0].toUpperCase() : family;
  const [axis, side] = moveAxes[face];
  const all = "xyz".includes(face) || (wide && move.innerLayer === 3 && !move.outerLayer);
  const middle = "MES".includes(face) || (move.innerLayer === 2 && !wide);
  const angle = -side * move.amount * Math.PI / 2;
  return {
    axis: axes[axis],
    angle,
    includes(matrix: Matrix4) {
      const layer = matrix.elements[12 + axis] * side;
      if (all) return true;
      if (middle) return layer === 0;
      if (move.innerLayer === 3) return move.outerLayer === 2 ? layer <= 0 : layer === -1;
      return wide ? layer >= 0 : layer === 1;
    },
  };
}
export type LayerTurn = ReturnType<typeof layerTurn>;

export function turnsFor(sequence: string) {
  const turns: LayerTurn[] = [];
  for (const leaf of new Alg(sequence).expand().childAlgNodes()) {
    if (leaf instanceof Move) turns.push(layerTurn(leaf));
  }
  return turns;
}

export class CubePosition {
  // Cubie centers stay on the integer lattice. Only the displayed frame uses partial turns.
  readonly pieces = homes.map(home => new Matrix4().makeTranslation(home));
  private rotation = new Matrix4();

  reset(turns: LayerTurn[]) {
    this.pieces.forEach((piece, i) => piece.makeTranslation(homes[i]));
    for (const turn of turns) this.apply(turn);
  }

  apply(turn: LayerTurn) {
    this.rotation.makeRotationAxis(turn.axis, turn.angle);
    for (const piece of this.pieces) {
      if (!turn.includes(piece)) continue;
      piece.premultiply(this.rotation);
      const values = piece.elements;
      for (let i = 0; i < values.length; i++) values[i] = Math.round(values[i]);
    }
  }
}

// Express a reconstructed layer in the fixed axes of the sensor scramble.
// Conjugation keeps the camera continuous at the start of the PLL.
export function turnsInGrip(sequence: string, frame: string) {
  const turns = turnsFor(sequence);
  if (!frame) return turns;
  const basis = new Matrix4();
  for (const t of turnsFor(frame)) basis.premultiply(new Matrix4().makeRotationAxis(t.axis, t.angle));
  const inverse = basis.clone().invert();
  const local = new Matrix4();
  return turns.map(t => ({
    angle: t.angle,
    axis: t.axis.clone().transformDirection(inverse).round(),
    includes: (matrix: Matrix4) => {
      local.multiplyMatrices(basis, matrix);
      for (let i = 12; i <= 14; i++) local.elements[i] = Math.round(local.elements[i]);
      return t.includes(local);
    },
  }));
}

// A slice rotates the physical center frame. Undo that rotation in the
// camera and use the same basis for later turns, even across CFOP stages.
export function replaySections(plan: import("./sliceReplay").SliceReplay) {
  const sections = plan.sections ?? [{ offset: 0, frame: plan.frame, rotation: plan.rotation }];
  let inverse = "";
  return sections.map(({ offset, frame, rotation }, i) => {
    const steps = plan.steps.slice(offset, sections[i+1]?.offset);
    const turns = turnsInGrip(steps.map(s => s.turn).join(" "), [inverse, frame].filter(Boolean).join(" "));
    const centers = steps.filter(s => /^[SME]|w/.test(s.turn));
    if (rotation) inverse = [inverse, new Alg(rotation).invert().toString()].filter(Boolean).join(" ");
    return { turns, centers, inverse };
  });
}

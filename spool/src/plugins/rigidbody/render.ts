// Draws the executing body: position and orientation onto its item_display.
import { Byte, Double, Float, Nbt, StorageData, and, math } from "@helix-mc/helix";
import type { FunctionContext } from "@helix-mc/helix";
import { type RigidState } from "./state";

/** The pose staged in storage, then merged onto the body whole. */
interface Frame {
  Pos: number[];
  transformation: { left_rotation: number[] };
  start_interpolation: number;
}
const frame = (state: RigidState) => StorageData<{ frame: Frame }>(state.render).frame;

/** The render buffer's initial value, written once at load so the stores keep their types. */
export const RENDER_INIT = Nbt({
  frame: {
    Pos: [Double(0), Double(0), Double(0)],
    transformation: { left_rotation: [Float(0), Float(0), Float(0), Float(1)] },
    start_interpolation: Byte(0),
  },
});

/** Writes this tick's pose into storage, then merges it into the body in one entity write. */
export function render(state: RigidState): void {
  const { pos, qv, qw } = state.body;
  const staged = frame(state);
  pos.components.forEach((score, axis) =>
    staged.Pos.index(axis).set(score, "double"),
  );
  // `left_rotation` is [x, y, z, w].
  [...qv.components, qw].forEach((score, axis) =>
    staged.transformation.left_rotation.index(axis).set(score, "float"),
  );
  state.self().data.mergeAll(staged);
}

/**
 * Decays the recent-motion sum and puts the body to sleep once it has settled.
 * Needs three upward contacts too, or a cube balanced on an edge freezes mid-fall.
 */
export function checkSleep(
  state: RigidState,
  sleepBelow: number,
  asBody: FunctionContext,
): void {
  const { motion, vel, spin, sleeping, support } = state.body;
  support.assign(state.count("hits"));
  math`(${motion} * 9 + len2(${vel}) + len2(${spin})) / 10`.into(motion);
  asBody.if(
    and(motion.lessThan(sleepBelow), state.count("hits").atLeast(3)),
    () => {
      sleeping.set(1);
      vel.components.forEach((asBodyStoring) => asBodyStoring.set(0));
      spin.components.forEach((asBodyStoring) => asBodyStoring.set(0));
    },
  );
}

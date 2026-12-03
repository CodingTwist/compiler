// FABRIK: bends a leg's bone chain from its hip to the solved foot.
import { math } from "@helix-mc/helix";
import type { FunctionContext, ScoreVec3 } from "@helix-mc/helix";
import type { LimbState } from "./state";

/** Stops a zero-length span dividing by zero. */
const EPSILON = 0.001;

/**
 * Solves leg `leg` into {@link LimbState.joints}, reaching from its hip toward {@link LimbState.local}.
 * The middle joints start lifted by `knee` each poll, which is what bends the knees up.
 */
export function solve(state: LimbState, asRoot: FunctionContext, leg: number): void {
  const { bones, knee = 0.8, iterations = 2, mountY = 0 } = state.opts;
  const [hx, hy, hz] = state.opts.legs[leg].hip;
  const { joints, local: foot } = state;
  const boneCount = bones.length;
  const pinHip = () => {
    math`${state.cos} * ${hx} - ${state.sin} * ${hz}`.into(joints[0].x, asRoot);
    joints[0].y.set(hy - mountY, asRoot);
    math`${state.sin} * ${hx} + ${state.cos} * ${hz}`.into(joints[0].z, asRoot);
  };
  pinHip();
  for (let joint = 1; joint < boneCount; joint++) {
    math`${joints[0]} + (${foot} - ${joints[0]}) * ${joint / boneCount}`.into(joints[joint], asRoot);
    joints[joint].y.add(knee, asRoot);
  }
  for (let it = 0; it < iterations; it++) {
    joints[boneCount].assign(foot, asRoot);
    // Stops at joint 1: the hip is pinned again straight after.
    for (let joint = boneCount - 1; joint >= 1; joint--) pull(state, asRoot, joints[joint], joints[joint + 1], bones[joint]);
    for (let joint = 1; joint <= boneCount; joint++) pull(state, asRoot, joints[joint], joints[joint - 1], bones[joint - 1]);
  }
}

/** Moves `point` onto the sphere of radius `length` around `anchor`, along the line between them. */
function pull(
  state: LimbState,
  asRoot: FunctionContext,
  point: ScoreVec3,
  anchor: ScoreVec3,
  length: number,
): void {
  math`${point} - ${anchor}`.into(state.direction, asRoot);
  math`${anchor} + ${state.direction} * ${length} / (len(${state.direction}) + ${EPSILON})`.into(
    point,
    asRoot,
  );
}

// Facing: the yaw the legs and rig use, turned toward the body's at a capped rate.
import { math } from "@helix-mc/helix";
import type { FunctionContext } from "@helix-mc/helix";
import type { LimbState } from "./state";

/**
 * Turns {@link LimbState.facing} toward the body's yaw by at most `turnRate`, then puts it in `yaw`, `sin` and `cos`.
 * A mob snaps up to 90 a tick when it starts a path, which would swing every rest point across the ground at once.
 */
export function turn(state: LimbState, asRoot: FunctionContext): void {
  const rate = state.opts.turnRate ?? 15;
  // `%` floors, so these wrap into -180..180.
  math`(${state.yaw} - ${state.facing} + 180) % 360 - 180`.into(state.scratch, asRoot);
  math`(${state.facing} + clamp(${state.scratch}, ${-rate}, ${rate}) + 180) % 360 - 180`.into(state.facing, asRoot);
  state.yaw.assign(state.facing, asRoot);
  math`sin(${state.yaw} * ${Math.PI / 180})`.into(state.sin, asRoot);
  math`cos(${state.yaw} * ${Math.PI / 180})`.into(state.cos, asRoot);
}

/** Turns the executing body to its facing, so the rig, which copies the body's yaw, turns with the legs. */
export function faceBody(state: LimbState, asRoot: FunctionContext): void {
  const marker = state.locator.selector();
  marker.rotation.yaw.set(state.facing, "float");
  asRoot.self.rotation.set(marker.rotation);
}

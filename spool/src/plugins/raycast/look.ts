// A ray held in scores: where an entity looks from and which way, for math-based hit tests.
import { ScoreTarget, math } from "@helix-mc/helix";
import type { FunctionContext, ScoreVec3 } from "@helix-mc/helix";
import type { RaycastState } from "./context";
import { locator } from "../locator";

/** A ray in scores, in blocks: origin, and a direction of length 1. */
export interface Ray {
  readonly origin: ScoreVec3;
  readonly dir: ScoreVec3;
}

/** A {@link Ray} that `fill` points along the executing entity's line of sight. */
export interface LookRay extends Ray {
  /** Writes the executing entity's eye position and look direction into the ray. Run as and at it. */
  fill(asCaller: FunctionContext): void;
}

const DEG = Math.PI / 180;

/** Builds the pack's look ray on the `raycast.work` objective. */
export function createLookRay(state: RaycastState): LookRay {
  const origin = state.vector("look_o").scaled(1000);
  const dir = state.vector("look_d").scaled(1000);
  const [yaw, pitch] = ["yaw", "pitch"].map((angle) =>
    state.work.score(ScoreTarget(`#look_${angle}`)).scaled(1000),
  );
  const loc = locator(state.dp);
  return {
    origin,
    dir,
    fill(asCaller) {
      // Eye height changes with sneaking and swimming, so the locator finds it. The look is
      // read off the locator too: a player read saves the whole player.
      loc.ensure(asCaller);
      loc.toEyes(asCaller);
      const eyes = loc.snapshot();
      origin.set(eyes.pos, { ctx: asCaller });
      yaw.set(eyes.rotation.yaw, asCaller);
      pitch.set(eyes.rotation.pitch, asCaller);
      math`vec(-sin(${yaw} * ${DEG}) * cos(${pitch} * ${DEG}), -sin(${pitch} * ${DEG}), cos(${yaw} * ${DEG}) * cos(${pitch} * ${DEG}))`.into(
        dir,
        asCaller,
      );
    },
  };
}

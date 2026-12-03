// RELEASE: flings the player on let-go.
import { math } from "@helix-mc/helix";
import type { FunctionContext } from "@helix-mc/helix";
import type { SwingScratch } from "../state";
import type { PhysicsDeps } from "./types";

/**
 * Flings the player where they're looking on release, scaled by swing speed^2.
 *
 * Uses the velocity stored last tick, not pos - prev: drive has already overwritten `prev`
 * this
 * tick, so that would read zero. Capped at `RELEASE_KICK_MAX`. Must run at the player.
 */
export function releaseKick(
  deps: PhysicsDeps,
  scratch: SwingScratch,
  asPlayer: FunctionContext,
): void {
  const consts = deps.consts;

  // speed^2 = v*v of last tick's stored velocity. Not pos - prev, which drive has
  // overwritten.
  deps.repo.velVec().lengthSquared(scratch.frac);

  // Local launch: forward (line of sight) = speed^2 * RELEASE_KICK, capped; no sideways / up.
  const launch = deps.repo.launchVec();
  launch.x.set(0);
  launch.y.set(0);
  math`min(${scratch.frac} * ${consts.releaseKick}, ${consts.releaseKickMax})`.into(
    launch.z,
    asPlayer,
  );
  deps.motion.applyLocal(asPlayer);
}

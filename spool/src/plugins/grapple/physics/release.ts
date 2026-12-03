// RELEASE: flings the player on let-go.
import { Unit, math } from "@helix-mc/helix";
import type { FunctionContext } from "@helix-mc/helix";
import type { SwingScratch } from "../state";
import type { PhysicsDeps } from "./types";

/**
 * Flings the player where they're looking on release, scaled by swing speed^2.
 *
 * Uses the velocity stored last tick, not pos - prev: drive has already overwritten `prev`
 * this tick, so that would read zero. Capped at `RELEASE_KICK_MAX`.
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

  // Forward along the line of sight: speed^2 * RELEASE_KICK, capped.
  math`min(${scratch.frac} * ${consts.releaseKick}, ${consts.releaseKickMax})`.into(
    scratch.kick,
  );
  deps.motion.applyLocal(asPlayer.self, {
    forward: scratch.kick.scaled(Unit.TEN_THOUSANDTHS),
  });
}

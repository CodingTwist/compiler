// SENSE: measures position, velocity and the vector to the anchor.
import type { FunctionContext } from "@helix-mc/helix";
import type { SwingScratch } from "../state";
import type { PhysicsDeps } from "./types";

/**
 * Measures this tick's swing state (position, velocity, vector to anchor, dist^2, dot)
 * and stores what the next tick and release need.
 */
export function senseSwingState(
  deps: PhysicsDeps,
  scratch: SwingScratch,
  asPlayer: FunctionContext,
): void {
  deps.repo.readPos(asPlayer, deps.selectors.self(), scratch.pos);
  measureVelocity(deps, scratch);
  deps.repo.velVec().assign(scratch.velocity); // stash this tick's swing velocity for the release kick
  deps.repo.prevVec().assign(scratch.pos); // prev for next tick (after velocity has read the old prev)
  vectorToAnchor(deps, scratch);
  measureRadial(scratch);
}

/**
 * velocity = pos - prev: the actual movement last tick, including engine gravity and drag.
 * `pos` must hold this tick's position and `prev` last tick's.
 */
function measureVelocity(deps: PhysicsDeps, scratch: SwingScratch): void {
  scratch.velocity.assign(scratch.pos).sub(deps.repo.prevVec());
}

/** r = anchor - pos (the vector from the player to the anchor). */
export function vectorToAnchor(
  deps: Pick<PhysicsDeps, "repo">,
  scratch: SwingScratch,
): void {
  scratch.toAnchor.assign(deps.repo.anchorVec()).sub(scratch.pos);
}

/** `distSq = |r|^2` (taut when >= ropeLen^2) and `dot = v · r` (radial direction). No sqrt. */
function measureRadial(scratch: SwingScratch): void {
  scratch.toAnchor.lengthSquared(scratch.distSq);
  scratch.velocity.dot(scratch.toAnchor, scratch.dot);
}

/**
 * Sets the rope length on attach, using the same maths as a drive tick so they measure
 * alike.
 */
export function fixRopeLength(
  deps: Pick<PhysicsDeps, "repo">,
  scratch: SwingScratch,
): void {
  deps.repo.prevVec().assign(scratch.pos);
  vectorToAnchor(deps, scratch);
  scratch.toAnchor.lengthSquared(deps.repo.ropeLenSqOf());
}

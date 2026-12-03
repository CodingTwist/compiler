// Vanilla projectile integration, the trajectory basis the solver inverts, and closest approach.
import type { Vec3 } from "@helix-mc/helix";
import type { ProjectileProfile } from "./projectiles";

/** Mutable integrator state: position and velocity, both in blocks (per tick for `vel`). */
export interface Motion {
  pos: Vec3;
  vel: Vec3;
}

/**
 * Runs one vanilla tick. `gravity` can be overridden so the basis uses this same function.
 *
 * Airborne only: no ground bounce or block collision.
 */
export function stepOnce(
  motion: Motion,
  profile: ProjectileProfile,
  gravity = profile.gravity,
): void {
  if (profile.order === "gravity-move-drag") motion.vel[1] -= gravity;
  motion.pos[0] += motion.vel[0];
  motion.pos[1] += motion.vel[1];
  motion.pos[2] += motion.vel[2];
  if (profile.order === "move-gravity-drag") motion.vel[1] -= gravity;
  motion.vel[0] *= profile.drag;
  motion.vel[1] *= profile.dragY ?? profile.drag;
  motion.vel[2] *= profile.drag;
  if (profile.order === "move-drag-gravity") motion.vel[1] -= gravity;
}

/** Integrate `ticks` ticks from a launch, returning position at tick `0...ticks` inclusive. */
export function simulate(
  from: Vec3,
  velocity: Vec3,
  profile: ProjectileProfile,
  ticks: number,
): Vec3[] {
  const motion: Motion = { pos: [...from], vel: [...velocity] };
  const path: Vec3[] = [[...motion.pos]];
  for (let tick = 0; tick < ticks; tick++) {
    stepOnce(motion, profile);
    path.push([...motion.pos]);
  }
  return path;
}

/**
 * How position after `n` ticks depends on launch velocity and gravity.
 *
 * ```
 *   p(n) = p0 + (v0 * [A(n), Ay(n), A(n)]) + j*G(n)
 * ```
 *
 * Measured by running {@link stepOnce}, not a formula, so it stays correct if the physics
 * change.
 * Solving for velocity is then division: `v_h = R / dragBasis(n)`, `v_y = (delta y - gravityBasis(n)) / dragBasisY(n)`.
 */
export interface TrajectoryBasis {
  /** `dragBasis[n]`: blocks travelled **horizontally** per 1 block/tick of launch velocity. */
  readonly dragBasis: readonly number[];
  /** `dragBasisY[n]`: the same for the vertical axis - equal to `dragBasis` unless the drag is anisotropic. */
  readonly dragBasisY: readonly number[];
  /** `gravityBasis[n]`: the vertical drop (negative) gravity alone contributes after `n` ticks. */
  readonly gravityBasis: readonly number[];
}

export function trajectoryBasis(
  profile: ProjectileProfile,
  ticks: number,
): TrajectoryBasis {
  const unit: Motion = { pos: [0, 0, 0], vel: [1, 0, 0] };
  const unitY: Motion = { pos: [0, 0, 0], vel: [0, 1, 0] };
  const dropped: Motion = { pos: [0, 0, 0], vel: [0, 0, 0] };
  const dragBasis: number[] = [0];
  const dragBasisY: number[] = [0];
  const gravityBasis: number[] = [0];
  for (let tick = 0; tick < ticks; tick++) {
    stepOnce(unit, profile, 0); // horizontal velocity response: gravity off
    stepOnce(unitY, profile, 0); // vertical velocity response: gravity off
    stepOnce(dropped, profile); // gravity response: launched from rest
    dragBasis.push(unit.pos[0]);
    dragBasisY.push(unitY.pos[1]);
    gravityBasis.push(dropped.pos[1]);
  }
  return { dragBasis, dragBasisY, gravityBasis };
}

/**
 * Samples a basis series at a fractional tick. Linear is exact: the game moves in a
 * straight line within a tick.
 */
export function sampleAt(series: readonly number[], time: number): number {
  const tick = Math.floor(time);
  if (tick >= series.length - 1) return series[series.length - 1];
  return series[tick] + (time - tick) * (series[tick + 1] - series[tick]);
}

/**
 * Closest approach of the flight path to a point, measured per segment.
 *
 * Checking only tick positions would miss fast projectiles that pass the target between
 * ticks.
 */
export interface Approach {
  /** Fractional tick of closest approach. */
  readonly tick: number;
  /** The point on the swept path nearest the target. */
  readonly point: Vec3;
  /** Distance in blocks from that point to the target. */
  readonly distance: number;
}

export function closestApproach(path: readonly Vec3[], target: Vec3): Approach {
  let best: Approach = {
    tick: 0,
    point: path[0],
    distance: dist(path[0], target),
  };
  for (let tick = 0; tick + 1 < path.length; tick++) {
    const from = path[tick];
    const to = path[tick + 1];
    const step: Vec3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const lenSq = step[0] * step[0] + step[1] * step[1] + step[2] * step[2];
    // Degenerate (stationary) segment: the endpoint check above/below already covers it.
    const along =
      lenSq === 0
        ? 0
        : clamp01(
            ((target[0] - from[0]) * step[0] +
              (target[1] - from[1]) * step[1] +
              (target[2] - from[2]) * step[2]) /
              lenSq,
          );
    const point: Vec3 = [from[0] + along * step[0], from[1] + along * step[1], from[2] + along * step[2]];
    const distance = dist(point, target);
    if (distance < best.distance) best = { tick: tick + along, point, distance };
  }
  return best;
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function dist(from: Vec3, to: Vec3): number {
  return Math.hypot(from[0] - to[0], from[1] - to[1], from[2] - to[2]);
}

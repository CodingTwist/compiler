// Points fixed to a body, and rope-like springs pulling on them.
import { math } from "@helix-mc/helix";
import type { FunctionContext, Score, ScoreVec3 } from "@helix-mc/helix";
import { type RigidState } from "./state";
import { halfExtents } from "./world";

/** A spot on a body in half edges from its centre: [0, 1, 0] is the middle of its top face. */
export type LocalPoint = readonly [number, number, number];

/** Writes where `local` on the executing body is in the world. */
export function pointOnBody(
  state: RigidState,
  asBody: FunctionContext,
  local: LocalPoint,
  into: ScoreVec3,
): void {
  const halfEdges = [0, 1, 2].map((axis) => state.vector(`h${axis}`));
  halfExtents(state, halfEdges);
  const [x, y, z] = local;
  math`${state.body.pos} + ${x} * ${halfEdges[0]} + ${y} * ${halfEdges[1]} + ${z} * ${halfEdges[2]}`.into(
    into,
    asBody,
  );
}

/** Fastest the rope reels in its stretch (blocks/tick), so a sudden long stretch can't fling the body. */
const MAX_TAKE_UP = 0.1;

/** What {@link spring} pulls with. */
export interface SpringOptions {
  /** The fixed end. */
  readonly anchor: ScoreVec3;
  /** Length below which it goes slack, like a rope. */
  readonly rest: Score;
  /** Share of the stretch taken back each tick. */
  readonly stiffness: number;
  /** Where it attaches to the body. */
  readonly attach: LocalPoint;
}

/**
 * Stops the executing body's attach point moving further than `rest` from the anchor, like a
 * rope. It cancels the outward speed the point will have next tick, gravity included, rather
 * than pulling with a force, so the body swings instead of bouncing on the end.
 */
export function spring(
  state: RigidState,
  gravity: number,
  asBody: FunctionContext,
  options: SpringOptions,
  input: { point: ScoreVec3; impulse: ScoreVec3 },
): void {
  const { pos, vel, spin, invMass: im, invInertia: ii } = state.body;
  const fromAnchor = state.vector("spring_d");
  const len = state.scalar("spring_len");
  pointOnBody(state, asBody, options.attach, input.point);
  math`${input.point} - ${options.anchor}`.into(fromAnchor, asBody);
  math`len(${fromAnchor})`.into(len, asBody);
  asBody.if(len.greaterThan(options.rest), (asBodyTaut) => {
    const fromCentre = state.vector("spring_r");
    const arm = state.vector("spring_arm");
    const out = state.scalar("spring_out");
    math`${input.point} - ${pos}`.into(fromCentre, asBodyTaut);
    math`(${vel} - vec(0, ${gravity}, 0) + cross(${spin}, ${fromCentre})) · ${fromAnchor} / ${len} + min((${len} - ${options.rest}) * ${options.stiffness}, ${MAX_TAKE_UP})`.into(
      out,
      asBodyTaut,
    );
    asBodyTaut.if(out.greaterThan(0), (asBodyOutward) => {
      // Same effective mass as a contact: a cube's inertia is equal about every axis.
      math`cross(${fromCentre}, ${fromAnchor}) / ${len}`.into(arm, asBodyOutward);
      math`-${fromAnchor} * (${out} / (${len} * (${im} + ${ii} * len2(${arm}))))`.into(
        input.impulse,
        asBodyOutward,
      );
      state.fn.impulse.run();
    });
  });
}

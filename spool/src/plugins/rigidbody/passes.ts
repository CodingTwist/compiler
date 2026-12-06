// Solver passes over the contact slots, and pushing bodies back out of what they sank into.
import { math } from "@helix-mc/helix";
import type { FunctionContext, FunctionRef } from "@helix-mc/helix";
import { VERTICES, type RigidState } from "./state";
import type { RigidTuning } from "./tuning";

/**
 * Builds `fn`: sweeps over the hit contacts in slots `0..slots`, repeated while impulses still
 * change, at most `passes` times.
 */
export function definePass(
  state: RigidState,
  fn: FunctionRef,
  slots: number,
  passes: number,
): void {
  const applied = state.count("applied");
  const sweep = (asBody: FunctionContext) => {
    applied.set(0);
    for (let slot = 0; slot < slots; slot++)
      asBody.if(state.contact(slot).hit.equal(1), () => state.fn.solve[slot].run());
  };
  // The first sweep always runs, so only the later ones check the flag.
  fn.build((asBody) => {
    asBody.allow(
      "chain-limit",
      "worst case has every contact slot hit on every pass; a body touches a few, and passes stop once impulses settle",
    );
    sweep(asBody);
    if (passes > 1) asBody.while(applied.equal(1), sweep, { max: passes - 1 });
  });
}

/**
 * Pushes the executing body out of the blocks it sank into.
 *
 * World normals are axis-aligned, so the push is the deepest contact per axis and sign;
 * pushing contact by contact would overshoot when four corners share a face.
 */
export function resolvePenetration(
  state: RigidState,
  tuning: RigidTuning,
  asBody: FunctionContext,
): void {
  const up = state.vector("push_pos");
  const down = state.vector("push_neg");
  up.components.forEach((sc) => sc.set(0));
  down.components.forEach((sc) => sc.set(0));
  for (let slot = 0; slot < VERTICES; slot++) {
    const contact = state.contact(slot);
    asBody.if(contact.hit.equal(1), (asBodyHit) =>
      contact.normal.components.forEach((component, axis) => {
        const [upPush, downPush] = [up.components[axis], down.components[axis]];
        asBodyHit.if(component.greaterThan(0), () => math`max(${upPush}, ${contact.depth})`.into(upPush));
        asBodyHit.if(component.lessThan(0), () => math`max(${downPush}, ${contact.depth})`.into(downPush));
      }),
    );
  }
  math`${state.body.pos} + max(${up} - ${tuning.slop}, 0) - max(${down} - ${tuning.slop}, 0)`.into(
    state.body.pos,
  );
}

/**
 * Pushes this body and the other apart along the deepest body-body contact, split by inverse
 * mass. Only the deepest, for the same overshoot reason as {@link resolvePenetration}.
 */
export function resolvePairPenetration(
  state: RigidState,
  tuning: RigidTuning,
  asBody: FunctionContext,
): void {
  const depth = state.scalar("pp_d");
  const normal = state.vector("pp_n");
  const oim = state.scalar("pp_oim");
  depth.set(tuning.slop);
  for (let slot = VERTICES; slot < VERTICES * 3; slot++) {
    const contact = state.contact(slot);
    asBody.if(contact.hit.equal(1), (asBodyHit) =>
      asBodyHit.if(contact.depth.greaterThan(depth), () => {
        depth.assign(contact.depth);
        normal.assign(contact.normal);
        oim.assign(contact.oim);
      }),
    );
  }
  const { pos, invMass: im } = state.body;
  asBody.if(depth.greaterThan(tuning.slop), () => {
    // Left unstored: storing it would round the share before it's split.
    const push = math`${normal} * (${depth} - ${tuning.slop}) / (${im} + ${oim})`;
    math`${pos} + ${push} * ${im}`.into(pos);
    math`${state.other.pos} - ${push} * ${oim}`.into(state.other.pos);
  });
}

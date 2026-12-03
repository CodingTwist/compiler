// Body-body collisions: find nearby bodies, find contacts, solve them with the world contacts.
import { EntityType, Range, Selector, math } from "@helix-mc/helix";
import type { FunctionContext } from "@helix-mc/helix";
import { VERTICES, type RigidState } from "./state";
import { defineAxes, findContacts, ownBox } from "./sat";
import { prepareContact } from "./solve";
import { resolvePairPenetration } from "./passes";
import { halfExtents } from "./world";
import { wake } from "./body";
import type { RigidTuning } from "./tuning";

const SELF_TAG = "rb.self";

/**
 * Checks the executing body against every other body near enough to touch. Run as the body,
 * after its world contacts are solved, so both kinds of contact are solved together.
 */
export function collidePairs(
  state: RigidState,
  tuning: RigidTuning,
  asBody: FunctionContext,
): void {
  const self = asBody.self;
  // Cubes can touch while their centres are up to a diagonal apart, plus a tick of movement.
  const reach = tuning.maxSize * Math.sqrt(3) + 0.5;
  self.tags.add(SELF_TAG);
  ownBox(state).centre.assign(state.body.pos);
  ownBox(state).half.assign(state.body.half);
  asBody
    .execute()
    .at(asBody.self)
    .as(state.bodies().notTag(SELF_TAG).distance(Range.atMost(reach)))
    .run(() => state.fn.pair.run());
  asBody.self.tags.remove(SELF_TAG);
}

/**
 * Builds `pair/check` (run as the other body) and `pair/solve` (run back as this body).
 */
export function definePairs(state: RigidState, tuning: RigidTuning): void {
  const other = state.other;
  const hits = state.count("pair_hits");
  defineAxes(state, tuning);

  state.fn.pair.build((asOther) => {
    const { body } = state;
    other.pos.assign(body.pos);
    other.vel.assign(body.vel);
    other.spin.assign(body.spin);
    other.half.assign(body.half);
    other.invMass.assign(body.invMass);
    other.invInertia.assign(body.invInertia);
    other.sleeping.assign(body.sleeping);
    other.support.assign(body.support);
    other.wake.set(0);
    halfExtents(state, other.axes);
    hits.set(0);

    for (let vertex = 0; vertex < VERTICES; vertex++) {
      const mine = state.contact(VERTICES + vertex);
      const theirs = state.contact(2 * VERTICES + vertex);
      const [sx, sy, sz] = [vertex & 1, vertex & 2, vertex & 4].map((bit) =>
        bit ? 1 : -1,
      );
      mine.hit.set(0);
      theirs.hit.set(0);
      mine.point.assign(state.contact(vertex).point);
      math`${other.pos} + ${sx} * ${other.axes[0]} + ${sy} * ${other.axes[1]} + ${sz} * ${other.axes[2]}`.into(
        theirs.point,
      );
    }
    findContacts(state, asOther);

    asOther.if(hits.greaterThan(0), (asOtherTouching) => {
      const me = Selector.allEntities()
        .type(EntityType.ITEM_DISPLAY)
        .tag(SELF_TAG)
        .limit(1);
      me.forEach(() => state.fn.pairSolve.run(), { at: false });
      body.pos.assign(other.pos, asOtherTouching);
      body.vel.assign(other.vel, asOtherTouching);
      body.spin.assign(other.spin, asOtherTouching);
      asOtherTouching.if(other.wake.equal(1), (asOtherWoken) =>
        wake(state, asOtherWoken),
      );
    });
  });

  state.fn.pairSolve.build((asBody) => {
    for (let slot = VERTICES; slot < 3 * VERTICES; slot++) {
      asBody.if(state.contact(slot).hit.equal(1), (asBodyHit) =>
        prepareContact(state, tuning, asBodyHit, slot),
      );
    }
    state.fn.pairPass.run();
    resolvePairPenetration(state, tuning, asBody);
  });
}

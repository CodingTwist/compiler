// Contact response: accumulated velocity impulses with friction, for world and body-body slots.
import { and, math, or } from "@helix-mc/helix";
import type { FunctionContext, MathExpr, Score, ScoreVec3 } from "@helix-mc/helix";
import { isPaired, type RigidState } from "./state";
import type { RigidTuning } from "./tuning";

type Contact = ReturnType<RigidState["contact"]>;

/** Velocity of the contact point on this body, relative to the other body's for a paired slot. */
function relativeVelocity(
  state: RigidState,
  contact: Contact,
  paired: boolean,
): MathExpr {
  const own = math`${state.body.vel} + cross(${state.body.spin}, ${contact.r})`;
  if (!paired) return own;
  const { vel, spin } = state.other;
  return math`${own} - (${vel} + cross(${spin}, ${contact.ro}))`;
}

/**
 * Inverse effective mass of the contact along `dir`, where `dir / len` is a unit vector.
 *
 * A cube's inertia is the same about every axis, so this is `invMass + invInertia·|rxd|^2` for
 * each body - no contact-frame matrices needed.
 */
function inverseMass(
  state: RigidState,
  contact: Contact,
  dir: ScoreVec3,
  len: Score | number,
  paired: boolean,
): MathExpr {
  const arm = state.vector("arm");
  const { invMass: im, invInertia: ii } = state.body;
  math`cross(${contact.r}, ${dir}) / ${len}`.into(arm);
  const own = math`${im} + ${ii} * len2(${arm})`;
  if (!paired) return own;
  const oarm = state.vector("oarm");
  math`cross(${contact.ro}, ${dir}) / ${len}`.into(oarm);
  return math`${own} + ${contact.oim} + ${contact.oii} * len2(${oarm})`;
}

/**
 * Readies a fresh contact for solving: lever arms, effective mass along the normal, bounce
 * target, and zeroed accumulated impulses. Run as the body, once the contact is found.
 */
export function prepareContact(
  state: RigidState,
  tuning: RigidTuning,
  asBody: FunctionContext,
  slot: number,
): void {
  const contact = state.contact(slot);
  const paired = isPaired(slot);
  const other = state.other;
  const vn = state.scalar("vn");
  math`${contact.point} - ${state.body.pos}`.into(contact.r);
  if (paired) math`${contact.point} - ${other.pos}`.into(contact.ro);
  math`${relativeVelocity(state, contact, paired)} · ${contact.normal}`.into(vn);

  if (paired) {
    const upward = contact.normal.y.greaterThan(0.5);
    contact.oim.assign(other.invMass);
    contact.oii.assign(other.invInertia);
    // Resting on a grounded, sleeping or frozen body treats it as ground, or stacks sink and jitter.
    asBody.if(or(other.sleeping.atLeast(1), and(other.support.atLeast(3), upward)), () => {
      contact.oim.set(0);
      contact.oii.set(0);
    });
    asBody.if(and(other.sleeping.equal(1), vn.lessThan(-tuning.bounceBelow)), () => {
      contact.oim.assign(other.invMass);
      contact.oii.assign(other.invInertia);
      other.wake.set(1);
    });
    asBody.if(upward, () => state.count("hits").add(1));
  }
  inverseMass(state, contact, contact.normal, 1, paired).into(contact.kn);

  // Bounce only on real impacts, so resting contacts don't jitter.
  contact.target.set(0);
  asBody.if(vn.lessThan(-tuning.bounceBelow), () =>
    math`-${vn} * ${tuning.restitution}`.into(contact.target),
  );
  contact.acc.set(0);
  contact.friction.components.forEach((component) => component.set(0));
}

/**
 * Builds `contact/solve_<slot>`: one sequential-impulse step for contact `slot`.
 *
 * The normal impulse accumulates and is clamped at zero (contacts push, never pull), and
 * friction accumulates and is clamped to u*that, so repeated passes converge on the answer
 * where all contacts share the load instead of the first one taking it all.
 */
export function defineSolve(state: RigidState, tuning: RigidTuning, slot: number): void {
  const contact = state.contact(slot);
  const paired = isPaired(slot);
  const { vel, spin, invMass: im, invInertia: ii } = state.body;
  state.fn.solve[slot].build((asBody) => {
    const vp = state.vector("vp");
    const vn = state.scalar("vn");
    const old = state.scalar("acc_old");
    const impulse = state.vector("J");
    relativeVelocity(state, contact, paired).into(vp);
    math`${vp} · ${contact.normal}`.into(vn);

    // Normal: lambda = max(lambda + (target - vn)/K, 0), applying only the change.
    old.assign(contact.acc);
    math`max(${contact.acc} + (${contact.target} - ${vn}) / ${contact.kn}, 0)`.into(contact.acc);

    // Friction: push the sliding velocity to zero, keeping |F| <= u*lambda.
    const vt = state.vector("vt");
    const tl = state.scalar("vt_len");
    const prev = state.vector("f_old");
    prev.assign(contact.friction);
    math`${vp} - ${contact.normal} * ${vn}`.into(vt);
    math`len(${vt})`.into(tl);
    asBody.if(tl.greaterThan(0), () => {
      math`${contact.friction} - ${vt} / (${inverseMass(state, contact, vt, tl, paired)})`.into(
        contact.friction,
      );
    });
    const cap = state.scalar("f_cap");
    const fl = state.scalar("f_len");
    math`${contact.acc} * ${tuning.friction}`.into(cap);
    math`len(${contact.friction})`.into(fl);
    asBody.if(fl.greaterThan(cap), () =>
      math`${contact.friction} * ${cap} / ${fl}`.into(contact.friction),
    );

    math`${contact.normal} * (${contact.acc} - ${old}) + ${contact.friction} - ${prev}`.into(impulse);
    math`${vel} + ${impulse} * ${im}`.into(vel);
    math`${spin} + cross(${contact.r}, ${impulse}) * ${ii}`.into(spin);
    if (paired) {
      const other = state.other;
      math`${other.vel} - ${impulse} * ${contact.oim}`.into(other.vel);
      math`${other.spin} - cross(${contact.ro}, ${impulse}) * ${contact.oii}`.into(other.spin);
    }
    // Converged once no impulse moves more than 2 mm/tick.
    const moved = state.scalar("j_sq", 1e6);
    math`len2(${impulse})`.into(moved);
    asBody.if(moved.greaterThan(0.000004), () => state.count("applied").set(1));
  });
}

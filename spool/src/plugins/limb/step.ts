// Feet: body-frame points to world, planting, and stepping to the ground.
import { Detect, Pos, Selector, and, math, not, or } from "@helix-mc/helix";
import type { FunctionContext, FunctionRef, ScoreVec3 } from "@helix-mc/helix";
import { groundBlocks } from "../../ground";
import type { LimbState } from "./state";
import type { Local } from "./types";

/** Blocks a ground probe looks down from two above the body. */
const PROBE_DEPTH = 5;

/**
 * Reads the executing body's position and yaw, off the locator teleported onto it.
 * Through one snapshot, since each entity read costs about 0.3 ms, even on a marker.
 */
export function readBody(state: LimbState, asRoot: FunctionContext): void {
  state.locator.selector().pos.set(Selector.self());
  const body = state.locator.snapshot();
  state.body.set(body.pos, { ctx: asRoot });
  state.yaw.set(body.rotation.yaw, asRoot);
}

/** Writes the world point at `local` (like `^ ^ ^`) from the body into `into`. */
export function toWorld(
  state: LimbState,
  asRoot: FunctionContext,
  [left, up, fwd]: Local,
  into: ScoreVec3,
): void {
  math`${state.body.x} + ${state.cos} * ${left} - ${state.sin} * ${fwd}`.into(
    into.x,
    asRoot,
  );
  math`${state.body.y} + ${up}`.into(into.y, asRoot);
  math`${state.body.z} + ${state.sin} * ${left} + ${state.cos} * ${fwd}`.into(
    into.z,
    asRoot,
  );
}

/** Writes world point `point` into {@link LimbState.local}: measured from the rig's seat, on world axes. */
function toLocal(
  state: LimbState,
  asRoot: FunctionContext,
  point: ScoreVec3,
): void {
  math`${point} - ${state.body}`.into(state.local, asRoot);
  state.local.y.remove(state.opts.mountY ?? 0, asRoot);
}

/** Counts each group's stepping legs and counts down their holds, for the gait gate. */
export function countSteps(state: LimbState, asRoot: FunctionContext): void {
  state.stepping.forEach((count) => count.set(0, asRoot));
  state.held.forEach((hold) =>
    asRoot.if(hold.atLeast(1), (asRootCounting) =>
      hold.remove(1, asRootCounting),
    ),
  );
  state.opts.legs.forEach((leg, legIndex) =>
    asRoot.if(state.legs[legIndex].clock.atLeast(1), (asRootCounting) =>
      state.stepping[leg.group].add(1, asRootCounting),
    ),
  );
}

/** Writes how far the body moved since last poll into {@link LimbState.velocity}. */
export function readVelocity(state: LimbState, asRoot: FunctionContext): void {
  math`${state.body} - ${state.lastBody}`.into(state.velocity, asRoot);
  state.lastBody.assign(state.body, asRoot);
}

/** Sets {@link LimbState.moved} if the body moved or turned, a leg stepped, or it has no bones yet. Call after every leg steps. */
export function readMoved(state: LimbState, asRoot: FunctionContext): void {
  state.moved.set(0, asRoot);
  asRoot.if(
    or(
      ...state.velocity.components.map((axis) => not(axis.equal(0))),
      not(state.yaw.equal(state.lastYaw)),
      ...state.stepping.map((count) => count.atLeast(1)),
      // Bones about to be summoned need this body's frames, not whichever body solved last.
      Detect.noEntity(asRoot.self.tag(state.boned)),
    ),
    (asRootMoved) => void state.moved.set(1, asRootMoved),
  );
  state.lastYaw.assign(state.yaw, asRoot);
}

/** Puts every foot at its rest point, the first time a body is seen. */
export function plant(state: LimbState, asRoot: FunctionContext): void {
  state.lastBody.assign(state.body, asRoot);
  state.opts.legs.forEach((leg, legIndex) => {
    toWorld(state, asRoot, leg.rest, state.legs[legIndex].foot);
    // Set, since an unset score fails `matches 0`.
    state.legs[legIndex].clock.set(0, asRoot);
  });
}

/**
 * `probe_<leg>`: finds the ground under the leg's rest point and starts a step there.
 * A rest point over a drop deeper than the probe, or inside a wall, starts nothing, so the foot stays put.
 * Called from {@link step}, which leaves the world rest point in `world`.
 */
export function buildProbe(
  state: LimbState,
  asRoot: FunctionContext,
  legIndex: number,
): void {
  const { group } = state.opts.legs[legIndex];
  const leg = state.legs[legIndex];
  const loc = state.locator;
  const { through, low } = groundBlocks(state.dp);
  const stepPolls = state.opts.stepPolls ?? 3;
  const lead = state.opts.lead ?? 1.5 * stepPolls;
  const maxLead = 2 * (state.opts.stride ?? 0.9);
  // Ahead by the body's motion, or a walking body outruns feet that land where it was; capped, since a teleport is motion too.
  for (const axis of ["x", "z"] as const)
    math`${state.world[axis]} + clamp(${state.velocity[axis]} * ${lead}, ${-maxLead}, ${maxLead})`.into(
      state.world[axis],
      asRoot,
    );
  math`${state.body.y} + 2`.into(state.world.y, asRoot);
  loc.moveTo(asRoot, state.world);
  // Starting inside a block means a wall two or more high: out of reach, so no step.
  asRoot
    .execute()
    .at(loc.selector())
    .ifBlock(Pos.here(), through)
    .run((asRootOpen) => {
      for (let depth = 0; depth < PROBE_DEPTH; depth++)
        asRootOpen
          .execute()
          .at(loc.selector())
          .ifBlock(Pos.rel(0, -1, 0), through)
          .run(() => void loc.selector().pos.set(Pos.rel(0, -1, 0)));
      asRootOpen
        .execute()
        .at(loc.selector())
        .unlessBlock(Pos.rel(0, -1, 0), through)
        .run((asRootGrounded) => {
          loc.read(asRootGrounded, leg.to);
          math`floor(${leg.to.y})`.into(leg.to.y, asRootGrounded);
          // Low floors put the foot on their top face, not a block up.
          for (const [block, height] of low)
            asRootGrounded
              .execute()
              .ifBlock(Pos.rel(0, -1, 0), block)
              .run(
                (asRootOnLow) => void leg.to.y.remove(1 - height, asRootOnLow),
              );
          leg.from.assign(leg.foot, asRootGrounded);
          leg.clock.set(stepPolls, asRootGrounded);
          state.stepping[group].add(1, asRootGrounded);
        });
    });
}

/** Starts the leg's step if its foot has drifted and the other group is planted, then moves a stepping foot. */
export function step(
  state: LimbState,
  asRoot: FunctionContext,
  legIndex: number,
  probe: FunctionRef,
): void {
  const { rest, group } = state.opts.legs[legIndex];
  const { foot, from, to, clock } = state.legs[legIndex];
  const stride = state.opts.stride ?? 0.9;
  const polls = state.opts.stepPolls ?? 3;
  const lift = state.opts.lift ?? 0.4;
  toWorld(state, asRoot, rest, state.world);
  const { scratch } = state;
  math`(${foot.x} - ${state.world.x}) * (${foot.x} - ${state.world.x}) + (${foot.z} - ${state.world.z}) * (${foot.z} - ${state.world.z})`.into(
    scratch,
    asRoot,
  );
  const free = and(
    clock.equal(0),
    state.stepping[1 - group].equal(0),
    not(state.held[group].atLeast(1)),
  );
  asRoot.if(and(free, scratch.greaterThan(stride * stride)), () => probe.run());
  asRoot.if(clock.atLeast(1), (asRootStepping) => {
    clock.remove(1, asRootStepping);
    math`(${polls} - ${clock}) / ${polls}`.into(scratch, asRootStepping);
    math`${from} + (${to} - ${from}) * ${scratch}`.into(foot, asRootStepping);
    math`${foot.y} + ${lift} * sin(${scratch} * ${Math.PI})`.into(
      foot.y,
      asRootStepping,
    );
    // Landed: sit out the next poll, or this group, checked first, would always step again first.
    asRootStepping.if(clock.equal(0), (asRootLanded) =>
      state.held[group].set(2, asRootLanded),
    );
  });
  toLocal(state, asRoot, foot);
}

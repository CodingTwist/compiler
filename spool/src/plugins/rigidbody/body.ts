// Spawning bodies and pushing them.
import {
  EntityType,
  ItemDisplay,
  Pos,
  Range,
  Selector,
  math,
  Detect,
} from "@helix-mc/helix";
import type {
  FunctionContext,
  ItemValue,
  Quat,
  ScoreVec3,
} from "@helix-mc/helix";
import { type RigidState } from "./state";

/** What {@link spawnBody} summons. */
export interface SpawnOptions {
  /** The item the cube shows; a block item renders as that block. */
  readonly item: ItemValue;
  /** Edge length in blocks. Defaults to 1. */
  readonly size?: number;
  /** Inverse mass: bigger is lighter, 0 never moves. Defaults to 0.8. */
  readonly invMass?: number;
  /** Inverse rotational inertia: bigger spins easier. Defaults to 0.2. */
  readonly invInertia?: number;
  /** Starting orientation as [x, y, z, w], e.g. helix `quat("x", 30)`. */
  readonly rotation?: Quat;
  /** Extra entity tags, so game code can find its own bodies. */
  readonly tags?: readonly string[];
}

/** Summons a body at the current position and seeds its state. */
export function spawnBody(
  state: RigidState,
  asCaller: FunctionContext,
  options: SpawnOptions,
): void {
  const size = options.size ?? 1;
  const [x, y, z, real] = options.rotation ?? [0, 0, 0, 1];
  asCaller.summon(
    ItemDisplay({
      item: options.item.stackNbt(),
      itemDisplay: "none",
      tags: ["rb.body", "rb.new", ...(options.tags ?? [])],
      teleportDuration: 1,
      interpolationDuration: 1,
      transformation: {
        leftRotation: [x, y, z, real],
        rightRotation: [0, 0, 0, 1],
        translation: [0, 0, 0],
        scale: [size, size, size],
      },
    }),
    Pos.here(),
  );
  const fresh = Selector.allEntities()
    .type(EntityType.ITEM_DISPLAY)
    .tag("rb.new")
    .limit(1);
  fresh.forEach(
    (asBody) => {
      const { body } = state;
      body.pos.set(asBody.self.pos, { ctx: asBody });
      for (const vector of [body.vel, body.spin])
        vector.components.forEach((component) => component.set(0, asBody));
      body.qw.set(real, asBody);
      [x, y, z].forEach((part, axis) =>
        body.qv.components[axis].set(part, asBody),
      );
      body.half.set(size / 2, asBody);
      body.invMass.set(options.invMass ?? 0.8, asBody);
      body.invInertia.set(options.invInertia ?? 0.2, asBody);
      state.fn.wake.run();
      asBody.self.tags.remove("rb.new");
    },
    { at: false },
  );
}

/**
 * Builds `impulse`: applies `input.impulse` at world point `input.point` to the
 * executing body and wakes it.
 */
export function defineImpulse(
  state: RigidState,
  input: { point: ScoreVec3; impulse: ScoreVec3 },
): void {
  const { pos, vel, spin, invMass: im, invInertia: ii } = state.body;
  state.fn.impulse.build((asBody) => {
    const arm = state.vector("ir");
    math`${input.point} - ${pos}`.into(arm);
    math`${vel} + ${input.impulse} * ${im}`.into(vel);
    math`${spin} + cross(${arm}, ${input.impulse}) * ${ii}`.into(spin);
    state.fn.wake.run();
  });
}

/** Sleep state of a frozen body: never stepped or woken, and others treat it as ground. */
const FROZEN = 2;

/**
 * Builds `wake`, which clears the sleep flag and primes the motion sum so the body can't fall
 * straight back asleep, and `thaw`, which unfreezes the body and wakes it.
 */
export function defineWake(state: RigidState): void {
  state.fn.thaw.build((asBody) => {
    state.body.sleeping.set(0, asBody);
    state.fn.wake.run();
  });
  // A frozen body stays put until thawed.
  state.fn.wake.build((asBody) => asBody.if(
    Detect.notScore(state.body.sleeping, Range.exactly(FROZEN)),
    (asBodyUnfrozen) => {
      state.body.motion.set(0.01, asBodyUnfrozen);
      state.body.sleeping.set(0, asBodyUnfrozen);
    },
  ));
}

/** Holds `bodies` still, keeping their velocity for {@link thaw}. */
export function freeze(state: RigidState, bodies: Selector): void {
  // ponytail: a frozen body keeps its velocity, so a body resting on it feels that drift; zero it if that shows.
  state.body.sleeping.objective.score(bodies).set(FROZEN);
}

/** Lets the frozen ones among `bodies` move again. */
export function thaw(state: RigidState, bodies: Selector): void {
  bodies
    .score(state.body.sleeping.objective, Range.exactly(FROZEN))
    .forEach(
      () => state.fn.thaw.run(),
      { at: false },
    );
}

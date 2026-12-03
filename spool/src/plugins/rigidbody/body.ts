// Spawning bodies and pushing them.
import {
  EntityType,
  Float,
  ItemDisplay,
  Nbt,
  Pos,
  Range,
  Selector,
  math,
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
      transformation: Nbt({
        left_rotation: [x, y, z, real].map(Float),
        right_rotation: [0, 0, 0, 1].map(Float),
        translation: [0, 0, 0].map(Float),
        scale: [size, size, size].map(Float),
      }),
    }),
    Pos.here(),
  );
  const fresh = Selector.allEntities()
    .type(EntityType.ITEM_DISPLAY)
    .tag("rb.new")
    .limit(1);
  asCaller
    .execute()
    .as(fresh)
    .run((asBody) => {
      const { body } = state;
      body.pos.set(asBody.self.pos, { ctx: asBody });
      for (const vector of [body.vel, body.spin])
        vector.components.forEach((component) => component.set(0, asBody));
      body.qw.set(real, asBody);
      [x, y, z].forEach((part, axis) => body.qv.components[axis].set(part, asBody));
      body.half.set(size / 2, asBody);
      body.invMass.set(options.invMass ?? 0.8, asBody);
      body.invInertia.set(options.invInertia ?? 0.2, asBody);
      wake(state, asBody);
      asBody.self.tags.remove("rb.new");
    });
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
    wake(state, asBody);
  });
}

/** Sleep state of a frozen body: never stepped or woken, and others treat it as ground. */
const FROZEN = 2;

/** Clears the sleep flag and primes the motion sum so the body can't fall straight back asleep. */
export function wake(state: RigidState, asBody: FunctionContext): void {
  // A frozen body stays put until thawed.
  asBody
    .execute()
    .unlessScoreMatches(state.body.sleeping, Range.exactly(FROZEN))
    .run((asBodyUnfrozen) => {
      state.body.motion.set(0.01, asBodyUnfrozen);
      state.body.sleeping.set(0, asBodyUnfrozen);
    });
}

/** Holds the executing body still, keeping its velocity for {@link thaw}. */
export function freeze(state: RigidState, asBody: FunctionContext): void {
  // ponytail: a frozen body keeps its velocity, so a body resting on it feels that drift; zero it if that shows.
  state.body.sleeping.set(FROZEN, asBody);
}

/** Lets a frozen body move again. */
export function thaw(state: RigidState, asBody: FunctionContext): void {
  asBody
    .execute()
    .ifScoreMatches(state.body.sleeping, Range.exactly(FROZEN))
    .run((asBodyFrozen) => {
      state.body.motion.set(0.01, asBodyFrozen);
      state.body.sleeping.set(0, asBodyFrozen);
    });
}

// Spawning bodies and pushing them.
import {
  EntityType,
  Float,
  ItemDisplay,
  Nbt,
  Path,
  Pos,
  Range,
  Selector,
  math,
} from "@helix-mc/helix";
import type { FunctionContext, ItemValue, Quat, ScoreVec3 } from "@helix-mc/helix";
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
  s: RigidState,
  ctx: FunctionContext,
  o: SpawnOptions,
): void {
  const size = o.size ?? 1;
  const [x, y, z, w] = o.rotation ?? [0, 0, 0, 1];
  ctx.summon(
    ItemDisplay({
      item: o.item.stackNbt(),
      itemDisplay: "none",
      tags: ["rb.body", "rb.new", ...(o.tags ?? [])],
      teleportDuration: 1,
      interpolationDuration: 1,
      transformation: Nbt({
        left_rotation: [x, y, z, w].map(Float),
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
  ctx
    .execute()
    .as(fresh)
    .run((b) => {
      const { body } = s;
      body.pos.readEntity(b.self, Path.Entity.Pos, { ctx: b });
      for (const v of [body.vel, body.spin])
        v.components.forEach((c) => c.set(0, b));
      body.qw.set(w, b);
      [x, y, z].forEach((q, i) => body.qv.components[i].set(q, b));
      body.half.set(size / 2, b);
      body.invMass.set(o.invMass ?? 0.8, b);
      body.invInertia.set(o.invInertia ?? 0.2, b);
      wake(s, b);
      b.tag().remove(b.self, "rb.new");
    });
}

/**
 * Builds `impulse`: applies `input.impulse` at world point `input.point` to the
 * executing body and wakes it.
 */
export function defineImpulse(
  s: RigidState,
  input: { point: ScoreVec3; impulse: ScoreVec3 },
): void {
  const { pos, vel, spin, invMass: im, invInertia: ii } = s.body;
  s.fn.impulse.build((ctx) => {
    const r = s.vector("ir");
    math`${input.point} - ${pos}`.into(r);
    math`${vel} + ${input.impulse} * ${im}`.into(vel);
    math`${spin} + cross(${r}, ${input.impulse}) * ${ii}`.into(spin);
    wake(s, ctx);
  });
}

/** Sleep state of a frozen body: never stepped or woken, and others treat it as ground. */
const FROZEN = 2;

/** Clears the sleep flag and primes the motion sum so the body can't fall straight back asleep. */
export function wake(s: RigidState, ctx: FunctionContext): void {
  // A frozen body stays put until thawed.
  ctx
    .execute()
    .unlessScoreMatches(s.body.sleeping, Range.exactly(FROZEN))
    .run((b) => {
      s.body.motion.set(0.01, b);
      s.body.sleeping.set(0, b);
    });
}

/** Holds the executing body still, keeping its velocity for {@link thaw}. */
export function freeze(s: RigidState, ctx: FunctionContext): void {
  // ponytail: a frozen body keeps its velocity, so a body resting on it feels that drift; zero it if that shows.
  s.body.sleeping.set(FROZEN, ctx);
}

/** Lets a frozen body move again. */
export function thaw(s: RigidState, ctx: FunctionContext): void {
  ctx
    .execute()
    .ifScoreMatches(s.body.sleeping, Range.exactly(FROZEN))
    .run((b) => {
      s.body.motion.set(0.01, b);
      s.body.sleeping.set(0, b);
    });
}

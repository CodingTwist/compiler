/**
 * The `rigidbody` plugin: rotating physics cubes, a modern take on SethBling's cbscript physics
 * that does its maths in 26.3's `/compute` instead of fixed-point scoreboard arithmetic.
 *
 *   installKit([rigidbody]);
 *   const rb = dp.rigidbody();
 *   dp.public("drop").build((asCaller) => rb.spawn(asCaller, { item: Item.TARGET, rotation: quat("x", 30) }));
 *
 * Needs 26.3+ (`/compute`). Bodies collide with world blocks and each other; spawn
 * bodies bigger than 1 block with `maxSize` set.
 */
import { Datapack, Range, Selector } from "@helix-mc/helix";
import type { FunctionContext, ScoreVec3 } from "@helix-mc/helix";
import type { KitPlugin } from "../../plugin";
import { createState, SLOTS, VERTICES, type RigidState } from "./state";
import { DEFAULT_TUNING, type RigidTuning } from "./tuning";
import { integrate } from "./integrate";
import { collideWorld, defineDetect, halfExtents, PASSTHROUGH } from "./world";
import { defineSolve } from "./solve";
import { definePass, resolvePenetration } from "./passes";
import { collidePairs, definePairs } from "./pairs";
import { checkSleep, render, RENDER_INIT } from "./render";
import {
  defineImpulse,
  defineWake,
  freeze,
  spawnBody,
  thaw,
  type SpawnOptions,
} from "./body";
import { defineRay, raycast } from "./ray";
import type { Ray } from "../raycast";
import {
  pointOnBody,
  spring,
  type LocalPoint,
  type SpringOptions,
} from "./spring";

export type { RigidTuning } from "./tuning";
export type { SpawnOptions } from "./body";
export type { LocalPoint, SpringOptions } from "./spring";

/** Options for {@link Datapack.rigidbody}. */
export interface RigidOptions extends Partial<RigidTuning> {
  /** Blocks bodies fall through. Defaults to air, water, lava, light and structure voids. */
  readonly passthrough?: readonly string[];
}

/** The handle `dp.rigidbody()` returns. */
export interface RigidBodies {
  /** Summons a body at the current position. */
  spawn(asCaller: FunctionContext, opts: SpawnOptions): void;
  /** Holds `bodies` still until {@link thaw}, even while other bodies keep simulating. */
  freeze(bodies: Selector): void;
  /** Lets the ones among `bodies` held by {@link freeze} move again. */
  thaw(bodies: Selector): void;
  /** Applies {@link input} to the executing body. */
  impulse(asBody: FunctionContext): void;
  /** Where to write an impulse before {@link impulse}: world point and impulse vector. */
  readonly input: { readonly point: ScoreVec3; readonly impulse: ScoreVec3 };
  /** Keeps the executing body within a rope's length of an anchor. Call it after the physics tick. */
  spring(asBody: FunctionContext, opts: SpringOptions): void;
  /** Writes the executing body's three half-edge vectors into scratch and returns them. */
  halfAxes(): ScoreVec3[];
  /** Writes where `local` on the executing body is in the world. */
  pointOnBody(
    asBody: FunctionContext,
    local: LocalPoint,
    into: ScoreVec3,
  ): void;
  /** Runs `onHit` as the nearest body `ray` meets within `range` blocks, with the hit point. */
  raycast(
    asCaller: FunctionContext,
    ray: Ray,
    range: number,
    onHit: (asHit: FunctionContext, point: ScoreVec3) => void,
  ): void;
  /** `@e[tag=rb.body]`. */
  bodies(): Selector;
  /** The executing body's state scores, for game code (position, velocity, ...). */
  readonly body: RigidState["body"];
}

const installed = new WeakMap<Datapack, RigidBodies>();

function defineRigidBodies(dp: Datapack, opts: RigidOptions): RigidBodies {
  const tuning: RigidTuning = { ...DEFAULT_TUNING, ...opts };
  const state = createState(dp);
  const input = { point: state.vector("in_p"), impulse: state.vector("in_j") };

  dp.tag("block", PASSTHROUGH, {
    values: [
      ...(opts.passthrough ?? [
        "#minecraft:air",
        "minecraft:water",
        "minecraft:lava",
        "minecraft:light",
        "minecraft:structure_void",
      ]),
    ],
  });

  state.fn.init.build((asServer) => {
    for (const objective of state.objectives) objective.init();
    asServer.storage(state.render).mergeAll(RENDER_INIT);
  });

  state.fn.tick.build((asServer) => {
    // The locator follows the bodies; summon it next to one if it's missing.
    state
      .bodies()
      .limit(1)
      .forEach((asBody) => state.locator.ensure(asBody));
    state
      .bodies()
      .score(state.body.sleeping.objective, new Range(0, 0))
      .forEach(() => state.fn.step.run(), { at: false });
  });

  state.fn.step.build((asBody) => {
    integrate(state, tuning);
    collideWorld(state, asBody);
    state.fn.solvePass.run();
    collidePairs(state, tuning, asBody);
    resolvePenetration(state, tuning, asBody);
    render(state);
    checkSleep(state, tuning.sleepBelow, asBody);
  });

  // No command moves an entity to score coordinates or sets a display's rotation.
  dp.allow(
    "nbt-write",
    state.fn.step,
    "locator move and render merge: one entity write each, no command form",
  );

  for (let vertex = 0; vertex < VERTICES; vertex++)
    defineDetect(state, tuning, vertex);
  for (let slot = 0; slot < SLOTS; slot++) defineSolve(state, tuning, slot);
  definePass(state, state.fn.solvePass, VERTICES, tuning.passes);
  definePass(state, state.fn.pairPass, SLOTS, tuning.passes);
  definePairs(state, tuning);
  defineImpulse(state, input);
  defineWake(state);
  defineRay(state);

  return {
    spawn: (asCaller, options) => spawnBody(state, asCaller, options),
    freeze: (bodies) => freeze(state, bodies),
    thaw: (bodies) => thaw(state, bodies),
    impulse: () => state.fn.impulse.run(),
    spring: (asBody, options) =>
      spring(state, tuning.gravity, asBody, options, input),
    halfAxes: () => {
      const halfEdges = [0, 1, 2].map((axis) => state.vector(`h${axis}`));
      halfExtents(state, halfEdges);
      return halfEdges;
    },
    pointOnBody: (asBody, local, into) =>
      pointOnBody(state, asBody, local, into),
    raycast: (asCaller, ray, range, onHit) =>
      raycast(state, asCaller, ray, range, onHit),
    input,
    bodies: state.bodies,
    body: state.body,
  };
}

declare module "@helix-mc/helix" {
  interface Datapack {
    /** Installs the rigid-body engine (once per pack; later options are ignored) and returns its handle. */
    rigidbody(opts?: RigidOptions): RigidBodies;
  }
}

/** Installs `dp.rigidbody()`: rotating physics cubes (26.3+). */
export const rigidbody: KitPlugin = {
  name: "rigidbody",
  install() {
    Datapack.prototype.rigidbody = function (
      this: Datapack,
      opts: RigidOptions = {},
    ) {
      // Asked for on every call, not just the first, so the pack sees each use.
      const home = this.root.plugin("rigidbody");
      const existing = installed.get(this.root);
      if (existing) return existing;
      const rb = defineRigidBodies(home, opts);
      installed.set(this.root, rb);
      return rb;
    };
  },
};

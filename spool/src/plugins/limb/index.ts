import { Detect } from "@helix-mc/helix";
/**
 * The `limb` plugin: legs of block displays that plant their feet on the ground and bend by FABRIK.
 *
 *   const legs = limb(dp.group("spider"), { name: "spider", legs, bones: [1, 1.2], block: Block.BLACK_CONCRETE });
 *   // each poll, as and at the mob, before the rig faces it:
 *   legs.tick(asServer);
 *
 * Feet stay put in the world and step, a gait group at a time, when the body walks away from
 * them. Bones ride the mob's rig root, so the rig's orphan sweep removes them, but keep yaw 0 and
 * are solved on world axes: easing a turn and a frame separately would swing the feet. Needs 26.3.
 */

import type { Datapack } from "@helix-mc/helix";
import { poseBones, resetFrames, storeFrames, summonBones } from "./bone";
import { solve } from "./solve";
import { createState } from "./state";
import { faceBody, turn } from "./turn";
import { buildProbe, countSteps, plant, readBody, readMoved, readVelocity, step } from "./step";
import type { Limb, LimbOptions } from "./types";

export { aimRotation } from "./bone";
export type { Leg, Limb, LimbOptions, Local } from "./types";

/** Legs for `opts`, emitted into `dp`. */
export function limb(dp: Datapack, opts: LimbOptions): Limb {
  const state = createState(dp, opts);
  dp.createFunction("init", "load").build(() => {
    for (const objective of state.objectives) objective.init();
    resetFrames(state);
  });

  const probes = opts.legs.map((_, legIndex) => {
    const ref = dp.createFunction(`probe_${legIndex}`);
    ref.build((asRoot) => buildProbe(state, asRoot, legIndex));
    dp.allow("nbt-read", ref, "locator read, once per step");
    dp.allow("nbt-write", ref, "locator move, once per step");
    return ref;
  });
  const update = dp.createFunction("update");
  update.build((asRoot) => {
    state.locator.ensure(asRoot);
    readBody(state, asRoot);
    // A fresh selector each use, since Selector builders mutate in place.
    const unplanted = () => Detect.noEntity(asRoot.self.tag(state.planted));
    // Faces its own way from the start, rather than turning in from 0.
    asRoot.if(unplanted(), (asRootUnplanted) => void state.facing.assign(state.yaw, asRootUnplanted));
    turn(state, asRoot);
    asRoot.if(
      unplanted(),
      (asRootUnplanted) => {
        plant(state, asRootUnplanted);
        asRootUnplanted.self.tags.add(state.planted);
      },
    );
    readVelocity(state, asRoot);
    countSteps(state, asRoot);
    opts.legs.forEach((_, legIndex) => step(state, asRoot, legIndex, probes[legIndex]));
    readMoved(state, asRoot);
    // A still body's legs solve the same as last poll.
    asRoot.if(state.moved.equal(1), (asRootMoved) =>
      opts.legs.forEach((_, legIndex) => {
        solve(state, asRootMoved, legIndex);
        storeFrames(state, asRootMoved, legIndex);
      }),
    );
  });
  dp.allow(
    "nbt-read",
    update,
    "the locator's Pos and yaw, once per poll for all legs",
  );

  const summon = dp.createFunction("summon_bones");
  summon.build((asRoot) => summonBones(state, asRoot));
  dp.allow(
    "missing-type",
    summon,
    "the rig root's display kind comes from its model; once per body",
  );
  const pose = dp.createFunction("pose");
  pose.build((asRoot) => {
    asRoot.if(Detect.noEntity(asRoot.self.tag(state.boned)), () => summon.run());
    asRoot.if(state.moved.equal(1), (asRootMoved) => faceBody(state, asRootMoved));
    poseBones(state, asRoot);
  });

  return {
    update,
    pose,
    tick() {
      update.run();
      pose.run();
    },
  };
}

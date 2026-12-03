import type { Datapack } from "@helix-mc/helix";
import { createDebugService } from "./debug.service";
import { createRopeService } from "./rope.service";
import { createAttachService } from "./attach.service";
import { createSwingService } from "./swing.service";
import { createReleaseService } from "./release.service";
import { defineController } from "./grapple.controller";
import {
  createAnchorService,
  createConfig,
  createConstants,
  createFunctions,
  createScratch,
  createSelectors,
  createStateRepository,
  defineInit,
} from "./state";
import type { GrappleOptions } from "./state";

/** The public handle {@link Datapack.grapple} returns - just the two entry functions. */
export interface Grapple {
  /**
   * `grapple/start`: raycast an anchor and latch the player. Must run as and at the player.
   */
  readonly start: import("@helix-mc/helix").FunctionRef;
  /** `grapple/stop` - release the executing player (removes the `grappling` tag). */
  readonly stop: import("@helix-mc/helix").FunctionRef;
}

/**
 * Builds the grapple: providers, then services, then lifecycle and controller.
 * Each service gets only the providers it declares, so dependencies are visible here.
 */
export function defineGrapple(dp: Datapack, opts: GrappleOptions): Grapple {
  // --- Providers -------------------------------------------------------------
  const config = createConfig(opts);
  const selectors = createSelectors();
  const scratch = createScratch();
  const consts = createConstants();
  const motion = dp.playerMotion();
  const repo = createStateRepository({ selectors, motion });
  const fn = createFunctions(dp);

  // --- Services --------------------------------------------------------------
  const debug = createDebugService({ scratch, selectors, repo });
  const rope = createRopeService({ scratch, selectors, repo, config, fn });
  const anchor = createAnchorService({ config, selectors, repo });
  const attach = createAttachService({ repo, consts, selectors, scratch });
  const swing = createSwingService({
    repo,
    config,
    consts,
    selectors,
    motion,
    scratch,
    fn,
    debug,
    rope,
  });
  const release = createReleaseService({
    repo,
    consts,
    selectors,
    motion,
    scratch,
  });

  const ray = dp.raycast({
    name: "web",
    maxSteps: config.maxSteps,
    hitOn: config.anchorOn,
    onHit: (asHit) => anchor.place(asHit),
  });

  // --- Lifecycle + controller ------------------------------------------------
  defineInit({ fn, scratch, repo, consts });
  defineController({ fn, selectors, ray, attach, swing, release });
  // Players have no score source for position, so `drive` must read NBT each tick.
  dp.allow("nbt-read", fn.drive, "player Pos has no command source");
  dp.allow(
    "repeated-selector",
    fn.drive,
    "`facing entity` can't bind @s; one typed tagged marker, untagged after",
  );
  dp.allow("nbt-read", fn.start, "once per web fire");
  dp.allow(
    "repeated-selector",
    fn.start,
    "once per web fire; the hit writes into the firing player's scores",
  );

  return { start: fn.start, stop: fn.stop };
}

import type { FunctionContext } from "@helix-mc/helix";
import { DEBUG, LOG } from "./tuning";
import { senseSwingState, solveConstraint } from "./physics";
import type { PlayerMotion } from "../player_motion";
import type { DebugService } from "./debug.service";
import type { RopeService } from "./rope.service";
import { swingScratch } from "./state";
import type {
  Constants,
  GrappleConfig,
  GrappleFunctions,
  GrappleSelectors,
  Scratch,
  StateRepository,
} from "./state";

interface SwingDeps {
  repo: StateRepository;
  config: GrappleConfig;
  consts: Constants;
  selectors: GrappleSelectors;
  motion: PlayerMotion;
  scratch: Scratch;
  fn: GrappleFunctions;
  debug: DebugService;
  rope: RopeService;
}

/**
 * The per-tick pendulum: `drive` (one player) and `constrain` (taut rope
 * solve).
 */
export function createSwingService(deps: SwingDeps) {
  const scratch = swingScratch(deps.scratch);

  // drive - one grappling player's per-tick swing step (run as + at them).
  deps.fn.drive.build((asPlayer) => {
    const releaseWhen = deps.config.releaseWhen;
    if (releaseWhen) asPlayer.if(releaseWhen, () => deps.fn.stop.run()).else(swingStep);
    else swingStep(asPlayer);
  });

  /** One swing step for the executing player. */
  function swingStep(asPlayer: FunctionContext): void {
    senseSwingState(deps, scratch, asPlayer); // position, velocity, vector-to-anchor, dist^2/dot

    if (DEBUG) deps.debug.readout(scratch, asPlayer);
    if (LOG) deps.debug.log(scratch, asPlayer);

    applyRopeImpulse(asPlayer); // rope correction -> player_motion, if taut

    deps.rope.draw(asPlayer); // the visible particle line
  }

  // constrain - the rigid-rope constraint for one taut tick (see physics).
  deps.fn.constrain.build(() => solveConstraint(deps, scratch));

  /**
   * Builds and fires this tick's launch impulse. `applyGlobal` adds to velocity, so:
   *
   * - Start at zero, so a slack tick leaves the player to gravity.
   * - When taut (dist^2 >= ropeLen^2), `constrain` writes the rope correction. Gate on
   *   distance only, since the position trim must still run while moving inward.
   * - Clamp per axis to cap the first yank, then sustain the impulse.
   */
  function applyRopeImpulse(asPlayer: FunctionContext): void {
    const launch = deps.repo.launchVec();

    launch.x.set(0);
    launch.y.set(0);
    launch.z.set(0);

    asPlayer
      .execute()
      .ifScore(scratch.distSq, ">=", deps.repo.ropeLenSqOf())
      .run(() => deps.fn.constrain.run());

    launch.clamp(deps.consts.impulseMin, deps.consts.impulseMax);
    deps.motion.applyGlobal(asPlayer);
  }

  return {
    /** The tick-loop body: drive every grappling player, as + at each. */
    driveAll(asServer: FunctionContext): void {
      asServer
        .execute()
        .as(deps.selectors.grappling())
        .at(deps.selectors.self())
        .run(() => deps.fn.drive.run());
    },
  };
}

/** The per-tick swing service - whatever {@link createSwingService} returns. */
export type SwingService = ReturnType<typeof createSwingService>;

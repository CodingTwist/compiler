import { Unit } from "@helix-mc/helix";
import type { FunctionContext } from "@helix-mc/helix";
import { DEBUG, LOG } from "./tuning";
import { senseSwingState, solveConstraint } from "./physics";
import type { DebugService } from "./debug.service";
import type { RopeService } from "./rope.service";
import type { PlayerMotion } from "../player_motion";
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
  scratch: Scratch;
  fn: GrappleFunctions;
  debug: DebugService;
  rope: RopeService;
  motion: PlayerMotion;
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
    if (releaseWhen)
      asPlayer.if(releaseWhen, () => deps.fn.stop.run()).else(swingStep);
    else swingStep(asPlayer);
  });

  /** One swing step for the executing player. */
  function swingStep(asPlayer: FunctionContext): void {
    senseSwingState(deps, scratch, asPlayer); // position, velocity, vector-to-anchor, dist^2/dot

    if (DEBUG) deps.debug.readout(scratch, asPlayer);
    if (LOG) deps.debug.log(scratch, asPlayer);

    // Gate on distance only: the position trim must still run while moving inward.
    asPlayer.if(scratch.distSq.atLeast(deps.repo.ropeLenSqOf()), () =>
      deps.fn.constrain.run(),
    );

    deps.rope.draw(asPlayer); // the visible particle line
  }

  // constrain - one taut tick: solve the rope, then push. The clamp caps the first yank.
  deps.fn.constrain.build((asPlayer) => {
    const impulse = solveConstraint(deps, scratch);
    impulse.clamp(deps.consts.impulseMin, deps.consts.impulseMax);
    deps.motion.applyGlobal(
      asPlayer.self,
      impulse.scaled(Unit.TEN_THOUSANDTHS),
    );
  });

  return {
    /** The tick-loop body: drive every grappling player, as + at each. */
    driveAll(asServer: FunctionContext): void {
      deps.selectors.grappling().forEach(() => deps.fn.drive.run());
    },
  };
}

/** The per-tick swing service - whatever {@link createSwingService} returns. */
export type SwingService = ReturnType<typeof createSwingService>;

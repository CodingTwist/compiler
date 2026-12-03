import type { Datapack, FunctionContext, Score } from "@helix-mc/helix";
import { ScoreTarget } from "@helix-mc/helix";

/** Scoreboard objective holding every area's `active` flag (`#<area> active`). */
export const ACTIVE_OBJECTIVE = "active";

/** Owns the `active` objective and each area's flag score. */
export class ActiveFlags {
  private readonly objective;

  constructor(dp: Datapack) {
    this.objective = dp.objective(ACTIVE_OBJECTIVE);
  }

  /** The flag score for area `name`, e.g. `#vault active`. */
  score(name: string): Score {
    return this.objective.score(ScoreTarget(`#${name}`));
  }

  /** Set an area's initial flag value in `load`. */
  setDefault(asServer: FunctionContext, name: string, active: boolean): void {
    this.score(name).set(active ? 1 : 0);
  }
}

/** Scoreboard objective holding every module's disable switch (`#<module> off`). */
export const OFF_OBJECTIVE = "off";

/**
 * Owns the `off` objective: `#<module> off` is 1 while the module is disabled in game.
 *
 * Never seeded on load, so a disable survives `/reload`; an unset score reads as enabled.
 */
export class ModuleSwitches {
  private readonly objective;

  constructor(dp: Datapack) {
    this.objective = dp.objective(OFF_OBJECTIVE);
  }

  /** The switch score for module `name`, e.g. `#physics off`. */
  score(name: string): Score {
    return this.objective.score(ScoreTarget(`#${name}`));
  }
}

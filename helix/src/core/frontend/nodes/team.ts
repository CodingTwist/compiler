import type { FunctionContext } from "../context";
import type { Detector } from "../detect";
import type { Selector } from "./selector/selector";
import type { Team } from "../../values/team";
import { emitInto } from "./item-slot";

/**
 * The team of some entities. Verbs emit into the ambient context; pass `ctx` to override.
 *
 *   const red = dp.team("red", { color: Color.RED });
 *   asCaller.self.team.join(red);
 */
export class TeamRef {
  constructor(readonly target: Selector) {}

  /** `team join`. */
  join(team: Team, asCaller?: FunctionContext): this {
    emitInto(asCaller, "team").team().join(team, this.target);
    return this;
  }

  /** `team leave`. */
  leave(asCaller?: FunctionContext): this {
    emitInto(asCaller, "team").team().leave(this.target);
    return this;
  }

  /** Holds when any matched entity is on `team`. */
  is(team: Team): Detector {
    return (chain) => void chain.ifEntity(this.target.copy().onTeam(team));
  }
}

import type { FunctionContext } from "../context";
import type { Detector } from "../detect";
import type { Selector } from "./selector/selector";
import type { Advancement } from "../../values/resource.generated";
import { emitInto } from "./item-slot";

/**
 * The advancements of some players. Verbs emit into the ambient context; pass `ctx` to override.
 *
 *   asCaller.self.advancements.revoke(dp.advancement("used_wand"));
 */
export class AdvancementsRef {
  constructor(readonly target: Selector) {}

  /** `advancement grant only`: one `criterion`, or the whole advancement. */
  grant(adv: Advancement, criterion?: string, asCaller?: FunctionContext): this {
    this.target.buildPlayers("advancements.grant");
    emitInto(asCaller, "advancements")
      .advancement()
      .grantOnly(this.target, adv, criterion);
    return this;
  }

  /** `advancement revoke only`: one `criterion`, or the whole advancement. */
  revoke(adv: Advancement, criterion?: string, asCaller?: FunctionContext): this {
    this.target.buildPlayers("advancements.revoke");
    emitInto(asCaller, "advancements")
      .advancement()
      .revokeOnly(this.target, adv, criterion);
    return this;
  }

  /** Holds when any matched player has completed `adv`. */
  has(adv: Advancement): Detector {
    return (chain) => void chain.ifEntity(this.target.copy().advancement(adv));
  }
}

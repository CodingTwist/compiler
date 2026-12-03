// Weighted random ability picks, gated by per-ability cooldowns.
import { Range, math } from "@helix-mc/helix";
import type { FunctionContext, FunctionRef } from "@helix-mc/helix";
import type { ModuleScope } from "../../core/module.interface";
import type { Phase } from "../builder";
import { BossFight } from "./fight";

const MAX_INT = 2147483647;

/** Ability rolls for {@link BossModule}. */
export class BossAbilities extends BossFight {
  /** Sums the weights of ready abilities and calls the picker if any are ready. */
  protected rollAbility(
    asBoss: FunctionContext,
    phase: Phase,
    pick: FunctionRef,
  ): void {
    const total = this.score("total");
    total.set(0);
    for (const ability of phase.abilities) {
      asBoss.if(this.cooldown(phase, ability).matches(Range.atMost(0)), (asBossReady) =>
        total.add(ability.weight ?? 1, asBossReady),
      );
    }
    asBoss.if(total.matches(Range.atLeast(1)), () => pick.run());
  }

  /**
   * Picks a ready ability by weight.
   *
   * `random value` needs a build-time range, so roll the full int range and take it modulo the live
   * total. The bias is negligible.
   */
  protected picker(scope: ModuleScope, phase: Phase): FunctionRef {
    const roll = this.score("roll");
    const picked = this.score("pick");

    const tries = phase.abilities.map((ability) => {
      const fire = scope.fn(`${phase.label}/${ability.name}`, (asBoss) => {
        picked.set(1);
        this.cooldown(phase, ability).set(ability.cooldown);
        ability.body(asBoss);
      });
      return scope.fn(`${phase.label}/try_${ability.name}`, (asBoss) => {
        roll.remove(ability.weight ?? 1);
        asBoss.if(roll.matches(Range.atMost(0)), () => fire.run());
      });
    });

    return scope.fn(`${phase.label}/pick`, (asBoss) => {
      asBoss
        .execute()
        .storeResultScore(roll)
        .run((asBossRolling) => asBossRolling.emit(asBossRolling.random(0, MAX_INT)));
      // 1..total; each ability subtracts its weight in `try_*` until the roll hits zero.
      math`${roll} % ${this.score("total")} + 1`.into(roll, asBoss);
      picked.set(0);
      phase.abilities.forEach((ability, i) => {
        asBoss
          .execute()
          .ifScoreMatches(picked, Range.exactly(0))
          .ifScoreMatches(this.cooldown(phase, ability), Range.atMost(0))
          .run(() => tries[i].run());
      });
    });
  }
}

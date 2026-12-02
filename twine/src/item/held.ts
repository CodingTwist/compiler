// The one holding check for the whole pack: players holding any @WhileHeld item route to that item's handlers.
import {
  Item,
  Range,
  Selector,
  Slot,
  asItem,
  holdingPredicate,
} from "@helix-mc/helix";
import type {
  Datapack,
  FunctionContext,
  FunctionRef,
  ItemLike,
} from "@helix-mc/helix";
import type { ModuleRef } from "../core/module.interface";
import type { GateCheck } from "../core/factory/switches";

/** A `@WhileHeld` body, wired in its module's register and run from {@link buildHeld}. */
export interface HeldHandler {
  ref: ModuleRef;
  item: ItemLike;
  exact?: boolean;
  fn: FunctionRef;
}

/**
 * Builds `twine/held`: one `@a` scan for holders of any handled item, then each handler behind
 * its item and its module's gates.
 *
 * The scan only checks the held item's id against a tag, so a player holding none of them costs
 * one `if items`. The route checks each item exactly.
 */
export function buildHeld(
  dp: Datapack,
  handlers: HeldHandler[],
  checksOf: (ref: ModuleRef) => GateCheck[],
): void {
  if (!handlers.length) return;
  const holding = handlers.map((h) =>
    holdingPredicate(dp, h.item, { exact: h.exact }),
  );
  const ids = [...new Set(handlers.map((h) => asItem(h.item).baseId()))];
  const held = dp.itemTag(
    "twine/held",
    ids.map((id) => Item.of(id)),
  );
  const one = Range.exactly(1);
  const twine = dp.root.group("twine");
  const route = twine
    .createFunction("held/route")
    .build((ctx: FunctionContext) => {
      handlers.forEach((h, i) => {
        let run = ctx.execute().ifPredicate(holding[i]);
        for (const { score, blockedAt1 } of checksOf(h.ref))
          run = blockedAt1
            ? run.unlessScoreMatches(score, one)
            : run.ifScoreMatches(score, one);
        run.run(() => h.fn.run());
      });
    });
  twine.createFunction("held", "tick").build((ctx) =>
    ctx
      .execute()
      .as(Selector.allPlayers())
      .run((b) =>
        b.if(b.self.slot(Slot.MAINHAND).has(held), (c) =>
          c
            .execute()
            .at(c.self)
            .run(() => route.run()),
        ),
      ),
  );
}

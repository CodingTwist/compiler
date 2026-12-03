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
  const holding = handlers.map((handler) =>
    holdingPredicate(dp, handler.item, { exact: handler.exact }),
  );
  const ids = [
    ...new Set(handlers.map((handler) => asItem(handler.item).baseId())),
  ];
  const held = dp.itemTag(
    "twine/held",
    ids.map((id) => Item.of(id)),
  );
  const one = Range.exactly(1);
  const twine = dp.root.group("twine");
  const route = twine
    .createFunction("held/route")
    .build((asPlayer: FunctionContext) => {
      handlers.forEach((handler, i) => {
        let run = asPlayer.execute().ifPredicate(holding[i]);
        for (const { score, blockedAt1 } of checksOf(handler.ref))
          run = blockedAt1
            ? run.unlessScoreMatches(score, one)
            : run.ifScoreMatches(score, one);
        run.run(() => handler.fn.run());
      });
    });
  twine.createFunction("held", "tick").build((asServer) =>
    Selector.allPlayers().forEach(
      (asPlayer) =>
        asPlayer.if(
          asPlayer.self.slot(Slot.MAINHAND).has(held),
          (asPlayerHolding) =>
            asPlayerHolding
              .execute()
              .at(asPlayerHolding.self)
              .run(() => route.run()),
        ),
      { at: false },
    ),
  );
}

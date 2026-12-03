// A shapeless recipe that undoes crafts made from the wrong items (vanilla recipes only match the
// item id, so any custom item on the same base would do).
import {
  Item,
  RecipeDef,
  Selector,
  Time,
  Trigger,
  asItem,
} from "@helix-mc/helix";
import type { Datapack, ItemLike, RecipeRef } from "@helix-mc/helix";

/**
 * Registers `name`, a shapeless recipe making `count` of `output` from `inputs`, and the events
 * in `dp` that undo a craft whose grid didn't hold every one of `inputs`. One per group, since the
 * events' names are fixed.
 *
 *   guardedRecipe(dp, "refined_scrap", [Scrap, Scrap, Scrap, Scrap], itemOf(RefinedScrap).item)
 */
export function guardedRecipe(
  dp: Datapack,
  name: string,
  inputs: ItemLike[],
  output: ItemLike,
  count = 1,
): RecipeRef {
  const items = inputs.map(asItem);
  const bases = items.map((i) => i.bare());
  const out = asItem(output);
  const recipe = dp.recipe(name, RecipeDef.shapeless(bases, out, count));
  // Every craft counts as pending and only the right input counts as ok; the gap is undone a
  // tick later, since the two rewards run in no set order.
  const pending = dp.objective(`${name}.pending`);
  const ok = dp.objective(`${name}.ok`);
  const left = pending.score(Selector.self());
  // ponytail: refunds bare base items, so a wrong custom input comes back plain; crafters skip the check.
  const check = dp.createFunction("check").build((asServer) =>
    Selector.allPlayers().forEach(
      (asPlayerEach) => {
        left.minus(ok.score(asPlayerEach.self));
        asPlayerEach.while(left.greaterThan(0), (asPlayerOwed) => {
          asPlayerOwed.self.inventory.clear(out, count);
          for (const back of bases) asPlayerOwed.self.inventory.give(back);
          left.remove(1);
        });
        left.reset();
        ok.score(asPlayerEach.self).reset();
      },
      { at: false },
    ),
  );
  dp.event("crafted", Trigger.recipeCrafted(recipe), (asPlayer) => {
    pending.score(asPlayer.self).add(1);
    asPlayer.schedule().functionAppend(check, Time(1));
  });
  dp.event("crafted_ok", Trigger.recipeCrafted(recipe, ...items), (asPlayer) =>
    ok.score(asPlayer.self).add(1),
  );
  return recipe;
}

// Crafting recipes that turn one variant of an item into another, with a check that undoes
// crafts made from the wrong input (vanilla recipes only match the item id).
import { Item, RecipeDef, Selector, Time, Trigger } from "helix";
import type { Datapack } from "helix";
import type { CustomItemMeta, VariantParts } from "./types";

/**
 * Registers each of `meta.variantRecipes`: the recipe `<name>_<to>`, and under `<name>/<to>/` the
 * events that check what went in.
 */
export function registerVariantRecipes(dp: Datapack, meta: CustomItemMeta, item: Item, variant: (key: string) => VariantParts): void {
  for (const [to, { from, with: extra }] of Object.entries(meta.variantRecipes ?? {})) {
    const g = dp.group(to);
    const input = variant(String(from)).item;
    const output = variant(to).item;
    const base = Item(item.baseId());
    const recipe = g.recipe(`${meta.name}_${to}`, RecipeDef.shapeless([base, ...extra], output));
    // Every craft counts as pending and only the right input counts as ok; the gap is undone a
    // tick later, since the two rewards run in no set order.
    const pending = g.objective(`${meta.name}.${to}.pending`);
    const ok = g.objective(`${meta.name}.${to}.ok`);
    const left = pending.score(Selector.self());
    // ponytail: refunds a bare base item, so a wrong variant comes back plain; crafters skip the check.
    const check = g.createFunction("check").build((ctx) =>
      ctx
        .execute()
        .as(Selector.allPlayers())
        .run((p) => {
          left.minus(ok.score(p.self));
          p.while(left.greaterThan(0), (b) => {
            b.clear(b.self, output, 1);
            for (const back of [base, ...extra]) b.playerGive(b.self, back);
            left.remove(1);
          });
          left.reset();
          ok.score(p.self).reset();
        }),
    );
    g.event("crafted", Trigger.recipeCrafted(recipe), (ctx) => {
      pending.score(ctx.self).add(1);
      ctx.schedule().functionAppend(check, Time(1));
    });
    g.event("crafted_ok", Trigger.recipeCrafted(recipe, input), (ctx) => ok.score(ctx.self).add(1));
  }
}

// Crafting recipes that turn one variant of an item into another.
import type { Datapack } from "@helix-mc/helix";
import { guardedRecipe } from "./guarded-recipe";
import type { CustomItemMeta, VariantParts } from "./types";

/** Registers each of `meta.variantRecipes` as the guarded recipe `<to>/<name>_<to>`. */
export function registerVariantRecipes(
  dp: Datapack,
  meta: CustomItemMeta,
  variant: (key: string) => VariantParts,
): void {
  for (const [to, { from, with: extra }] of Object.entries(
    meta.variantRecipes ?? {},
  ))
    guardedRecipe(
      dp.group(to),
      `${meta.name}_${to}`,
      [variant(String(from)).item, ...extra],
      variant(to).item,
    );
}

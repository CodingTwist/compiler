// Lowers an `EnchantmentDef` to enchantment JSON for a version.
import type { VersionProfile } from "../../../versions/profile";
import type { EnchantmentCost, EnchantmentDef } from "../../values/enchantment";
import type { Ingredient } from "../../values/recipe";
import { textJson } from "./item/text";
import { checkGate, dataJson } from "./data-json";
import { ingredientId } from "./recipe";

const ids = (x: Ingredient | readonly Ingredient[]) =>
  Array.isArray(x) ? x.map(ingredientId) : ingredientId(x as Ingredient);
const cost = (c: EnchantmentCost = { base: 1, perLevelAboveFirst: 0 }) => ({
  base: c.base,
  per_level_above_first: c.perLevelAboveFirst,
});

/** Components that aren't in every version enchantments are. */
const SINCE = { postPiercingAttack: "1.21.11" } as const;

/** The enchantment file for `def` on `v`. */
export function enchantmentJson(
  def: EnchantmentDef,
  v: VersionProfile,
): unknown {
  checkGate({ since: "1.21" }, "a data-driven enchantment", v);
  const effects: Record<string, unknown> = {};
  for (const [key, x] of Object.entries(def.effects ?? {})) {
    if (x === undefined) continue;
    const since = SINCE[key as keyof typeof SINCE];
    if (since) checkGate({ since }, key, v);
    const id = `minecraft:${key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}`;
    // Vanilla marks these with an empty object; damage immunity's effect is that dummy too.
    if (x === true) effects[id] = {};
    else if (key === "damageImmunity")
      effects[id] = (dataJson(x, v) as object[]).map((c) => ({
        ...c,
        effect: {},
      }));
    else effects[id] = dataJson(x, v);
  }
  return {
    description:
      typeof def.description === "string"
        ? def.description
        : textJson(def.description),
    ...(def.exclusiveSet && { exclusive_set: dataJson(def.exclusiveSet, v) }),
    supported_items: ids(def.supportedItems),
    ...(def.primaryItems && { primary_items: ids(def.primaryItems) }),
    weight: def.weight ?? 1,
    max_level: def.maxLevel ?? 1,
    min_cost: cost(def.minCost),
    max_cost: cost(def.maxCost),
    anvil_cost: def.anvilCost ?? 1,
    slots: def.slots,
    effects,
  };
}

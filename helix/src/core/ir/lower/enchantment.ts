// Lowers an `EnchantmentDef` to enchantment JSON for a version.
import type { VersionProfile } from "../../../versions/profile";
import type { Conditional, EnchantmentDef, EntityEffect, ValueEffect } from "../../values/enchantment";
import { predicateJson } from "./predicate";
import { ingredientId } from "./recipe";

const valueJson = (e: ValueEffect) => {
  const [op, value] = Object.entries(e)[0];
  return { type: `minecraft:${op}`, value };
};
const entityJson = (e: EntityEffect) => ({ type: "minecraft:ignite", duration: e.ignite });

/** The enchantment file for `def` on `v`. */
export function enchantmentJson(def: EnchantmentDef, v: VersionProfile): unknown {
  const list = <E>(items: Conditional<E>[] | undefined, json: (e: E) => unknown) =>
    items?.map((c) => ({
      effect: json(c.effect),
      ...(c.requirements && { requirements: predicateJson(c.requirements, v) }),
    }));
  const e = def.effects;
  const effects = {
    "minecraft:damage": list(e.damage, valueJson),
    "minecraft:ammo_use": list(e.ammoUse, valueJson),
    "minecraft:projectile_count": list(e.projectileCount, valueJson),
    "minecraft:projectile_spread": list(e.projectileSpread, valueJson),
    "minecraft:projectile_spawned": list(e.projectileSpawned, entityJson),
    "minecraft:crossbow_charge_time": e.crossbowChargeTime && valueJson(e.crossbowChargeTime),
    ...def.rawEffects,
  };
  const cost = { base: 1, per_level_above_first: 0 };
  return {
    description: def.description,
    supported_items: ingredientId(def.supportedItems),
    weight: def.weight ?? 1,
    max_level: def.maxLevel ?? 1,
    min_cost: cost,
    max_cost: cost,
    anvil_cost: def.anvilCost ?? 1,
    slots: def.slots,
    effects: Object.fromEntries(Object.entries(effects).filter(([, x]) => x !== undefined)),
  };
}

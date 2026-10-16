// Lowers an `EnchantmentDef` to enchantment JSON for a version.
import type { VersionProfile } from "../../../versions/profile";
import type { Conditional, EnchantmentDef, EntityEffect, ValueEffect } from "../../values/enchantment";
import { predicateJson } from "./predicate";
import { ingredientId } from "./recipe";

const valueJson = (e: ValueEffect) => {
  const [op, value] = Object.entries(e)[0];
  return { type: `minecraft:${op}`, value };
};
const entityJson = (e: EntityEffect) => {
  if ("ignite" in e) return { type: "minecraft:ignite", duration: e.ignite };
  if ("run" in e) return { type: "minecraft:run_function", function: e.run.render() };
  const x = e.explode;
  return {
    type: "minecraft:explode",
    radius: x.radius,
    block_interaction: x.blockInteraction,
    ...(x.createFire !== undefined && { create_fire: x.createFire }),
    ...(x.knockbackMultiplier !== undefined && { knockback_multiplier: x.knockbackMultiplier }),
    small_particle: { type: x.smallParticle?.render() ?? "minecraft:explosion" },
    large_particle: { type: x.largeParticle?.render() ?? "minecraft:explosion_emitter" },
    sound: x.sound?.render() ?? "minecraft:entity.generic.explode",
  };
};

/** The enchantment file for `def` on `v`. */
export function enchantmentJson(def: EnchantmentDef, v: VersionProfile): unknown {
  const list = <E>(items: (Conditional<E> & { enchanted?: string; affected?: string })[] | undefined, json: (e: E) => unknown) =>
    items?.map((c) => ({
      ...(c.enchanted && { enchanted: c.enchanted, affected: c.affected }),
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
    "minecraft:hit_block": list(e.hitBlock, entityJson),
    "minecraft:post_attack": list(e.postAttack, entityJson),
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

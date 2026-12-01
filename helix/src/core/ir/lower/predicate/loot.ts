// Condition JSON builders for entities and loot context: killer, explosion, enchantments.
import { unsupported } from "../../../../versions/registry";
import type { Id } from "../../../values/id";
import type {
  DamageSourceSpec,
  EntityPredicateSpec,
  EntityTarget,
  PredicateJson,
} from "../../../values/predicate/types";
import { round6 } from "../../../values/transform-math";
import { atLeast, conditionKey, idStr, since } from "./common";
import { renderDamageSource } from "./damage";
import { renderEntitySpec } from "./entity";
import type { VersionProfile } from "../../../../versions/profile";

export const entity = (
  spec: EntityPredicateSpec,
  who: EntityTarget,
  v: VersionProfile,
): PredicateJson => ({
  ...conditionKey(v, "entity_properties"),
  entity: who,
  predicate: renderEntitySpec(spec, v),
});

export const scores = (
  s: Record<string, number | { min?: number; max?: number }>,
  who: EntityTarget,
  v: VersionProfile,
): PredicateJson => ({
  ...conditionKey(v, "entity_scores"),
  entity: who,
  scores: Object.fromEntries(
    Object.entries(s).map(([obj, b]) => [
      obj,
      typeof b === "number" ? b : { min: b.min, max: b.max },
    ]),
  ),
});

export const killedByPlayer = (
  inverse: boolean | undefined,
  v: VersionProfile,
): PredicateJson => ({
  ...conditionKey(v, "killed_by_player"),
  ...(inverse === undefined ? {} : { inverse }),
});

export const survivesExplosion = (v: VersionProfile): PredicateJson =>
  conditionKey(v, "survives_explosion");

export const tableBonus = (
  enchantment: string | Id,
  chances: number[],
  v: VersionProfile,
): PredicateJson => ({
  ...conditionKey(v, "table_bonus"),
  enchantment: idStr(enchantment),
  chances,
});

export const damageSource = (
  spec: DamageSourceSpec,
  v: VersionProfile,
): PredicateJson => ({
  ...conditionKey(v, "damage_source_properties"),
  predicate: renderDamageSource(spec, v),
});

export const enchantmentActive = (
  active: boolean,
  v: VersionProfile,
): PredicateJson => {
  since(v, "1.21", "enchantmentActive");
  return { ...conditionKey(v, "enchantment_active_check"), active };
};

export const randomChanceWithBonus = (
  enchantment: string | Id,
  chance: number,
  perLevel: number,
  v: VersionProfile,
): PredicateJson => {
  const id = idStr(enchantment);
  if (atLeast(v, "1.21")) {
    return {
      ...conditionKey(v, "random_chance_with_enchanted_bonus"),
      enchantment: id,
      unenchanted_chance: chance,
      enchanted_chance: {
        type: "minecraft:linear",
        base: round6(chance + perLevel),
        per_level_above_first: perLevel,
      },
    };
  }
  // Before 1.21 only looting could scale a chance.
  if (id !== "minecraft:looting") {
    unsupported(
      `Predicate randomChanceWithBonus for ${id}`,
      "1.21",
      v,
      "earlier versions only scale by looting",
    );
  }
  return {
    ...conditionKey(v, "random_chance_with_looting"),
    chance,
    looting_multiplier: perLevel,
  };
};

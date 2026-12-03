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
  version: VersionProfile,
): PredicateJson => ({
  ...conditionKey(version, "entity_properties"),
  entity: who,
  predicate: renderEntitySpec(spec, version),
});

export const scores = (
  ranges: Record<string, number | { min?: number; max?: number }>,
  who: EntityTarget,
  version: VersionProfile,
): PredicateJson => ({
  ...conditionKey(version, "entity_scores"),
  entity: who,
  scores: Object.fromEntries(
    Object.entries(ranges).map(([obj, bound]) => [
      obj,
      typeof bound === "number" ? bound : { min: bound.min, max: bound.max },
    ]),
  ),
});

export const killedByPlayer = (
  inverse: boolean | undefined,
  version: VersionProfile,
): PredicateJson => ({
  ...conditionKey(version, "killed_by_player"),
  ...(inverse === undefined ? {} : { inverse }),
});

export const survivesExplosion = (version: VersionProfile): PredicateJson =>
  conditionKey(version, "survives_explosion");

export const tableBonus = (
  enchantment: string | Id,
  chances: number[],
  version: VersionProfile,
): PredicateJson => ({
  ...conditionKey(version, "table_bonus"),
  enchantment: idStr(enchantment),
  chances,
});

export const damageSource = (
  spec: DamageSourceSpec,
  version: VersionProfile,
): PredicateJson => ({
  ...conditionKey(version, "damage_source_properties"),
  predicate: renderDamageSource(spec, version),
});

export const enchantmentActive = (
  active: boolean,
  version: VersionProfile,
): PredicateJson => {
  since(version, "1.21", "enchantmentActive");
  return { ...conditionKey(version, "enchantment_active_check"), active };
};

export const randomChanceWithBonus = (
  enchantment: string | Id,
  chance: number,
  perLevel: number,
  version: VersionProfile,
): PredicateJson => {
  const id = idStr(enchantment);
  if (atLeast(version, "1.21")) {
    return {
      ...conditionKey(version, "random_chance_with_enchanted_bonus"),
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
      version,
      "earlier versions only scale by looting",
    );
  }
  return {
    ...conditionKey(version, "random_chance_with_looting"),
    chance,
    looting_multiplier: perLevel,
  };
};

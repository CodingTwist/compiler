// Lowers `Predicate` input to predicate condition JSON for a version.
import type { VersionProfile } from "../../../../versions/profile";
import type { Predicate, PredicateJson } from "../../../values/predicate";
import { LOOT_CONDITIONS } from "../../../values/schema/vanilla.generated";
import { schemaJson } from "../schema";
import { conditionKey } from "./common";
import * as loot from "./loot";
import * as world from "./world";

/** The condition JSON for `p` on `v`. */
export function predicateJson(predicate: Predicate, version: VersionProfile): PredicateJson {
  const spec = predicate.spec;
  switch (spec.kind) {
    case "vanilla":
      return {
        ...conditionKey(version, spec.id),
        ...schemaJson(
          LOOT_CONDITIONS[spec.id],
          spec.args,
          version,
          `condition minecraft:${spec.id}`,
        ),
      } as PredicateJson;
    case "entity":
      return loot.entity(spec.spec, spec.who, version);
    case "scores":
      return loot.scores(spec.scores, spec.who, version);
    case "score_value":
      return world.scoreValue(spec.name, spec.objective, spec.range, version);
    case "block_state":
      return world.blockState(spec.block, spec.properties, version);
    case "location":
      return world.location(spec.spec, spec.offset, version);
    case "weather":
      return world.weather(spec.spec, version);
    case "time_check":
      return world.timeCheck(spec, version);
    case "environment_attribute":
      return world.environmentAttribute(spec.attribute, spec.value, version);
    case "random_chance":
      return world.randomChance(spec.chance, version);
    case "match_tool":
      return world.matchTool(spec.item, version);
    case "killed_by_player":
      return loot.killedByPlayer(spec.inverse, version);
    case "survives_explosion":
      return loot.survivesExplosion(version);
    case "table_bonus":
      return loot.tableBonus(spec.enchantment, spec.chances, version);
    case "damage_source":
      return loot.damageSource(spec.spec, version);
    case "enchantment_active":
      return loot.enchantmentActive(spec.active, version);
    case "random_chance_with_bonus":
      return loot.randomChanceWithBonus(spec.enchantment, spec.chance, spec.perLevel, version);
    case "reference":
      return world.reference(spec.ref, version);
    case "all_of":
    case "any_of":
      return {
        ...conditionKey(version, spec.kind),
        terms: spec.terms.map((term) => predicateJson(term, version)),
      };
    case "inverted":
      return { ...conditionKey(version, "inverted"), term: predicateJson(spec.term, version) };
  }
}

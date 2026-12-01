// Lowers `Predicate` input to predicate condition JSON for a version.
import type { VersionProfile } from "../../../../versions/profile";
import type { Predicate, PredicateJson } from "../../../values/predicate";
import { LOOT_CONDITIONS } from "../../../values/schema/vanilla.generated";
import { schemaJson } from "../schema";
import { conditionKey } from "./common";
import * as loot from "./loot";
import * as world from "./world";

/** The condition JSON for `p` on `v`. */
export function predicateJson(p: Predicate, v: VersionProfile): PredicateJson {
  const s = p.spec;
  switch (s.kind) {
    case "vanilla":
      return {
        ...conditionKey(v, s.id),
        ...schemaJson(
          LOOT_CONDITIONS[s.id],
          s.args,
          v,
          `condition minecraft:${s.id}`,
        ),
      } as PredicateJson;
    case "entity":
      return loot.entity(s.spec, s.who, v);
    case "scores":
      return loot.scores(s.scores, s.who, v);
    case "score_value":
      return world.scoreValue(s.name, s.objective, s.range, v);
    case "block_state":
      return world.blockState(s.block, s.properties, v);
    case "location":
      return world.location(s.spec, s.offset, v);
    case "weather":
      return world.weather(s.spec, v);
    case "time_check":
      return world.timeCheck(s, v);
    case "environment_attribute":
      return world.environmentAttribute(s.attribute, s.value, v);
    case "random_chance":
      return world.randomChance(s.chance, v);
    case "match_tool":
      return world.matchTool(s.item, v);
    case "killed_by_player":
      return loot.killedByPlayer(s.inverse, v);
    case "survives_explosion":
      return loot.survivesExplosion(v);
    case "table_bonus":
      return loot.tableBonus(s.enchantment, s.chances, v);
    case "damage_source":
      return loot.damageSource(s.spec, v);
    case "enchantment_active":
      return loot.enchantmentActive(s.active, v);
    case "random_chance_with_bonus":
      return loot.randomChanceWithBonus(s.enchantment, s.chance, s.perLevel, v);
    case "reference":
      return world.reference(s.ref, v);
    case "all_of":
    case "any_of":
      return {
        ...conditionKey(v, s.kind),
        terms: s.terms.map((t) => predicateJson(t, v)),
      };
    case "inverted":
      return { ...conditionKey(v, "inverted"), term: predicateJson(s.term, v) };
  }
}

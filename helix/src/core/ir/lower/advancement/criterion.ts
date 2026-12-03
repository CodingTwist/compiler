// Lowers one `Trigger` to its criterion JSON for a version.
import type { VersionProfile } from "../../../../versions/profile";
import type { CriterionJson, Trigger } from "../../../values/advancement";
import { Predicate } from "../../../values/predicate";
import { predicateJson } from "../predicate";
import { conditionsJson } from "./conditions";
import { singleCondition } from "./fields";

/** A `location` field from several conditions: a list before 26.3, one `all_of` since. */
function locationField(predicates: Predicate[], version: VersionProfile): unknown {
  return singleCondition(version)
    ? predicateJson(predicates.length > 1 ? Predicate.all(...predicates) : predicates[0]!, version)
    : predicates.map((x) => predicateJson(x, version));
}

/** The criterion JSON for `trigger` on `version`. */
export function criterionJson(
  trigger: Trigger,
  version: VersionProfile,
): CriterionJson {
  const spec = trigger.spec;
  switch (spec.kind) {
    case "vanilla": {
      const conditions = conditionsJson(spec.id, spec.conditions, version);
      const id = `minecraft:${spec.id}`;
      return Object.keys(conditions).length
        ? { trigger: id, conditions }
        : { trigger: id };
    }
    case "placed_block": {
      // The trigger has no `block` field since 1.20; the game ignores one and fires for every block.
      const predicates = [
        Predicate.blockState(spec.block),
        ...(spec.at ? [Predicate.location(spec.at)] : []),
        ...(spec.item ? [Predicate.matchTool(spec.item)] : []),
      ];
      return {
        trigger: "minecraft:placed_block",
        conditions: { location: locationField(predicates, version) },
      };
    }
    case "item_used_on_block": {
      const predicates = [
        Predicate.location(spec.at),
        ...(spec.item ? [Predicate.matchTool(spec.item)] : []),
      ];
      return {
        trigger: "minecraft:item_used_on_block",
        conditions: { location: locationField(predicates, version) },
      };
    }
    case "raw":
      return spec.conditions
        ? { trigger: spec.trigger, conditions: spec.conditions }
        : { trigger: spec.trigger };
  }
}

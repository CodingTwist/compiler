// Lowers one `Trigger` to its criterion JSON for a version.
import type { VersionProfile } from "../../../../versions/profile";
import type { CriterionJson, Trigger } from "../../../values/advancement";
import { Predicate } from "../../../values/predicate";
import { predicateJson } from "../predicate";
import { conditionsJson } from "./conditions";
import { singleCondition } from "./fields";

/** A `location` field from several conditions: a list before 26.3, one `all_of` since. */
function locationField(p: Predicate[], v: VersionProfile): unknown {
  return singleCondition(v)
    ? predicateJson(p.length > 1 ? Predicate.all(...p) : p[0]!, v)
    : p.map((x) => predicateJson(x, v));
}

/** The criterion JSON for `trigger` on `version`. */
export function criterionJson(
  trigger: Trigger,
  v: VersionProfile,
): CriterionJson {
  const s = trigger.spec;
  switch (s.kind) {
    case "vanilla": {
      const conditions = conditionsJson(s.id, s.conditions, v);
      const id = `minecraft:${s.id}`;
      return Object.keys(conditions).length
        ? { trigger: id, conditions }
        : { trigger: id };
    }
    case "placed_block": {
      // The trigger has no `block` field since 1.20; the game ignores one and fires for every block.
      const p = [
        Predicate.blockState(s.block),
        ...(s.at ? [Predicate.location(s.at)] : []),
        ...(s.item ? [Predicate.matchTool(s.item)] : []),
      ];
      return {
        trigger: "minecraft:placed_block",
        conditions: { location: locationField(p, v) },
      };
    }
    case "item_used_on_block": {
      const p = [
        Predicate.location(s.at),
        ...(s.item ? [Predicate.matchTool(s.item)] : []),
      ];
      return {
        trigger: "minecraft:item_used_on_block",
        conditions: { location: locationField(p, v) },
      };
    }
    case "raw":
      return s.conditions
        ? { trigger: s.trigger, conditions: s.conditions }
        : { trigger: s.trigger };
  }
}

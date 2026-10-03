// Lowers `AdvancementDef`/`Trigger` input to advancement JSON for a version.
import { renderValue } from "./render";
import type { VersionProfile } from "../../../versions/profile";
import {
  AdvancementDef,
  CriterionJson,
  Trigger,
} from "../../values/advancement";
import { BlockValue } from "../../values/block";
import { Id } from "../../values/id";
import { EntityPredicateSpec, Predicate } from "../../values/predicate";
import { PREDICATE_FIELDS_DATA_VERSION } from "./advancement-versions";
import { itemPredicate } from "./item/forms";
import { predicateJson } from "./predicate";

function blockStr(x: string | Id | BlockValue, v: VersionProfile): string {
  return typeof x === "string" ? Id(x).render() : renderValue(x, v);
}

/** Whether `version` has the 26.3 single-condition advancement fields. */
const singleCondition = (version: VersionProfile) =>
  version.dataVersion >= PREDICATE_FIELDS_DATA_VERSION;

/**
 * An advancement entity field (`player`, `entity`) matching `spec`.
 * Before 26.3 it takes the bare entity predicate; since, one condition.
 */
function entityField(
  spec: EntityPredicateSpec,
  version: VersionProfile,
): Record<string, unknown> {
  const json = predicateJson(Predicate.entity(spec, "this"), version);
  return singleCondition(version)
    ? json
    : (json.predicate as Record<string, unknown>);
}

/** An advancement condition-list field: a list before 26.3, one condition since. */
function conditionField(p: Predicate, version: VersionProfile): unknown {
  const json = predicateJson(p, version);
  return singleCondition(version) ? json : [json];
}

/** The criterion JSON for `trigger` on `version`. */
export function criterionJson(
  trigger: Trigger,
  v: VersionProfile,
): CriterionJson {
  const s = trigger.spec;
  switch (s.kind) {
    case "using_item":
      return {
        trigger: "minecraft:using_item",
        conditions: { item: itemPredicate(s.item, v) },
      };
    case "player_hurt_entity_holding":
      return {
        trigger: "minecraft:player_hurt_entity",
        conditions: {
          player: conditionField(Predicate.holding(s.item, s.slot), v),
        },
      };
    case "player_hurt_entity_matching":
      return {
        trigger: "minecraft:player_hurt_entity",
        conditions: { entity: entityField(s.entity, v) },
      };
    case "location":
      return {
        trigger: "minecraft:location",
        conditions: { player: entityField({ location: s.at }, v) },
      };
    case "enter_block":
      return {
        trigger: "minecraft:enter_block",
        // Renamed to `blocks` in 26.3.
        conditions: {
          [singleCondition(v) ? "blocks" : "block"]: blockStr(s.block, v),
        },
      };
    case "consume_item":
      return {
        trigger: "minecraft:consume_item",
        conditions: { item: itemPredicate(s.item, v) },
      };
    case "player_killed_entity":
      return {
        trigger: "minecraft:player_killed_entity",
        ...(s.entity
          ? { conditions: { entity: entityField(s.entity, v) } }
          : {}),
      };
    case "placed_block": {
      const conditions: Record<string, unknown> = { block: blockStr(s.block, v) };
      if (s.at)
        conditions.location = conditionField(Predicate.location(s.at), v);
      return { trigger: "minecraft:placed_block", conditions };
    }
    case "inventory_changed":
      return { trigger: "minecraft:inventory_changed" };
    case "impossible":
      return { trigger: "minecraft:impossible" };
    case "raw":
      return s.conditions
        ? { trigger: s.trigger, conditions: s.conditions }
        : { trigger: s.trigger };
  }
}

/** The advancement file JSON for `def` on `version`. */
export function advancementJson(
  def: AdvancementDef,
  version: VersionProfile,
): Record<string, unknown> {
  const criteria: Record<string, CriterionJson> = {};
  for (const [name, trigger] of Object.entries(def.criteria)) {
    criteria[name] = criterionJson(trigger, version);
  }
  const out: Record<string, unknown> = { criteria };
  if (def.parentId !== undefined) out.parent = def.parentId;
  if (def.displaySpec) {
    const d = def.displaySpec;
    out.display = {
      icon: { id: d.icon.baseId() },
      title: d.title,
      description: d.description,
      frame: d.frame ?? "task",
      show_toast: d.showToast ?? true,
      announce_to_chat: d.announceToChat ?? true,
      hidden: d.hidden ?? false,
      ...(d.background !== undefined ? { background: d.background } : {}),
    };
  }
  if (def.rewardFn !== undefined) out.rewards = { function: def.rewardFn };
  return out;
}

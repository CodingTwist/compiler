// Lowers `AdvancementDef`/`Trigger` input to advancement JSON for a version.
import { renderValue } from "./render";
import type { VersionProfile } from "../../../versions/profile";
import {
  AdvancementDef,
  CriterionJson,
  Trigger,
} from "../../values/advancement";
import type { ItemValue } from "../../values/item";
import { BlockValue } from "../../values/block";
import { Id } from "../../values/id";
import { EntityPredicateSpec, Predicate } from "../../values/predicate";
import { PREDICATE_FIELDS_DATA_VERSION } from "./advancement-versions";
import { componentsJson, itemPredicate } from "./item/forms";
import { textJson } from "./item/text";
import { predicateJson } from "./predicate";
import { renderEntitySpec } from "./predicate/entity";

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
    case "player_matches":
      return {
        trigger: "minecraft:location",
        conditions: { player: entityField(s.player, v) },
      };
    case "enter_block": {
      // The id without states; states go in their own field as strings.
      const block = s.block instanceof BlockValue ? s.block.baseId() : blockStr(s.block, v);
      const states = s.block instanceof BlockValue ? Object.entries(s.block.states) : [];
      return {
        trigger: "minecraft:enter_block",
        // Renamed to `blocks` in 26.3.
        conditions: {
          [singleCondition(v) ? "blocks" : "block"]: block,
          ...(states.length ? { state: Object.fromEntries(states.map(([k, x]) => [k, String(x)])) } : {}),
        },
      };
    }
    case "consume_item":
      return {
        trigger: "minecraft:consume_item",
        conditions: { item: itemPredicate(s.item, v) },
      };
    case "shot_crossbow":
      return {
        trigger: "minecraft:shot_crossbow",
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
      // The trigger has no `block` field since 1.20; the game ignores one and fires for every block.
      const block = s.block instanceof BlockValue ? s.block.baseId() : blockStr(s.block, v);
      const p = [
        Predicate.blockState(block),
        ...(s.at ? [Predicate.location(s.at)] : []),
        ...(s.item ? [Predicate.matchTool(s.item)] : []),
      ];
      return {
        trigger: "minecraft:placed_block",
        conditions: {
          location: singleCondition(v)
            ? predicateJson(p.length > 1 ? Predicate.all(...p) : p[0]!, v)
            : p.map((x) => predicateJson(x, v)),
        },
      };
    }
    case "inventory_changed":
      return s.items.length
        ? {
            trigger: "minecraft:inventory_changed",
            conditions: { items: s.items.map((i) => itemPredicate(i, v)) },
          }
        : { trigger: "minecraft:inventory_changed" };
    case "player_interacted_with_entity":
      return {
        trigger: "minecraft:player_interacted_with_entity",
        conditions: { entity: conditionField(Predicate.entity(s.entity, "this"), v) },
      };
    case "item_used_on_block": {
      const at = Predicate.location(s.at);
      const p = s.item ? [at, Predicate.matchTool(s.item)] : [at];
      return {
        trigger: "minecraft:item_used_on_block",
        conditions: {
          location: singleCondition(v)
            ? predicateJson(p.length > 1 ? Predicate.all(...p) : at, v)
            : p.map((x) => predicateJson(x, v)),
        },
      };
    }
    case "default_block_use":
      return {
        trigger: "minecraft:default_block_use",
        conditions: { location: conditionField(Predicate.location(s.at), v) },
      };
    case "item_durability_changed":
      return {
        trigger: "minecraft:item_durability_changed",
        conditions: {
          item: itemPredicate(s.item, v),
          ...(s.durability !== undefined ? { durability: s.durability } : {}),
        },
      };
    case "recipe_unlocked":
      return {
        trigger: "minecraft:recipe_unlocked",
        conditions: { recipe: typeof s.recipe === "string" ? Id(s.recipe).render() : s.recipe.render() },
      };
    case "entity_hurt_player":
      return {
        trigger: "minecraft:entity_hurt_player",
        conditions: { damage: { source_entity: renderEntitySpec(s.sourceEntity, v) } },
      };
    case "impossible":
      return { trigger: "minecraft:impossible" };
    case "raw":
      return s.conditions
        ? { trigger: s.trigger, conditions: s.conditions }
        : { trigger: s.trigger };
  }
}

/** `display.icon`: the item id, plus its components when it has any. */
function iconJson(icon: ItemValue, version: VersionProfile): Record<string, unknown> {
  const components = componentsJson(icon.s, version);
  return Object.keys(components).length ? { id: icon.baseId(), components } : { id: icon.baseId() };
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
      icon: iconJson(d.icon, version),
      title: textJson(d.title),
      description: textJson(d.description),
      frame: d.frame ?? "task",
      show_toast: d.showToast ?? true,
      announce_to_chat: d.announceToChat ?? true,
      hidden: d.hidden ?? false,
      ...(d.background !== undefined ? { background: d.background } : {}),
    };
  }
  if (def.requirementGroups) out.requirements = def.requirementGroups;
  const rewards: Record<string, unknown> = {};
  if (def.rewardXp !== undefined) rewards.experience = def.rewardXp;
  if (def.rewardFn !== undefined) rewards.function = def.rewardFn;
  if (Object.keys(rewards).length) out.rewards = rewards;
  return out;
}

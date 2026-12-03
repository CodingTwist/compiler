// Loot-context params each loot element needs, read off the 26.4 server jar's
// `getRequiredParams` / `requiredContextParams`. Ids and params have no `minecraft:` prefix.
import type {
  BlockEntityTarget,
  CopyNameSource,
  EntityTarget,
  ItemStackTarget,
  LootConditionArgs,
  LootFunctionArgs,
} from "../../../values/schema/vanilla.generated";

/** A loot-context param a command context can provide. */
export type LootParam =
  | "origin"
  | "this_entity"
  | "target_entity"
  | "interacting_entity"
  | "attacking_entity"
  | "direct_attacking_entity"
  | "last_damage_player"
  | "damage_source"
  | "block_state"
  | "block_entity"
  | "tool"
  | "container"
  | "explosion_radius"
  | "enchantment_level"
  | "enchantment_active"
  | "additional_cost_component_allowed";

type Target =
  | EntityTarget
  | BlockEntityTarget
  | ItemStackTarget
  | CopyNameSource;

/** A context target name (`entity: "attacker"`, `source: "block_entity"`) -> the param it reads. */
export const TARGETS: Readonly<Record<Target, LootParam>> = {
  this: "this_entity",
  attacker: "attacking_entity",
  killer: "attacking_entity",
  attacking_entity: "attacking_entity",
  direct_attacker: "direct_attacking_entity",
  direct_killer: "direct_attacking_entity",
  attacking_player: "last_damage_player",
  killer_player: "last_damage_player",
  last_damage_player: "last_damage_player",
  target_entity: "target_entity",
  interacting_entity: "interacting_entity",
  block_entity: "block_entity",
  tool: "tool",
};

type Obj = Record<string, unknown>;

/**
 * Fixed params, or a function of the element's rendered JSON.
 *
 * Takes JSON, not the generated arg types, since those use camelCase authoring names.
 */
export type Rule = readonly LootParam[] | ((json: Obj) => readonly LootParam[]);

const target =
  (field: string) =>
  (json: Obj): LootParam[] => {
    const value = json[field];
    return typeof value === "string" && value in TARGETS ? [TARGETS[value as Target]] : [];
  };

const additionalCost = (json: Obj): LootParam[] =>
  json.include_additional_cost_component
    ? ["additional_cost_component_allowed"]
    : [];

type Provider =
  | "enchantment_level"
  | "environment_attribute"
  | "context"
  | "score";

/** Params a loot function or provider needs. Missing ones fail the whole function at load. */
export const ELEMENT_PARAMS: {
  readonly [K in keyof LootFunctionArgs]?: Rule;
} & {
  readonly [K in Provider]: Rule;
} = {
  // Loot functions.
  apply_bonus: ["tool"],
  copy_state: ["block_state"],
  enchanted_count_increase: ["attacking_entity"],
  enchant_randomly: additionalCost,
  enchant_with_levels: additionalCost,
  exploration_map: ["origin"],
  copy_name: target("source"),
  copy_components: target("source"),
  copy_custom_data: target("source"),
  fill_player_head: target("entity"),
  set_lore: target("entity"),
  set_name: target("entity"),
  // Providers (number, context int/float, score, nbt).
  enchantment_level: ["enchantment_level"],
  environment_attribute: ["origin"],
  context: target("target"),
  score: target("target"),
};

/** Params a loot condition needs. Missing ones make it constant false, never an error. */
export const CONDITION_PARAMS: {
  readonly [K in keyof LootConditionArgs]?: Rule;
} = {
  match_tool: ["tool"],
  damage_source_properties: ["damage_source", "origin"],
  enchantment_active_check: ["enchantment_active"],
  environment_attribute_check: ["origin"],
  location_check: ["origin"],
  killed_by_player: ["last_damage_player"],
  match_block: ["block_state", "block_entity"],
  entity_properties: target("entity"),
  entity_scores: target("entity"),
};

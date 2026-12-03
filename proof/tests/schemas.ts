// One item modifier per vanilla loot function and one predicate per vanilla condition, every
// field set, so the server's parser checks helix's generated loot schemas.
import {
  Block,
  Item,
  ItemModifier,
  LootFunction,
  Predicate,
  Selector,
  type Datapack,
} from "@helix-mc/helix";
import {
  COMPONENTS,
  LOOT_CONDITIONS,
  LOOT_FUNCTIONS,
  SHAPES,
  type Field,
  type Gate,
  type Shape,
} from "@helix-mc/helix/internal";

/** The version proof runs. */
const RUNS = [26, 3];
const older = (version: string) => {
  const parts = version.split(".").map(Number);
  for (let i = 0; i < Math.max(parts.length, RUNS.length); i++)
    if ((parts[i] ?? 0) !== (RUNS[i] ?? 0)) return (parts[i] ?? 0) < (RUNS[i] ?? 0);
  return true;
};
const live = (gate: Gate) =>
  (!gate.since || older(gate.since)) && !(gate.until && older(gate.until));

/** A real entry of each registry an id field names. */
const IDS: Record<string, string> = {
  attribute: "minecraft:max_health",
  attribute_modifier: "proof:sample",
  banner_pattern: "minecraft:creeper",
  block: "minecraft:chest",
  block_entity_type: "minecraft:chest",
  data_component_type: "minecraft:custom_name",
  enchantment: "minecraft:sharpness",
  environment_attribute: "minecraft:visual/sky_light_factor",
  instrument: "minecraft:ponder_goat_horn",
  item: "minecraft:stick",
  loot_table: "minecraft:chests/simple_dungeon",
  map_decoration_type: "minecraft:mansion",
  mob_effect: "minecraft:speed",
  potion: "minecraft:swiftness",
  storage: "proof:sample",
  world_clock: "minecraft:overworld",
  "worldgen/structure": "minecraft:mansion",
  block_transformer: "minecraft:axe",
  cat_sound_variant: "minecraft:classic",
  cat_variant: "minecraft:tabby",
  chicken_sound_variant: "minecraft:classic",
  chicken_variant: "minecraft:temperate",
  consume_effect_type: "minecraft:clear_all_effects",
  cooldown_group: "proof:sample",
  cow_sound_variant: "minecraft:classic",
  cow_variant: "minecraft:temperate",
  damage_type: "minecraft:generic",
  decorated_pot_pattern: "minecraft:angler",
  dimension: "minecraft:overworld",
  entity_type: "minecraft:zombie",
  equipment: "minecraft:iron",
  frog_variant: "minecraft:temperate",
  item_definition: "minecraft:stick",
  jukebox_song: "minecraft:cat",
  model: "minecraft:item/stick",
  painting_variant: "minecraft:kebab",
  pig_sound_variant: "minecraft:classic",
  pig_variant: "minecraft:temperate",
  recipe: "minecraft:stick",
  sound_event: "minecraft:entity.pig.ambient",
  texture: "minecraft:item/stick",
  trim_material: "minecraft:iron",
  trim_pattern: "minecraft:coast",
  villager_type: "minecraft:plains",
  weighed_sound_event: "minecraft:entity.pig.ambient",
  wolf_sound_variant: "minecraft:classic",
  wolf_variant: "minecraft:pale",
  zombie_nautilus_variant: "minecraft:temperate",
};

/** Values for fields whose type depends on another field, which a shape can't say. */
const BY_PATH: Record<string, unknown> = {
  "copy_state.properties": ["facing"],
  "environment_attribute_check.value": 1,
  // Fixed-length lists, which a shape doesn't record.
  "sign_text_front.messages": ["a", "b", "c", "d"],
  "sign_text_front.filteredMessages": ["a", "b", "c", "d"],
  "sign_text_back.messages": ["a", "b", "c", "d"],
  "sign_text_back.filteredMessages": ["a", "b", "c", "d"],
  "lodestone_tracker.target.pos": [1, 2, 3],
  "profile.id": [1, 2, 3, 4],
  // Entity and block-entity data must name their type.
  entity_data: { id: "minecraft:pig" },
  block_entity_data: { id: "minecraft:chest" },
  "bees[].entityData": { id: "minecraft:bee" },
  // An any-typed map and an id mcdoc gives no registry.
  block_state: { facing: "north" },
  tooltip_style: "minecraft:stick",
};

/** A value that fits `s` on the version proof runs, or `undefined` when none can be made. */
function sample(shape: Shape, at: string): unknown {
  if (at in BY_PATH) return BY_PATH[at];
  // Recursive types (a provider of providers) stop here; an optional field is then left out.
  if (at.split(/[.[]/).length > 10) return undefined;
  switch (shape.k) {
    case "num":
      return 1;
    case "bool":
      return true;
    case "str":
      return "x";
    case "path":
      return "a";
    case "snbt":
      return { a: 1 };
    case "any":
      return undefined;
    case "lit":
      return shape.v[0];
    case "id":
      return shape.r ? IDS[shape.r] : undefined;
    case "list": {
      const one = sample(shape.of, `${at}[]`);
      return one === undefined ? undefined : [one];
    }
    case "ref":
      return sample(SHAPES[shape.n]!, at);
    case "struct":
      return fields(shape.f, at);
    case "dispatch": {
      for (const [id, variant] of Object.entries(shape.c)) {
        if (id === "%none" || !live(variant)) continue;
        const out = fields(
          [...shape.f, ...variant.f].filter((field) => field.n !== shape.key),
          at,
        );
        if (out) return { [shape.key]: id, ...out };
      }
      return undefined;
    }
    case "union":
      for (const arm of shape.a) {
        if (!live(arm)) continue;
        const x = sample(arm.s, at);
        if (x !== undefined) return x;
      }
      return undefined;
    case "text":
      return "x";
    case "itemPredicate":
    case "components":
    case "stack":
      return Item.STICK;
    case "textString":
      return "x";
    case "entity":
      return { type: "minecraft:zombie" };
    case "location":
      return { biome: "minecraft:plains" };
    case "damageSource":
      return { isDirect: true };
    case "block":
      return Block("minecraft:chest");
    case "condition":
    case "conditions":
      return Predicate.killedByPlayer();
    case "conditionList":
      return [Predicate.killedByPlayer()];
    case "function":
    case "modifier":
      return LootFunction.furnaceSmelt();
    case "entry":
      return { kind: "empty", weight: 1 };
  }
}

/** Every live field set; `undefined` when a required one can't be made. */
function fields(
  fs: readonly Field[],
  at: string,
): Record<string, unknown> | undefined {
  const out: Record<string, unknown> = {};
  for (const field of fs) {
    if (!live(field)) continue;
    const x = sample(field.s, `${at}.${field.n}`);
    if (x !== undefined) out[field.n] = x;
    else if (!field.o) return undefined;
  }
  return out;
}

/** Adds `functions/<id>` and `conditions/<id>` for every current one; returns what to look for. */
export function everyLootSchema(dp: Datapack): {
  modifiers: string[];
  predicates: string[];
  skipped: string[];
} {
  const modifiers: string[] = [];
  const predicates: string[] = [];
  const skipped: string[] = [];
  for (const [id, schema] of Object.entries(LOOT_FUNCTIONS)) {
    if (!live(schema)) continue;
    const args = sample(schema.s, id);
    if (args === undefined) skipped.push(`function ${id}`);
    else {
      dp.itemModifier(
        `functions/${id}`,
        new ItemModifier().apply(
          LootFunction.of(id as "furnace_smelt", args as never),
        ),
      );
      modifiers.push(`${dp.name}:functions/${id}`);
    }
  }
  for (const [id, schema] of Object.entries(LOOT_CONDITIONS)) {
    if (!live(schema)) continue;
    const args = sample(schema.s, id);
    if (args === undefined) skipped.push(`condition ${id}`);
    else {
      dp.predicate(
        `conditions/${id}`,
        Predicate.of(id as "weather_check", args as never),
      );
      predicates.push(`${dp.name}:conditions/${id}`);
    }
  }
  return { modifiers, predicates, skipped };
}

/**
 * Adds, per current component, `components/<id>`: an item modifier (its JSON form) and a
 * function giving the item (its SNBT form). Returns what to look for.
 */
export function everyComponent(dp: Datapack): {
  modifiers: string[];
  functions: string[];
  skipped: string[];
} {
  const modifiers: string[] = [];
  const functions: string[] = [];
  const skipped: string[] = [];
  for (const [id, schema] of Object.entries(COMPONENTS)) {
    if (!live(schema)) continue;
    const value = sample(schema.s, id);
    if (value === undefined) {
      skipped.push(id);
      continue;
    }
    const item = () => Item.STICK.set(id as "max_damage", value as never);
    const name = `components/${id.replace("/", "_")}`;
    dp.itemModifier(
      name,
      new ItemModifier().apply(LootFunction.setComponents(item())),
    );
    dp.public(name).build((asCaller) =>
      Selector.allPlayers().inventory.give(item()),
    );
    modifiers.push(`${dp.name}:${name}`);
    functions.push(`${dp.name}:${name}`);
  }
  return { modifiers, functions, skipped };
}

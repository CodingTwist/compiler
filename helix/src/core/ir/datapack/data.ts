// `Datapack` layer: data pack registries (predicates, advancements, loot, recipes, biomes).
// Each returns a typed ref; codegen reads the `*Defs` getters.
import type { FunctionContext } from "../../frontend/context";
import { FunctionRef } from "../../function_ref";
import { Predicate, PredicateRef } from "../../values/predicate";
import { AdvancementDef, Trigger } from "../../values/advancement";
import { Selector } from "../../frontend/nodes/selector";
import {
  Advancement,
  Biome,
  Dialog,
  Enchantment,
} from "../../values/resource.generated";
import type { DialogDef } from "../../values/dialog";
import type { EnchantmentDef } from "../../values/enchantment";
import { BiomeDef } from "../../values/biome";
import { LootTableDef, LootTableRef } from "../../values/loot-table";
import { ItemModifier, ItemModifierRef } from "../../values/item-modifier";
import { RecipeDef, RecipeRef } from "../../values/recipe";
import { DatapackTags } from "./tags";

/**
 * Splits a definition name into namespace and path. A namespaced name writes into that
 * namespace,
 * which is how packs override vanilla resources.
 */
export function splitDefName(
  dp: { name: string },
  name: string,
): { namespace: string; path: string } {
  const colon = name.indexOf(":");
  if (colon === -1) return { namespace: dp.name, path: name };
  return { namespace: name.slice(0, colon), path: name.slice(colon + 1) };
}

/** Where a `registryFile` key (`<folder>/<name>`, name maybe namespaced) is written; `root` is `assets` for resource files. */
export function registryFilePath(
  dp: { name: string },
  key: string,
  root = "data",
): string {
  const colon = key.indexOf(":");
  const slash =
    colon === -1 ? key.lastIndexOf("/") : key.lastIndexOf("/", colon);
  const { namespace, path } = splitDefName(dp, key.slice(slash + 1));
  return `${root}/${namespace}/${key.slice(0, slash)}/${path}.json`;
}

export class DatapackData extends DatapackTags {
  /** The id a registered name gets: `<pack>:<name>`, or the name itself if namespaced. */
  private defId(name: string): string {
    const { namespace, path } = splitDefName(this, name);
    return `${namespace}:${path}`;
  }

  private predicates = new Map<string, Predicate>();
  private advancements = new Map<string, AdvancementDef>();
  private lootTables = new Map<string, LootTableDef>();
  private itemModifiers = new Map<string, ItemModifier>();
  private recipes = new Map<string, RecipeDef>();
  private enchantments = new Map<string, EnchantmentDef>();
  private dialogs = new Map<string, DialogDef>();
  // Keyed by the name as authored, which may include a namespace.
  private biomes = new Map<string, BiomeDef>();

  /**
   * Registers a {@link Predicate} and returns its ref for `Selector.predicate` or
   * `predicateCheck`.
   * The same name with a different object throws.
   */
  predicate(name: string, predicate: Predicate): PredicateRef {
    this.registerDef(this.predicates, "Predicate", name, predicate);
    return new PredicateRef(this.defId(name));
  }

  /**
   * Registered predicates (name -> definition), for codegen.
   * @internal
   */
  get predicateDefs(): ReadonlyMap<string, Predicate> {
    return this.predicates;
  }

  /**
   * Registers an {@link AdvancementDef} and returns its id. The same name with a different
   * object throws.
   */
  advancement(name: string, def: AdvancementDef): Advancement {
    this.registerDef(this.advancements, "Advancement", name, def);
    return Advancement(this.defId(name));
  }

  /**
   * Registered advancements (name -> definition), for codegen.
   * @internal
   */
  get advancementDefs(): ReadonlyMap<string, AdvancementDef> {
    return this.advancements;
  }

  /**
   * A repeatable event: `body` runs as the player every time `trigger` fires.
   *
   * Emits the advancement and a reward function that revokes it first, so the event re-arms
   * even when `body` returns early:
   *
   *   dp.event("eat_chorus", Trigger.consumeItem(Item.CHORUS_FRUIT), (asPlayer) => { ... });
   *
   * Pass a record of named triggers to fire on any of them. The function and advancement are
   * private and share one name. For conditions you could test on a tick, use a
   * {@link Predicate} instead.
   */
  event(
    name: string,
    trigger: Trigger | Record<string, Trigger>,
    body: (asCaller: FunctionContext) => void,
  ): { advancement: Advancement; fn: FunctionRef } {
    const fn = this.createFunction(name);
    const path = fn.getName();
    const def = new AdvancementDef().reward(`${this.name}:${path}`);
    const criteria = trigger instanceof Trigger ? { trigger } : trigger;
    for (const [key, criterion] of Object.entries(criteria)) def.criterion(key, criterion);
    if (Object.keys(criteria).length > 1) def.anyOf();
    const advancement = this.advancement(path, def);
    fn.build((asCaller) => {
      asCaller.self.advancements.revoke(advancement);
      body(asCaller);
    });
    return { advancement, fn };
  }

  /** Registers a {@link LootTableDef} and returns its ref. */
  lootTable(name: string, table: LootTableDef): LootTableRef {
    this.registerDef(this.lootTables, "Loot table", name, table);
    return new LootTableRef(this.defId(name));
  }

  /**
   * Registered loot tables (name -> definition), for codegen.
   * @internal
   */
  get lootTableDefs(): ReadonlyMap<string, LootTableDef> {
    return this.lootTables;
  }

  /** Registers an {@link ItemModifier} and returns its ref for `/item modify`. */
  itemModifier(name: string, modifier: ItemModifier): ItemModifierRef {
    this.registerDef(this.itemModifiers, "Item modifier", name, modifier);
    return new ItemModifierRef(this.defId(name));
  }

  /**
   * Registered item modifiers (name -> definition), for codegen.
   * @internal
   */
  get itemModifierDefs(): ReadonlyMap<string, ItemModifier> {
    return this.itemModifiers;
  }

  /** Registers a {@link RecipeDef} and returns its ref for `/recipe give|take`. */
  recipe(name: string, recipe: RecipeDef): RecipeRef {
    this.registerDef(this.recipes, "Recipe", name, recipe);
    return new RecipeRef(this.defId(name));
  }

  /**
   * Registered recipes (name -> definition), for codegen.
   * @internal
   */
  get recipeDefs(): ReadonlyMap<string, RecipeDef> {
    return this.recipes;
  }

  /** Registers an {@link EnchantmentDef} and returns its id. The same name with a different object throws. */
  enchantment(name: string, def: EnchantmentDef): Enchantment {
    this.registerDef(this.enchantments, "Enchantment", name, def);
    return Enchantment(this.defId(name));
  }

  /**
   * Registered enchantments (name -> definition), for codegen.
   * @internal
   */
  get enchantmentDefs(): ReadonlyMap<string, EnchantmentDef> {
    return this.enchantments;
  }

  /** Registers a {@link DialogDef} and returns its id for `sel.showDialog` or `click.dialog`. 1.21.6+. */
  dialog(name: string, def: DialogDef): Dialog {
    this.registerDef(this.dialogs, "Dialog", name, def);
    return Dialog(this.defId(name));
  }

  /**
   * Registered dialogs (name -> definition), for codegen.
   * @internal
   */
  get dialogDefs(): ReadonlyMap<string, DialogDef> {
    return this.dialogs;
  }

  /**
   * Registers a {@link BiomeDef} and returns its id.
   *
   * A namespaced name writes outside this pack, which is how you replace a vanilla biome:
   *
   *   dp.biome("sky/void", def)         -> data/mypack/worldgen/biome/sky/void.json
   *   dp.biome("minecraft:plains", def) -> data/minecraft/worldgen/biome/plains.json
   */
  biome(name: string, def: BiomeDef): Biome {
    this.registerDef(this.biomes, "Biome", name, def);
    const { namespace, path } = splitDefName(this, name);
    return Biome(`${namespace}:${path}`);
  }

  /**
   * Registered biomes (name as authored -> definition), for codegen.
   * @internal
   */
  get biomeDefs(): ReadonlyMap<string, BiomeDef> {
    return this.biomes;
  }
}

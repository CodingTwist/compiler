import type { TextComponent } from "../item/state";
import type { Ingredient } from "../recipe";
import type { Enchantment } from "../resource.generated";
import type { EnchantmentEffects } from "./components";

/** Where the enchanted item must be for its effects to apply. `saddle` is 1.21.5+. */
export type EnchantmentSlot =
  | "any"
  | "hand"
  | "mainhand"
  | "offhand"
  | "armor"
  | "head"
  | "chest"
  | "legs"
  | "feet"
  | "body"
  | "saddle";

/** An enchanting cost: `base` at level 1, plus `perLevelAboveFirst` for each level above. */
export interface EnchantmentCost {
  readonly base: number;
  readonly perLevelAboveFirst: number;
}

/**
 * An enchantment, registered with `dp.enchantment(name, def)`. 1.21+.
 *
 *   dp.enchantment("scope", { description: "Scope", supportedItems: "minecraft:crossbow",
 *     slots: ["mainhand"], effects: { damage: [{ effect: ValueEffect.add(2) }] } });
 */
export interface EnchantmentDef {
  readonly description: TextComponent;
  /** Items, or one `#tag`, it can go on. */
  readonly supportedItems: Ingredient | readonly Ingredient[];
  /** Items it's offered for at a table or on traded gear; within `supportedItems`. */
  readonly primaryItems?: Ingredient | readonly Ingredient[];
  /** Enchantments, or one tag, it can't share an item with. */
  readonly exclusiveSet?: Enchantment | readonly Enchantment[];
  readonly slots: EnchantmentSlot[];
  /** 1 to 255; defaults to 1. */
  readonly maxLevel?: number;
  /** How often it rolls at an enchanting table, 1 to 1024; defaults to 1. */
  readonly weight?: number;
  /** Halved on a book; defaults to 1. */
  readonly anvilCost?: number;
  /** Defaults to 1 at every level. */
  readonly minCost?: EnchantmentCost;
  /** Defaults to 1 at every level. */
  readonly maxCost?: EnchantmentCost;
  readonly effects?: EnchantmentEffects;
}

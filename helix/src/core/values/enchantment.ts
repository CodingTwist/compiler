// `EnchantmentDef`: a data-driven enchantment (1.21+), registered with `dp.enchantment`.
import type { Predicate } from "./predicate";
import type { Ingredient } from "./recipe";

/** Changes a number the game asks for, such as damage or arrows used. */
export type ValueEffect = { add: number } | { set: number } | { multiply: number };

/** Acts on an entity: `ignite` sets it on fire for that many seconds, as Flame does with 100. */
export type EntityEffect = { ignite: number };

/** An effect, and when it applies. */
export interface Conditional<E> {
  readonly effect: E;
  readonly requirements?: Predicate;
}

/** Enchantment effect components, each named as vanilla's without the `minecraft:` prefix. */
export interface EnchantmentEffects {
  readonly damage?: Conditional<ValueEffect>[];
  readonly ammoUse?: Conditional<ValueEffect>[];
  readonly projectileCount?: Conditional<ValueEffect>[];
  readonly projectileSpread?: Conditional<ValueEffect>[];
  readonly projectileSpawned?: Conditional<EntityEffect>[];
  /** Seconds to charge a crossbow. Read every tick, so a change lands mid-charge. */
  readonly crossbowChargeTime?: ValueEffect;
}

/** Where the enchanted item must be for its effects to apply. */
export type EnchantmentSlot = "any" | "hand" | "mainhand" | "offhand" | "armor" | "head" | "chest" | "legs" | "feet" | "body";

/**
 * An enchantment, registered with `dp.enchantment(name, def)`.
 *
 *   dp.enchantment("scope", { description: "Scope", supportedItems: "minecraft:crossbow",
 *     slots: ["mainhand"], effects: { damage: [{ effect: { add: 2 } }] } });
 */
export interface EnchantmentDef {
  readonly description: string;
  /** An item, or a `#tag` of items. */
  readonly supportedItems: Ingredient;
  readonly slots: EnchantmentSlot[];
  /** Defaults to 1. */
  readonly maxLevel?: number;
  /** How often it rolls at an enchanting table; defaults to 1. */
  readonly weight?: number;
  /** Defaults to 1. */
  readonly anvilCost?: number;
  readonly effects: EnchantmentEffects;
  /** Effect components helix doesn't type yet, as raw JSON keyed by their full id. */
  readonly rawEffects?: Record<string, unknown>;
}

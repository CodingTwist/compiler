// `EnchantmentDef`: a data-driven enchantment (1.21+), registered with `dp.enchantment`.
import type { FunctionRef } from "../function_ref";
import type { Predicate } from "./predicate";
import type { Ingredient } from "./recipe";
import type { Particle } from "./resource.generated";
import type { SoundEvent } from "./sound";

/** Changes a number the game asks for, such as damage or arrows used. */
export type ValueEffect = { add: number } | { set: number } | { multiply: number };

/**
 * Acts on an entity: `ignite` sets it on fire for that many seconds, as Flame does with 100;
 * `explode` makes an explosion at it; `run` runs a function as it, at it.
 */
export type EntityEffect = { ignite: number } | { explode: Explosion } | { run: FunctionRef };

/** What breaking blocks an explosion does: each but `none` and `trigger` drops items under its own game rule. */
export type BlockInteraction = "none" | "block" | "mob" | "tnt" | "trigger";

/** An explosion from an enchantment, such as the Wind Burst on a mace. */
export interface Explosion {
  readonly radius: number;
  readonly blockInteraction: BlockInteraction;
  /** Places fire in the radius. */
  readonly createFire?: boolean;
  /** Defaults to 1. */
  readonly knockbackMultiplier?: number;
  /** Defaults to `minecraft:explosion`. */
  readonly smallParticle?: Particle;
  /** Defaults to `minecraft:explosion_emitter`. */
  readonly largeParticle?: Particle;
  /** Defaults to `minecraft:entity.generic.explode`. */
  readonly sound?: SoundEvent;
}

/** An effect, and when it applies. */
export interface Conditional<E> {
  readonly effect: E;
  readonly requirements?: Predicate;
}

/** Who is enchanted and who the effect lands on, in an attack. */
export type AttackTarget = "attacker" | "damaging_entity" | "victim";

/** An attack effect: `enchanted: "attacker"` is the weapon, and for a projectile, the weapon that fired it. */
export interface Targeted<E> extends Conditional<E> {
  readonly enchanted: AttackTarget;
  readonly affected: AttackTarget;
}

/** Enchantment effect components, each named as vanilla's without the `minecraft:` prefix. */
export interface EnchantmentEffects {
  readonly damage?: Conditional<ValueEffect>[];
  readonly ammoUse?: Conditional<ValueEffect>[];
  readonly projectileCount?: Conditional<ValueEffect>[];
  readonly projectileSpread?: Conditional<ValueEffect>[];
  readonly projectileSpawned?: Conditional<EntityEffect>[];
  /** On the entity hitting a block; for a projectile, the projectile. */
  readonly hitBlock?: Conditional<EntityEffect>[];
  readonly postAttack?: Targeted<EntityEffect>[];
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

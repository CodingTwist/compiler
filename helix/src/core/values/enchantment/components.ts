import type { Predicate } from "../predicate";
import type { EntityEffect, SoundRef } from "./entity-effect";
import type { AttributeEffect, LocationEffect } from "./location-effect";
import type { ValueEffect } from "./value-effect";

/** An effect, and when it applies. Each component's doc says what the predicate is tested on. */
export interface Conditional<E> {
  readonly effect: E;
  readonly requirements?: Predicate;
}

/** Who is enchanted and who the effect lands on, in an attack. */
export const AttackTarget = {
  /** For a projectile, the one who fired it. */
  ATTACKER: "attacker",
  /** The projectile, or the attacker in melee. */
  DAMAGING_ENTITY: "damaging_entity",
  VICTIM: "victim",
} as const;
export type AttackTarget = (typeof AttackTarget)[keyof typeof AttackTarget];

/** An attack effect. `enchanted: "attacker"` works only from the weapon, whatever the slots. */
export interface Targeted<E> extends Conditional<E> {
  readonly enchanted: AttackTarget;
  readonly affected: AttackTarget;
}

/** Vanilla's enchantment effect components, named as vanilla's in camelCase. */
export interface EnchantmentEffects {
  /** Damage parameters. 0 is no armor effect, 1 full. */
  readonly armorEffectiveness?: Conditional<ValueEffect>[];
  /** Attribute modifiers while the item is worn or held in its slots. */
  readonly attributes?: AttributeEffect[];
  /** Item parameters. 0 also makes the shot unpickable. */
  readonly ammoUse?: Conditional<ValueEffect>[];
  /** Item parameters. Experience from breaking a block. */
  readonly blockExperience?: Conditional<ValueEffect>[];
  /** Sounds while charging, one entry per level. */
  readonly crossbowChargingSounds?: {
    start?: SoundRef;
    mid?: SoundRef;
    end?: SoundRef;
  }[];
  /** Seconds to charge a crossbow. Read every tick, so a change lands mid-charge. */
  readonly crossbowChargeTime?: ValueEffect;
  /** Damage parameters. */
  readonly damage?: Conditional<ValueEffect>[];
  /** Damage parameters. No damage at all while one matches. */
  readonly damageImmunity?: { requirements?: Predicate }[];
  /** Damage parameters. Each unit is 4% less damage, up to 80%. */
  readonly damageProtection?: Conditional<ValueEffect>[];
  /** Damage parameters. Chance (0 to 1) a victim's gear drops; `enchanted` is who has it. */
  readonly equipmentDrops?: (Conditional<ValueEffect> & {
    enchanted: "attacker" | "victim";
  })[];
  /** Entity parameters on the fishing player. */
  readonly fishingLuckBonus?: Conditional<ValueEffect>[];
  /** Entity parameters on the fishing player. Seconds less to wait for a bite. */
  readonly fishingTimeReduction?: Conditional<ValueEffect>[];
  /** Entity parameters on the entity hitting the block; for a projectile, the projectile. */
  readonly hitBlock?: Conditional<EntityEffect>[];
  /** Damage parameters. */
  readonly knockback?: Conditional<ValueEffect>[];
  /** Item parameters. Durability used. */
  readonly itemDamage?: Conditional<ValueEffect>[];
  /** Location parameters. Runs when the entity moves; attribute modifiers come off when it stops matching. */
  readonly locationChanged?: Conditional<LocationEffect>[];
  /** Entity parameters on the killed mob. */
  readonly mobExperience?: Conditional<ValueEffect>[];
  /** Damage parameters. */
  readonly postAttack?: Targeted<EntityEffect>[];
  /** 1.21.11+. Damage parameters; the effect lands on the attacker. */
  readonly postPiercingAttack?: Conditional<EntityEffect>[];
  /** The item can't be taken out of an armor slot. */
  readonly preventArmorChange?: true;
  /** The item isn't dropped on death. */
  readonly preventEquipmentDrop?: true;
  /** Entity parameters on the one drawing. Projectiles past the first can't be picked up. */
  readonly projectileCount?: Conditional<ValueEffect>[];
  /** Item parameters on the ammunition. Entities a shot passes through. */
  readonly projectilePiercing?: Conditional<ValueEffect>[];
  /** Entity parameters on the newly fired projectile. */
  readonly projectileSpawned?: Conditional<EntityEffect>[];
  /** Entity parameters on the shooter. Degrees from the aim line. */
  readonly projectileSpread?: Conditional<ValueEffect>[];
  /** Item parameters. Durability per experience point; Mending uses 2. */
  readonly repairWithXp?: Conditional<ValueEffect>[];
  /** Damage parameters. A mace smash's damage per block fallen. */
  readonly smashDamagePerFallenBlock?: Conditional<ValueEffect>[];
  /** Entity parameters on the holder. Every tick. */
  readonly tick?: Conditional<EntityEffect>[];
  /** Entity parameters on the trident. */
  readonly tridentReturnAcceleration?: Conditional<ValueEffect>[];
  /** Above 0 makes a trident a spin attack instead of a throw. */
  readonly tridentSpinAttackStrength?: ValueEffect;
  /** The throw sound, one entry per level. */
  readonly tridentSound?: SoundRef[];
}

// The `consumable` item component: how long using the item takes, how it looks, and what eating it does.
import type { MobEffect } from "../resource.generated";
import type { SoundEvent } from "../sound";

/** The arm/view animation while the item is used. Use `ItemUseAnimation.NONE`. */
export const ItemUseAnimation = {
  NONE: "none",
  EAT: "eat",
  DRINK: "drink",
  BLOCK: "block",
  BOW: "bow",
  /** Written `spear` before 1.21.11. */
  TRIDENT: "trident",
  /** 1.21.11+. */
  SPEAR: "spear",
  CROSSBOW: "crossbow",
  SPYGLASS: "spyglass",
  TOOT_HORN: "toot_horn",
  BRUSH: "brush",
  /** 1.21.4+. */
  BUNDLE: "bundle",
} as const;
export type ItemUseAnimation =
  (typeof ItemUseAnimation)[keyof typeof ItemUseAnimation];

/** A sound event, or one heard only within `range` blocks. */
export type ConsumeSound =
  | SoundEvent
  | { readonly id: SoundEvent; readonly range?: number };

/** A mob effect to give, as `apply_effects` takes it. */
export interface EffectInstance {
  readonly id: MobEffect;
  /** 0 is level I. */
  readonly amplifier?: number;
  /** In ticks. */
  readonly duration?: number;
  readonly ambient?: boolean;
  readonly showParticles?: boolean;
  readonly showIcon?: boolean;
}

/** One `on_consume_effects` entry. Build it with {@link ConsumeEffect}. */
export type ConsumeEffect =
  | {
      readonly type: "apply_effects";
      readonly effects: readonly EffectInstance[];
      readonly probability?: number;
    }
  | { readonly type: "remove_effects"; readonly effects: readonly MobEffect[] }
  | { readonly type: "clear_all_effects" }
  | { readonly type: "teleport_randomly"; readonly diameter?: number }
  | { readonly type: "play_sound"; readonly sound: ConsumeSound };

/** What eating the item does, e.g. `ConsumeEffect.applyEffects([{ id: MobEffect.SPEED, duration: 200 }])`. */
export const ConsumeEffect = {
  /** Gives `effects`, all at once with chance `probability` (0-1, default 1). */
  applyEffects: (
    effects: readonly EffectInstance[],
    probability?: number,
  ): ConsumeEffect => ({ type: "apply_effects", effects, probability }),
  removeEffects: (...effects: MobEffect[]): ConsumeEffect => ({
    type: "remove_effects",
    effects,
  }),
  clearAllEffects: (): ConsumeEffect => ({ type: "clear_all_effects" }),
  /** Like a chorus fruit; `diameter` defaults to 16. */
  teleportRandomly: (diameter?: number): ConsumeEffect => ({
    type: "teleport_randomly",
    diameter,
  }),
  playSound: (sound: ConsumeSound): ConsumeEffect => ({
    type: "play_sound",
    sound,
  }),
};

/** The `consumable` component (1.21.2+), for {@link ItemBuilder.consumable}. */
export interface Consumable {
  /** Seconds to finish using it (default 1.6). A huge value makes an item that's held in use and never eaten. */
  readonly consumeSeconds?: number;
  /** Default `eat`. */
  readonly animation?: ItemUseAnimation;
  /** Played while using and on finishing. */
  readonly sound?: ConsumeSound;
  /** The item particles while using it (default true). */
  readonly hasConsumeParticles?: boolean;
  readonly onConsumeEffects?: readonly ConsumeEffect[];
}

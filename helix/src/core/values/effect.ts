import { Byte } from "./nbt";
import { LoweredValue } from "./value";
import {
  asByte,
  defineEntityNbt,
  field,
  nested,
  type EntityNbtSchema,
} from "./entity-nbt";
import type { MobEffect } from "./resource.generated";

/**
 * One mob effect instance, typed:
 *
 *   Effect({ id: MobEffect.SLOWNESS, amplifier: 127, duration: -1, showParticles: false })
 *     // 1.20.2+ -> {id:"minecraft:slowness",amplifier:127b,duration:-1,show_particles:0b}
 *     // 1.20.1  -> {Id:2,Amplifier:127b,Duration:-1,ShowParticles:0b}
 */
export interface EffectFields {
  id: MobEffect;
  /** Level I is 0. */
  amplifier?: number;
  /** Ticks; `-1` is infinite. */
  duration?: number;
  /** Semi-transparent particles, as from a beacon. */
  ambient?: boolean;
  showParticles?: boolean;
  /**
   * Whether the effect shows in the GUI. Only settable through NBT, since `/effect` ties it
   * to particles.
   */
  showIcon?: boolean;
  /** A lower-amplifier effect of the same type, restored when this one ends. */
  hiddenEffect?: EffectFields;
}

/** An effect id in an NBT compound: numeric before 1.20.2, the namespaced id since. */
export class EffectIdNbt extends LoweredValue {
  constructor(readonly effect: MobEffect) {
    super();
  }
}

export const EFFECT: EntityNbtSchema<EffectFields> = {
  id: field({
    key: "id",
    was: { key: "Id", until: "1.20.2" },
    encode: (effect: MobEffect) => new EffectIdNbt(effect),
  }),
  amplifier: field({
    key: "amplifier",
    was: { key: "Amplifier", until: "1.20.2" },
    encode: Byte,
  }),
  duration: field({
    key: "duration",
    was: { key: "Duration", until: "1.20.2" },
  }),
  ambient: field({
    key: "ambient",
    was: { key: "Ambient", until: "1.20.2" },
    encode: asByte,
  }),
  showParticles: field({
    key: "show_particles",
    was: { key: "ShowParticles", until: "1.20.2" },
    encode: asByte,
  }),
  showIcon: field({
    key: "show_icon",
    was: { key: "ShowIcon", until: "1.20.2" },
    encode: asByte,
  }),
  hiddenEffect: field<EffectFields>({
    key: "hidden_effect",
    was: { key: "HiddenEffect", until: "1.20.2" },
    // The schema refers to itself, so look `EFFECT` up when the field is encoded.
    encode: (fields) => nested(EFFECT)(fields),
  }),
};

/** {@link EffectFields} as an NBT compound. */
export const Effect = defineEntityNbt<EffectFields>(EFFECT);

// `BiomeEffects`: the atmosphere setters (colours, particles, sounds, music).
import { Particle } from "../resource.generated";
import { SoundEvent } from "../sound";
import type { GrassColorModifier } from "./enums";
import type {
  BiomeColor,
  EffectsState,
  MoodSoundOpts,
  MusicOpts,
} from "./types";

/** `"#7fa1ff"` | `0x7fa1ff` -> `8364543`. */
function packColor(color: BiomeColor): number {
  if (typeof color === "number") return color;
  const rgb = Number.parseInt(color.slice(1), 16);
  if (Number.isNaN(rgb))
    throw new Error(`Invalid biome colour "${color}" (expected #RRGGBB)`);
  return rgb;
}

/**
 * A biome's atmosphere: colours, particles, sounds and music. Built through
 * {@link BiomeDef.effects}.
 *
 * Where each setting lands in the file depends on the version; see `ATTRIBUTES_DATA_VERSION`.
 */
export class BiomeEffects {
  /** The effect settings, read by the IR. */
  readonly state: EffectsState = { colors: {}, musicList: [] };

  /** Fog colour seen at distance. Moves to `visual/fog_color` on 1.21.11+. */
  fogColor(color: BiomeColor): this {
    this.state.colors.fog_color = packColor(color);
    return this;
  }

  /** Sky colour. Moves to `visual/sky_color` on 1.21.11+. */
  skyColor(color: BiomeColor): this {
    this.state.colors.sky_color = packColor(color);
    return this;
  }

  /** Water tint. Stays in `effects` on every version. */
  waterColor(color: BiomeColor): this {
    this.state.colors.water_color = packColor(color);
    return this;
  }

  /** Underwater fog colour. Moves to `visual/water_fog_color` on 1.21.11+. */
  waterFogColor(color: BiomeColor): this {
    this.state.colors.water_fog_color = packColor(color);
    return this;
  }

  /** Leaf tint override (default: derived from climate). */
  foliageColor(color: BiomeColor): this {
    this.state.colors.foliage_color = packColor(color);
    return this;
  }

  /** Grass tint override (default: derived from climate). */
  grassColor(color: BiomeColor): this {
    this.state.colors.grass_color = packColor(color);
    return this;
  }

  /** Dried-foliage tint. 1.21.5+; dropped on older versions. */
  dryFoliageColor(color: BiomeColor): this {
    this.state.colors.dry_foliage_color = packColor(color);
    return this;
  }

  /** One of the two built-in grass recolours (dark forest / swamp). */
  grassColorModifier(modifier: GrassColorModifier): this {
    this.state.grassModifier = modifier;
    return this;
  }

  /** An ambient particle (like a warped forest's motes), at `probability` per tick. */
  particle(particle: Particle, probability: number): this {
    return this.particleRaw({ type: particle.render() }, probability);
  }

  /**
   * Particle with extra options (`dust`, `block`...); `options` is the particle object as-is.
   */
  particleRaw(options: Record<string, unknown>, probability: number): this {
    this.state.particleSpec = { options, probability };
    return this;
  }

  /** The continuous background loop (e.g. `SoundEvent.AMBIENT_CAVE`). */
  ambientSound(sound: SoundEvent, range?: number): this {
    this.state.ambient = { sound, range };
    return this;
  }

  /** The occasional dark-cave scare sound. */
  moodSound(sound: SoundEvent, opts: MoodSoundOpts): this {
    this.state.mood = { sound, ...opts };
    return this;
  }

  /** The rare "additions" sound, rolled at `tickChance` per tick. */
  additionsSound(sound: SoundEvent, tickChance: number): this {
    this.state.additions = { sound, tickChance };
    return this;
  }

  /**
   * Adds a music track. Repeatable on 1.21.4-1.21.10 (weighted list).
   * Older versions and 1.21.11+ only use the first call.
   */
  music(sound: SoundEvent, opts: MusicOpts): this {
    this.state.musicList.push({ sound, ...opts });
    return this;
  }

  /** Music volume in this biome (**1.21.4+**), 0..1. */
  musicVolume(volume: number): this {
    this.state.volume = volume;
    return this;
  }
}

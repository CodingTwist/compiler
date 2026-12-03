// Shapes a biome's effects for a version: the old `effects` object, or 1.21.11+ `attributes`.
import { VersionProfile } from "../../../../versions/profile";
import type { EffectsState, MusicEntry } from "../../../values/biome/types";
import {
  ATTRIBUTES_DATA_VERSION,
  DRY_FOLIAGE_DATA_VERSION,
  MUSIC_LIST_DATA_VERSION,
} from "./versions";

/** The colours that stay in `effects` on every version. */
function tintJson(
  state: EffectsState,
  version: VersionProfile,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (state.colors.water_color !== undefined)
    out.water_color = state.colors.water_color;
  if (state.colors.foliage_color !== undefined)
    out.foliage_color = state.colors.foliage_color;
  if (state.colors.grass_color !== undefined)
    out.grass_color = state.colors.grass_color;
  if (
    state.colors.dry_foliage_color !== undefined &&
    version.dataVersion >= DRY_FOLIAGE_DATA_VERSION
  ) {
    out.dry_foliage_color = state.colors.dry_foliage_color;
  }
  if (state.grassModifier !== undefined) out.grass_color_modifier = state.grassModifier;
  return out;
}

function musicJson(entry: MusicEntry): Record<string, unknown> {
  return {
    sound: entry.sound.render(),
    min_delay: entry.minDelay,
    max_delay: entry.maxDelay,
    replace_current_music: entry.replaceCurrentMusic ?? false,
  };
}

/** The `effects` object for `version` (pre-1.21.11 shape includes ambience). */
export function effectsJson(
  state: EffectsState,
  version: VersionProfile,
): Record<string, unknown> {
  const out = tintJson(state, version);
  if (version.dataVersion >= ATTRIBUTES_DATA_VERSION) return out;

  for (const key of ["sky_color", "fog_color", "water_fog_color"] as const) {
    if (state.colors[key] !== undefined) out[key] = state.colors[key];
  }
  if (state.particleSpec) {
    out.particle = {
      options: state.particleSpec.options,
      probability: state.particleSpec.probability,
    };
  }
  if (state.ambient) {
    out.ambient_sound =
      state.ambient.range === undefined
        ? state.ambient.sound.render()
        : { sound_id: state.ambient.sound.render(), range: state.ambient.range };
  }
  if (state.mood) {
    out.mood_sound = {
      sound: state.mood.sound.render(),
      tick_delay: state.mood.tickDelay,
      block_search_extent: state.mood.blockSearchExtent,
      offset: state.mood.offset,
    };
  }
  if (state.additions) {
    out.additions_sound = {
      sound: state.additions.sound.render(),
      tick_chance: state.additions.tickChance,
    };
  }
  if (state.musicList.length) {
    if (version.dataVersion >= MUSIC_LIST_DATA_VERSION) {
      out.music = state.musicList.map((entry) => ({
        weight: entry.weight ?? 1,
        data: musicJson(entry),
      }));
    } else {
      out.music = musicJson(state.musicList[0]);
    }
  }
  if (
    state.volume !== undefined &&
    version.dataVersion >= MUSIC_LIST_DATA_VERSION
  ) {
    out.music_volume = state.volume;
  }
  return out;
}

/**
 * The `attributes` entries for 1.21.11+; empty on older versions, where `effectsJson`
 * has them.
 */
export function attributesJson(
  state: EffectsState,
  version: VersionProfile,
): Record<string, unknown> {
  if (version.dataVersion < ATTRIBUTES_DATA_VERSION) return {};
  const out: Record<string, unknown> = {};
  const visual = {
    fog_color: state.colors.fog_color,
    sky_color: state.colors.sky_color,
    water_fog_color: state.colors.water_fog_color,
  };
  for (const [name, value] of Object.entries(visual)) {
    if (value !== undefined) out[`minecraft:visual/${name}`] = value;
  }
  if (state.particleSpec) {
    out["minecraft:visual/ambient_particles"] = [
      {
        particle: state.particleSpec.options,
        probability: state.particleSpec.probability,
      },
    ];
  }
  const sounds: Record<string, unknown> = {};
  if (state.ambient) {
    sounds.loop =
      state.ambient.range === undefined
        ? state.ambient.sound.render()
        : { sound_id: state.ambient.sound.render(), range: state.ambient.range };
  }
  if (state.mood) {
    sounds.mood = {
      sound: state.mood.sound.render(),
      tick_delay: state.mood.tickDelay,
      block_search_extent: state.mood.blockSearchExtent,
      offset: state.mood.offset,
    };
  }
  if (state.additions) {
    sounds.additions = {
      sound: state.additions.sound.render(),
      tick_chance: state.additions.tickChance,
    };
  }
  if (Object.keys(sounds).length)
    out["minecraft:audio/ambient_sounds"] = sounds;
  if (state.musicList.length) {
    out["minecraft:audio/background_music"] = {
      default: musicJson(state.musicList[0]),
    };
  }
  if (state.volume !== undefined) out["minecraft:audio/music_volume"] = state.volume;
  return out;
}

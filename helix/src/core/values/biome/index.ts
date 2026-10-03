// Biome definitions for `dp.biome(name, new BiomeDef()...)`.
//
// Settings are version-agnostic; the IR (`ir/lower/biome/`) shapes them for the target version.
export { BiomeDef } from "./def";
export { BiomeEffects } from "./effects";
export {
  CarveStep,
  DecorationStep,
  GrassColorModifier,
  SpawnCategory,
  TemperatureModifier,
} from "./enums";
export type {
  BiomeColor,
  MoodSoundOpts,
  MusicOpts,
  SpawnCostOpts,
  SpawnerOpts,
  WorldgenRef,
} from "./types";

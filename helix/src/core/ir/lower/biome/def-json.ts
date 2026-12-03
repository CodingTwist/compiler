// Shapes a `BiomeDef` into the biome JSON a version expects.
import { VersionProfile } from "../../../../versions/profile";
import { attributesJson, effectsJson } from "./effects-json";
import { CarveStep } from "../../../values/biome/enums";
import type { BiomeDef } from "../../../values/biome";
import { ATTRIBUTES_DATA_VERSION, CARVER_LIST_DATA_VERSION } from "./versions";

/** The biome JSON, in the shape `version` expects. */
export function biomeJson(
  def: BiomeDef,
  version: VersionProfile,
): Record<string, unknown> {
  const state = def.state;
  const out: Record<string, unknown> = {
    has_precipitation: state.precipitation,
    temperature: state.temperature,
    downfall: state.downfall,
    effects: effectsJson(state.effects.state, version),
  };
  if (state.temperatureModifier !== undefined) {
    out.temperature_modifier = state.temperatureModifier;
  }
  if (state.creatureSpawnProbability !== undefined) {
    out.creature_spawn_probability = state.creatureSpawnProbability;
  }

  const attributes = {
    ...attributesJson(state.effects.state, version),
    ...(version.dataVersion >= ATTRIBUTES_DATA_VERSION
      ? state.attributeOverrides
      : {}),
  };
  if (Object.keys(attributes).length) out.attributes = attributes;

  const spawners: Record<string, unknown> = {};
  for (const [category, entries] of state.spawners) spawners[category] = entries;
  out.spawners = spawners;
  out.spawn_costs = state.spawnCosts;

  const air = state.carverRefs.get(CarveStep.AIR) ?? [];
  const liquid = state.carverRefs.get(CarveStep.LIQUID) ?? [];
  if (version.dataVersion >= CARVER_LIST_DATA_VERSION) {
    out.carvers = [...air, ...liquid];
  } else {
    const carvers: Record<string, unknown> = {};
    if (air.length) carvers[CarveStep.AIR] = air;
    if (liquid.length) carvers[CarveStep.LIQUID] = liquid;
    out.carvers = carvers;
  }

  out.features = state.featureSteps.map((step) => [...step]);
  return state.rawJson ? { ...out, ...state.rawJson } : out;
}

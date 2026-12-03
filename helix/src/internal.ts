// Compiler machinery for packages built on helix (spool, twine, helix-cli), kept out of the
// main entry so pack authors' completions stay clean.
//
//   import { FunctionNode, renderValue } from "@helix-mc/helix/internal";
export * from "./core/ir/node";
export * from "./core/ir/lower";
export { analyzeCost, NBT_READ_MIN_PERIOD } from "./core/report/cost";
export { analyzeProfile } from "./core/report/profile";
export { RUNTIME_TARGETS } from "./core/ir/target";
export * as versionProfiles from "./versions/profiles";
export { normalizeId, validateRegistryId } from "./versions/registry";
export { TRIGGERS } from "./core/values/advancement/triggers.generated";
export type {
  TriggerField,
  TriggerFieldKind,
  TriggerSchema,
} from "./core/values/advancement/schema";
export {
  COMPONENTS,
  LOOT_CONDITIONS,
  LOOT_FUNCTIONS,
  SHAPES,
} from "./core/values/schema/vanilla.generated";
export type { Field, Gate, Schema, Shape } from "./core/values/schema/shape";

import type { Datapack } from "./core/ir/datapack";
import { buildResourcePack } from "./core/codegen/resource-pack";
import type { AdvancementDef } from "./core/values/advancement";

/** The pack's registered advancements (name -> definition), for layers that rewire rewards. */
export const advancementDefs = (
  dp: Datapack,
): ReadonlyMap<string, AdvancementDef> => dp.advancementDefs;

/** Whether the pack has anything to put in a resource pack. */
export const hasAssets = (dp: Datapack): boolean =>
  buildResourcePack(dp).size > 0 ||
  dp.assetSources.length > 0 ||
  dp.vanillaTextureDefs.size > 0;
export { HelixBuildError, type BuildProblem } from "./core/ir/build-errors";
export { authorFrame } from "./core/debug/sources";

// NBT paths from strings. Authors get typed views instead (`sel.data.as(...)`, `StorageData`).
export { NbtPath } from "./core/values/nbt/path";
export { Path, type EquipmentSlot } from "./core/values/paths";

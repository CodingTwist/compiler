// Compiler machinery for packages built on helix (spool, twine, the CLI), kept out of the
// main entry so pack authors' completions stay clean.
//
//   import { FunctionNode, renderValue } from "helix/internal";
export * from "./core/ir/node";
export * from "./core/ir/lower";
export { analyzeCost, formatCostReport, NBT_READ_MIN_PERIOD } from "./core/report/cost";
export { analyzeProfile, formatProfileReport, toFoldedStacks } from "./core/report/profile";
export { normalizeId, validateRegistryId } from "./versions/registry";
export { TRIGGERS } from "./core/values/advancement/triggers.generated";
export type { TriggerField, TriggerFieldKind, TriggerSchema } from "./core/values/advancement/schema";
export { COMPONENTS, LOOT_CONDITIONS, LOOT_FUNCTIONS, SHAPES } from "./core/values/schema/vanilla.generated";
export type { Field, Gate, Schema, Shape } from "./core/values/schema/shape";

import type { Datapack } from "./core/ir/datapack";
import type { AdvancementDef } from "./core/values/advancement";

/** The pack's registered advancements (name → definition), for layers that rewire rewards. */
export const advancementDefs = (dp: Datapack): ReadonlyMap<string, AdvancementDef> => dp.advancementDefs;

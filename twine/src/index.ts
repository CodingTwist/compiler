export { Module, defineModule } from "./core/module.decorator";
export { DatapackFactory, consolidateTick } from "./core/factory";
export { moduleFn } from "./core/module-fn";
export type { FactoryOptions } from "./core/factory";
export { On, Every, on, every, HandlerGroup } from "./core/events";
export type { OnOptions, EventHandler } from "./core/events";
export { buildEnv, isDev } from "./core/env";
export {
  DIFFICULTIES,
  DIFFICULTY,
  defineDifficulty,
  setDifficulty,
} from "@helix-mc/spool/plugins/difficulty";
export type { Difficulty } from "@helix-mc/spool/plugins/difficulty";
export { Bench, CustomItem, Upgrade } from "./item/decorators";
export {
  BenchCarry,
  OnAttack,
  OnRightClick,
  OnTap,
  OnUse,
  WhileHeld,
} from "./item/handlers";
export { fitted, itemOf, withUpgrades } from "./item/pack";
export { guardedRecipe } from "./item/guarded-recipe";
export { defineBoss, BossBuilder } from "./boss/builder";
export { defineMob, MobBuilder, writeMobPreview } from "./mob";
export type {
  MobModuleOpts,
  MobModuleRef,
  MobPreview,
  MobStates,
  MobPreviewOpts,
} from "./mob";
export type {
  AbilityOpts,
  BarStyle,
  BossBody,
  BossModuleOpts,
  BossbarColor,
  PhaseOpts,
} from "./boss/builder";
export { registerItem, registerItemGiveCommands } from "./item/registry";
export type {
  BenchMeta,
  CustomItemMeta,
  ItemParts,
  Rarity,
  UpgradeMeta,
  VariantParts,
} from "./item/types";
export type { ItemClass } from "./core/module.interface";
export { StateMachine } from "./state-machine";
export type { StateBody, StateConfig } from "./state-machine";
export type {
  BuildEnv,
  ConfiguredModule,
  DatapackModule,
  ModuleClass,
  ModuleMetadata,
  ModuleRef,
  ModuleScope,
} from "./core/module.interface";
export type {
  AreaTrigger,
  EntrancesTrigger,
  PlayersTrigger,
  ScoreTrigger,
  Vec3,
  Zone,
} from "./core/area";
export { Logger } from "./logger";
export type { LogLevel, NamespaceLogger } from "./logger";

/**
 * spool: opt-in helpers built on helix's public API.
 *
 * This barrel only exports types; nothing is active until you install plugins:
 *
 *   import { installKit } from "@helix-mc/spool";
 *   import { holding } from "@helix-mc/spool/plugins/holding";
 *   import { clip } from "@helix-mc/spool/plugins/clip";
 *   installKit([holding, clip]);
 *
 * To add a plugin, see spool/CLAUDE.md.
 */

export type { KitPlugin } from "./plugin";
export { installKit } from "./kit";
export { inertBase, inertItem } from "./inert";
export { hashOf } from "./hash";
export { groundBlocks, type GroundBlocks } from "./ground";

// Type for `dp.entitySet()` results. Doesn't install the plugin.
export { EntitySet } from "./plugins/entity_set";

// Type for `asCaller.paper()` results. Doesn't install the plugin.
export { PaperOps } from "./plugins/native";

// Types for `dp.playerMotion()`. Doesn't install the plugin.
export type {
  PlayerMotion,
  LocalVelocity,
  GlobalVelocity,
  Speed,
} from "./plugins/player_motion";

// Types for `dp.raycast()` results. Doesn't install the plugin.
export type {
  RaycastRef,
  RaycastOptions,
  Ray,
  LookRay,
} from "./plugins/raycast";

// Types for `dp.gui()` results. Doesn't install the plugin.
export type {
  Gui,
  GuiHost,
  GuiSpec,
  GuiSlot,
  SocketSlot,
  ButtonSlot,
  OutputSlot,
  CarryOptions,
  CarryEdit,
  Held,
} from "./plugins/gui";

// Types for `dp.grapple()` results. Doesn't install the plugin.
export type { Grapple, GrappleOptions } from "./plugins/grapple";

// Types for `asCaller.ballistic()` results. `solveLaunch` itself needs no install.
export type {
  LaunchOptions,
  LaunchSolution,
  BallisticOptions,
  ProjectileProfile,
} from "./plugins/ballistics";

// Type for `locator(dp)` results; it needs no install.
export type { Locator } from "./plugins/locator";
// Types for `hud(dp)`; it needs no install.
export type { Hud, HudNumber, Meter, MeterOptions } from "./plugins/hud";

// Types for `dp.probe()` results. Doesn't install the plugin.
export type { Suite, ProbeCase, ProbeOptions } from "./plugins/probe";

// Types for `dp.clip()`/`dp.cutscene()` results. Doesn't install the plugin.
export {
  Clip,
  Cutscene,
  TransformTrack,
  NbtTrack,
  TpTrack,
  modelTarget,
  type Track,
  type TrackMode,
  type NbtValue,
  type ModelTarget,
  type TransformMember,
  type Keyframe,
  type Ease,
} from "./plugins/clip";

// Types for `asCaller.particleRing()` options. Doesn't install the plugin.
export type { RingOptions } from "./plugins/particles";

// Types for `rig(dp, ...)` results; it needs no install.
export type { Rig, RigOptions, Relay } from "./plugins/rig";

// Types for `defineMob(...).build(name)` results; it needs no install.
export type { Mob, MobBuilder, MobOptions, MobStates } from "./plugins/mob";

// The level type for `difficulty(dp)`; it needs no install.
export type { Difficulty } from "./plugins/difficulty";

// Types for `sequence(dp, ...)` results; it needs no install.
export type {
  Sequence,
  SequenceOpts,
  Step as SequenceStep,
} from "./plugins/sequence";

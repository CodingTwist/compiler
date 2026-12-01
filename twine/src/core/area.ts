/** Area geometry: zones a player can stand in, and the triggers that switch an area on. */

import type { Selector } from "@helix-mc/helix";

/** A world position / corner: `[x, y, z]`. */
export type Vec3 = [number, number, number];

/**
 * A volume a player can be inside. Several zones in one `zones` trigger form a union.
 *
 * - `sphere`: within `radius` blocks of `center`, in 3D.
 * - `cuboid`: inside the box between corners `from` and `to` (inclusive, any order).
 */
export type Zone =
  | { shape: "sphere"; center: Vec3; radius: number }
  | { shape: "cuboid"; from: Vec3; to: Vec3 };

/**
 * How an `area` switches itself on.
 *
 * - `entrances`: a room entered through doorways; see {@link EntrancesTrigger}.
 * - `region`: one sphere.
 * - `cuboid`: one box.
 * - `zones`: a union of spheres and boxes, for irregular areas.
 * - `score`: while `#<target> <objective>` equals a value or is in a range.
 * - `players`: while any player matches a {@link Selector} (tagged, scored, holding
 * something...).
 *
 * Presence triggers (`entrances`, `region`, `cuboid`, `zones`, `players`) turn the area off when
 * nobody matches. `score` latches on until something calls `deactivate`.
 * Areas with no trigger are activated with `/function <ns>:<name>/activate`.
 */
export type AreaTrigger =
  | { kind: "region"; center: Vec3; radius: number }
  | { kind: "cuboid"; from: Vec3; to: Vec3 }
  | { kind: "zones"; zones: Zone[] }
  | EntrancesTrigger
  | PlayersTrigger
  | ScoreTrigger;

/**
 * A room entered through doorways, for places too irregular or overlapping to bound.
 *
 * A player is in the room from walking into one of its `zones` until they walk into another
 * room's in the same `group`, or something calls `<name>/place` as them. The area is on while
 * anyone is in it. Walking in runs `onEnter` as the player.
 *
 * Membership is a per-player score in the objective named `group`, so a pack can copy it (to
 * restore it on respawn, say). Entry is armed by `location` advancements; a dormant room still
 * costs one `if entity` per tick, since the score can change without an entrance.
 */
export interface EntrancesTrigger {
  kind: "entrances";
  zones: Zone[];
  /** Rooms sharing a group are exclusive per player. Also the objective's name. Default `room`. */
  group?: string;
}

/**
 * Activates an area while any player matches {@link selector}.
 *
 * Turns off again once nobody matches, unless `latch: true`.
 */
export interface PlayersTrigger {
  kind: "players";
  selector: Selector;
  /** Default `false`. `true` keeps the area on until `<name>/deactivate`. */
  latch?: boolean;
}

/**
 * Activates an area from a score. Give exactly one of {@link equals} or {@link matches}.
 *
 * Latches on until `<name>/deactivate` by default; `latch: false` turns it off when the score stops
 * matching.
 */
export interface ScoreTrigger {
  kind: "score";
  objective: string;
  target: string;
  /** Activate while the score is exactly this. Mutually exclusive with {@link matches}. */
  equals?: number;
  /** Activate while the score is within this inclusive band; omit a bound to leave it open. */
  matches?: { min?: number; max?: number };
  /** Default `true`. `false` turns the area off once the score stops matching. */
  latch?: boolean;
}

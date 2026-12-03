import type { SlotRange } from "./predicate/types";
// Small fixed vocabularies, typed for autocomplete and typo checks.

/** The four game modes. Use `Gamemode.SURVIVAL`; the type is the union of their ids. */
export const Gamemode = {
  SURVIVAL: "survival",
  CREATIVE: "creative",
  ADVENTURE: "adventure",
  SPECTATOR: "spectator",
} as const;
export type Gamemode = (typeof Gamemode)[keyof typeof Gamemode];

/** Selector `sort=` order. Use `Sort.NEAREST`. */
export const Sort = {
  NEAREST: "nearest",
  FURTHEST: "furthest",
  RANDOM: "random",
  ARBITRARY: "arbitrary",
} as const;
export type Sort = (typeof Sort)[keyof typeof Sort];

/** `entity_anchor`: the point `facing`/`anchored` aims from. Use `EntityAnchor.EYES`. */
export const EntityAnchor = {
  EYES: "eyes",
  FEET: "feet",
} as const;
export type EntityAnchor = (typeof EntityAnchor)[keyof typeof EntityAnchor];

/** `swing_animation` (26.3+): which arm `/swing` animates. */
export const SwingAnimation = {
  NONE: "none",
  WHACK: "whack",
  STAB: "stab",
} as const;
export type SwingAnimation =
  (typeof SwingAnimation)[keyof typeof SwingAnimation];

/** A block face or facing. Use `Direction.UP`. */
export const Direction = {
  DOWN: "down",
  UP: "up",
  NORTH: "north",
  EAST: "east",
  SOUTH: "south",
  WEST: "west",
} as const;
export type Direction = (typeof Direction)[keyof typeof Direction];

/** The volume slider a sound plays under. Use `SoundSource.HOSTILE`. */
export const SoundSource = {
  MASTER: "master",
  MUSIC: "music",
  RECORD: "record",
  WEATHER: "weather",
  BLOCK: "block",
  HOSTILE: "hostile",
  NEUTRAL: "neutral",
  PLAYER: "player",
  AMBIENT: "ambient",
  VOICE: "voice",
  UI: "ui",
} as const;
export type SoundSource = (typeof SoundSource)[keyof typeof SoundSource];

/**
 * `execute on <relation>`: switch the executor to a related entity.
 *
 * The only way to reach state NBT doesn't expose, like a mob's current attack `TARGET`.
 * No match means no executor, so the chain does nothing.
 */
export const Relation = {
  ATTACKER: "attacker",
  CONTROLLER: "controller",
  LEASHER: "leasher",
  ORIGIN: "origin",
  OWNER: "owner",
  PASSENGERS: "passengers",
  TARGET: "target",
  VEHICLE: "vehicle",
} as const;
export type Relation = (typeof Relation)[keyof typeof Relation];

/**
 * The named text colours: 16 vanilla colours plus `reset`. Use `Color.GOLD`; hex is also
 * allowed.
 */
export const Color = {
  BLACK: "black",
  DARK_BLUE: "dark_blue",
  DARK_GREEN: "dark_green",
  DARK_AQUA: "dark_aqua",
  DARK_RED: "dark_red",
  DARK_PURPLE: "dark_purple",
  GOLD: "gold",
  GRAY: "gray",
  DARK_GRAY: "dark_gray",
  BLUE: "blue",
  GREEN: "green",
  AQUA: "aqua",
  RED: "red",
  LIGHT_PURPLE: "light_purple",
  YELLOW: "yellow",
  WHITE: "white",
  RESET: "reset",
} as const;
export type Color = (typeof Color)[keyof typeof Color];

/** The 16 dye colours, for banners, sheep, signs and the like. Use `DyeColor.RED`. */
export const DyeColor = {
  WHITE: "white",
  ORANGE: "orange",
  MAGENTA: "magenta",
  LIGHT_BLUE: "light_blue",
  YELLOW: "yellow",
  LIME: "lime",
  PINK: "pink",
  GRAY: "gray",
  LIGHT_GRAY: "light_gray",
  CYAN: "cyan",
  PURPLE: "purple",
  BLUE: "blue",
  BROWN: "brown",
  GREEN: "green",
  RED: "red",
  BLACK: "black",
} as const;
export type DyeColor = (typeof DyeColor)[keyof typeof DyeColor];

/** `operation` (scoreboard players operation) */
export type ScoreboardOperation =
  | "="
  | "+="
  | "-="
  | "*="
  | "/="
  | "%="
  | "<"
  | ">"
  | "><";

/** `template_rotation` */
export type TemplateRotation =
  | "none"
  | "clockwise_90"
  | "counterclockwise_90"
  | "180";

/** `template_mirror` */
export type TemplateMirror = "none" | "front_back" | "left_right";

/** An axis combination for `align`/`positioned`, in x-y-z order. */
export type Swizzle = "x" | "y" | "z" | "xy" | "xz" | "yz" | "xyz";

// Free-text / open-vocabulary parsers kept as `string` (with a meaningful name).
export type Message = string; // `message`
/** A slot name or range for `item`, `loot` and `execute if items`; closed so a typo like `*` fails to compile. */
export type ItemSlot = SlotRange;

/**
 * Typed slot names for `item replace`/`item modify`, e.g. `Slot.MAINHAND`. Use
 * `container(n)`/`hotbar(n)` for indexed slots.
 */
export const Slot = {
  MAINHAND: "weapon.mainhand",
  OFFHAND: "weapon.offhand",
  HEAD: "armor.head",
  CHEST: "armor.chest",
  LEGS: "armor.legs",
  FEET: "armor.feet",
  /** `saddle` - a saddled mob's saddle. */
  SADDLE: "saddle",
  /** `contents` - the one item an item display, item frame or dropped item holds. */
  CONTENTS: "contents",
  /** `player.cursor` - the item a player is carrying with the mouse in an open screen. */
  CURSOR: "player.cursor",
  /** `container.<n>` - a slot in the target's container (chest, player inventory). */
  container: (index: number): ItemSlot => `container.${index}`,
  /** `hotbar.<n>` - a player's hotbar slot 0-8. */
  hotbar: (index: number): ItemSlot => `hotbar.${index}`,
  /** `inventory.<n>` - a player's main inventory (the 27 slots above the hotbar), 0-26. */
  inventory: (index: number): ItemSlot => `inventory.${index}`,
  /** `player.crafting.<n>` - a player's 2x2 inventory crafting grid, 0-3. */
  crafting: (index: number): ItemSlot => `player.crafting.${index}`,
} as const;

export type ScoreboardSlot = string; // `scoreboard_slot`
export type Objective = string; // `objective` (objective name)
export { Team } from "./team";
/** A `team_color`: one of the named `Color`s; closed so a typo fails to compile. */
export type TeamColor = Color;
export type HexColor = string; // `hex_color`
export type Uuid = string; // `uuid`
export type ObjectiveCriteria = string; // `objective_criteria`

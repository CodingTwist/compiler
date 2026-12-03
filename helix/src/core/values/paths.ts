// Common NBT paths as typed constants. Hand-picked; use `NbtPath("...")` for others.
//
//   self.data.at(Path.Entity.Health)      // autocompletes, is an NbtPath
//   asCaller.block(here).remove(NbtPath("Items[0]"))  // free path, wrapped explicitly
//
// Some keys were renamed across versions (e.g. ActiveEffects -> active_effects in 1.20.5+).
import { NbtPath } from "./nbt/path";
import { Slot } from "./enums";

/** Equipment slots a player's NBT stores by name. */
export type EquipmentSlot = (typeof Slot)[
  | "MAINHAND"
  | "OFFHAND"
  | "HEAD"
  | "CHEST"
  | "LEGS"
  | "FEET"];

/**
 * A player's item in `slot` (1.21.5+): `SelectedItem` for the main hand, `equipment.<slot>` otherwise.
 * `Path.Player.held(Slot.OFFHAND).child("components")` reads the off-hand item's components.
 */
const held = (slot: EquipmentSlot): NbtPath =>
  slot === Slot.MAINHAND
    ? NbtPath("SelectedItem")
    : NbtPath(`equipment.${slot.split(".")[1]}`);

/** Wrap a `{ key: "snbtPath" }` map into one of typed {@link NbtPath} concepts. */
const paths = <T extends Record<string, string>>(
  raw: T,
): { readonly [K in keyof T]: NbtPath } => {
  const out = {} as { [K in keyof T]: NbtPath };
  for (const key in raw) out[key] = NbtPath(raw[key]);
  return out;
};

/** NBT paths on any entity. */
const Entity = {
  Health: "Health",
  Pos: "Pos",
  Motion: "Motion",
  Rotation: "Rotation",
  Air: "Air",
  Fire: "Fire",
  OnGround: "OnGround",
  NoGravity: "NoGravity",
  Invulnerable: "Invulnerable",
  Silent: "Silent",
  Glowing: "Glowing",
  CustomName: "CustomName",
  CustomNameVisible: "CustomNameVisible",
  Tags: "Tags",
  UUID: "UUID",
  FallDistance: "FallDistance",
  HurtTime: "HurtTime",
  DeathTime: "DeathTime",
  PortalCooldown: "PortalCooldown",
  Attributes: "Attributes",
  HandItems: "HandItems",
  ArmorItems: "ArmorItems",
} as const;

/** NBT paths specific to players. */
const Player = {
  SelectedItem: "SelectedItem",
  SelectedItemSlot: "SelectedItemSlot",
  Inventory: "Inventory",
  EnderItems: "EnderItems",
  XpLevel: "XpLevel",
  XpTotal: "XpTotal",
  XpP: "XpP",
  Score: "Score",
  foodLevel: "foodLevel",
  foodSaturationLevel: "foodSaturationLevel",
  playerGameType: "playerGameType",
  abilities: "abilities",
  SpawnX: "SpawnX",
  SpawnY: "SpawnY",
  SpawnZ: "SpawnZ",
} as const;

/** NBT paths on arrows, tridents and other projectiles. */
const Projectile = {
  Owner: "Owner",
  /** The stack it was fired as, and the one picked up. */
  item: "item",
  /** The weapon that fired it; damage enchantments read it. */
  weapon: "weapon",
} as const;

/** NBT paths on block entities (containers, signs, spawners, ...). */
const Block = {
  Items: "Items",
  Lock: "Lock",
  LootTable: "LootTable",
  LootTableSeed: "LootTableSeed",
  CustomName: "CustomName",
  id: "id",
} as const;

/**
 * Common NBT paths by holder: `Path.Entity.Health`, `Path.Player.SelectedItem`,
 * `Path.Block.Items`.
 */
export const Path = {
  Entity: paths(Entity),
  Player: { ...paths(Player), held },
  Projectile: paths(Projectile),
  Block: paths(Block),
} as const;

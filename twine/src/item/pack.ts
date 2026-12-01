import type { Item, ItemClassRef } from "@helix-mc/helix";
import { ensureItem } from "./register";
import { itemName } from "./state";
import type { ItemParts } from "./types";

/**
 * The parts of an item class: the item, its give, holders and upgrades.
 *
 *   ctx.call(itemOf(CrossbowItem).give);
 *
 * Usable from any module, since items register first. Throws if the item isn't in the build.
 */
export function itemOf(item: ItemClassRef): ItemParts {
  return ensureItem(item);
}

/** `item` with these upgrades installed, as its bench leaves it: `withUpgrades(CrossbowItem, Scope)`. */
export function withUpgrades(
  item: ItemClassRef,
  ...upgrades: ItemClassRef[]
): Item {
  return modsOf(item).stack(...upgrades.map(itemName));
}

/** Matches `item` with `upgrade` installed, for checks: `hand.has(fitted(Wand, FireCore))`. */
export function fitted(item: ItemClassRef, upgrade: ItemClassRef): Item {
  const mods = modsOf(item);
  return mods.fitted(mods.get(itemName(upgrade)));
}

const modsOf = (item: ItemClassRef) => ensureItem(item).mods;

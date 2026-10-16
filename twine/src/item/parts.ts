import type { Datapack } from "helix";
import { getModuleMetadata } from "../core/module.decorator";
import type { ItemClass, ItemParts } from "./types";

const parts = new WeakMap<Datapack, Map<ItemClass, ItemParts>>();

/** Records `item`'s parts once it registers. @internal */
export function setItemParts(dp: Datapack, item: ItemClass, value: ItemParts): void {
  const map = parts.get(dp.root) ?? new Map<ItemClass, ItemParts>();
  parts.set(dp.root, map.set(item, value));
}

/**
 * The parts of a {@link CustomItem}: the item, with mods, its upgrades, bench and give.
 *
 *   const bow = itemOf(dp, CrossbowItem);
 *   ctx.playerGive(ctx.self, bow.stack("scope"));
 *
 * Works from any module's `register`, since items register first. Throws if the item isn't in the build.
 */
export function itemOf(dp: Datapack, item: ItemClass): ItemParts {
  const found = parts.get(dp.root)?.get(item);
  if (!found) throw new Error(`${getModuleMetadata(item).name} isn't in this build: add it to some module's imports`);
  return found;
}

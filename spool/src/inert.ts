import { Item } from "@helix-mc/helix";
import type { ModelRef } from "@helix-mc/helix";

/** The base every inert item is built on. */
export const inertBase = (): Item => Item.RECOVERY_COMPASS;

/**
 * An item vanilla does nothing with, drawn as `model`: it can't be placed, eaten or crafted.
 *
 * ```ts
 * inertItem("minecraft:ancient_debris").itemName("Scrap").customData({ scrap: true })
 * ```
 *
 * Set its name, since it otherwise shows as a recovery compass.
 */
export function inertItem(model: ModelRef | string): Item {
  return inertBase().model(model);
}

// Builds the admin item menu: `/function <ns>:items` opens a dialog of groups and tags, each a
// page of buttons that give its items.
import { text } from "@helix-mc/helix";
import type { Datapack, TextLike } from "@helix-mc/helix";
import { buildMenu, titleCase, type MenuEntry } from "../core/menu";
import { declOf } from "./state";
import type { ItemParts } from "./types";
import { RARITY_COLOR } from "./register";

/** Builds `items` from every item in the build that isn't `menu: false`. */
export function buildItemMenu(
  dp: Datapack,
  parts: ReadonlyMap<unknown, ItemParts>,
): void {
  const entries: MenuEntry[] = [];
  for (const [cls, itemParts] of parts) {
    const meta = declOf(cls)!.meta;
    if (meta.menu === false) continue;
    // One button per variant when it has them.
    const keys = Object.keys(("variants" in meta && meta.variants) || {});
    for (const entry of keys.length ? keys.map((key) => itemParts.variant(key)) : [itemParts])
      entries.push({
        label: (entry.item.displayName() as TextLike) ?? titleCase(meta.name),
        run: entry.give,
        group: meta.group,
        tags: meta.tags,
        ...(meta.rarity && {
          tooltip: text(titleCase(meta.rarity)).color(
            RARITY_COLOR[meta.rarity],
          ),
        }),
      });
  }
  buildMenu(dp, "items", "Items", entries);
}

// Brings players' copies of the pack's items up to date after the pack changes: their look,
// name, lore and model are rewritten from the current definitions within a second.
import {
  DataComponentType,
  Detect,
  Item,
  ItemModifier,
  LootFunction,
  Range,
  ScoreTarget,
  Selector,
  Slot,
  TICKS_PER_SECOND,
} from "@helix-mc/helix";
import type { Datapack, ItemSlot } from "@helix-mc/helix";
import { atLeast, renderValue } from "@helix-mc/helix/internal";
import { hashOf } from "@helix-mc/spool";
import { declOf } from "./state";
import type { ItemParts } from "./types";

/** Every slot a player carries, ender chest included. */
const SLOTS: ItemSlot[] = [
  ...Array.from({ length: 36 }, (_, i) => Slot.container(i)),
  ...Array.from({ length: 27 }, (_, i): ItemSlot => `enderchest.${i}`),
  Slot.HEAD,
  Slot.CHEST,
  Slot.LEGS,
  Slot.FEET,
  Slot.OFFHAND,
];

/**
 * Rewrites each item's static parts onto a stack of it, keeping its count and runtime state.
 *
 * Matched on custom_data alone, so a stack still updates when its base item changed. Leaves
 * custom_data (beyond the item's own keys) and enchantments, which hold installed upgrades.
 */
const refreshOf = (dp: Datapack, item: Item): LootFunction => {
  const data = item.state.extraComponents.filter(
    (component) => component.name === "custom_data",
  );
  const filter = Item.ANY.matchByData();
  filter.state.extraComponents.push(...data);
  const fix = [
    LootFunction.setItem(item.bare()),
    LootFunction.setComponents(
      item
        .copy()
        .without(DataComponentType.CUSTOM_DATA, DataComponentType.ENCHANTMENTS),
    ),
    ...data.map((component) =>
      LootFunction.of("set_custom_data", { tag: component.value as never }),
    ),
  ];
  // `modifier` became `on_pass` in 1.21.11.
  const run = atLeast(dp.version, "1.21.11")
    ? { onPass: fix }
    : { modifier: fix };
  return LootFunction.of("filtered", { itemFilter: filter, ...run } as never);
};

/**
 * Runs the refresh as each player whose items predate this build, once per build.
 *
 * ponytail: stacks in chests or on the ground stay old until a player carries one through the
 * next pack change; add an inventory_changed check if that matters. A component an item no
 * longer has stays on old stacks.
 */
export function buildItemRefresh(
  dp: Datapack,
  parts: ReadonlyMap<unknown, ItemParts>,
): void {
  const items: Item[] = [];
  for (const [cls, itemParts] of parts) {
    const decl = declOf(cls)!;
    if (decl.kind !== "item" || decl.meta.vanilla) continue;
    // Base before variants, so a variant's own parts win where the base's filter matches it too.
    items.push(
      itemParts.item,
      ...Object.keys(decl.meta.variants ?? {}).map(
        (key) => itemParts.variant(key).item,
      ),
    );
  }
  if (!items.length) return;
  const build = hashOf(
    items.map((item) => renderValue(item, dp.version)).join("\n"),
  );
  const modifier = dp.itemModifier(
    "twine/refresh_items",
    items.reduce(
      (combined, item) => combined.apply(refreshOf(dp, item)),
      new ItemModifier(),
    ),
  );
  const seen = dp.objective("twine.items").score(ScoreTarget(Selector.self()));
  const twine = dp.root.group("twine");
  const refresh = twine.createFunction("items/refresh").build((asPlayer) => {
    for (const slot of SLOTS) asPlayer.self.slot(slot).modify(modifier);
    seen.set(build);
  });
  // Once a second is soon enough after a reload or join.
  twine
    .createFunction("items/check", "tick")
    .build((asServer) =>
      asServer.if(dp.timing.phaseGate(dp, TICKS_PER_SECOND), (asServerDue) =>
        Selector.allPlayers().forEach(
          (asPlayer) =>
            asPlayer.if(Detect.notScore(seen, Range.exactly(build)), () =>
              refresh.run(),
            ),
          { at: false },
        ),
      ),
    );
}

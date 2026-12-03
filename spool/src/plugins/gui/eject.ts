import { EntityType, Item, ItemEntity, Pos, Selector, Slot } from "@helix-mc/helix";
import type { Condition, Datapack, FunctionContext, MacroFn } from "@helix-mc/helix";
import type { GuiHost } from "./host";

export type Ejector = MacroFn<{ slot: number }>;

/** How far above the host's position ejected items appear: just over a barrel's top face. */
const LIFT = 0.6;
const EJECTED = "gui.eject";

/**
 * Builds the macro that drops a copy of `host` slot `slot` just above it. Run at the host; the
 * slot keeps its item.
 *
 * A macro so every slot shares one function. The stone is a placeholder: an item entity
 * summoned without an item is removed as it loads.
 */
export function buildEjector(home: Datapack, host: GuiHost): Ejector {
  const ejected = () =>
    Selector.allEntities()
      .type(EntityType("minecraft:item"))
      .tag(EJECTED)
      .limit(1);
  const fn = home.macro(`eject_${host.name}`, (asHost, args: { slot: number }) => {
    asHost.summon(
      ItemEntity({
        item: Item.STONE.stackNbt(),
        tags: [EJECTED],
        pickupDelay: 0,
      }),
      Pos.rel(0, LIFT, 0),
    );
    ejected()
      .slot(Slot.CONTENTS)
      .replace(host.slot(Slot.container(args.slot)), asHost);
    ejected().tags.remove(EJECTED);
  });
  home.allow(
    "repeated-selector",
    fn,
    "runs only when a slot needs fixing, and the tag picks one fresh item",
  );
  home.allowNbtRead(fn, "runs only when a slot needs fixing");
  return fn;
}

/** Drops a copy of `slot` above the host, if `when` holds. */
export function ejectVia(
  asHost: FunctionContext,
  eject: Ejector,
  slot: number,
  when?: Condition,
): void {
  if (when) asHost.if(when, (asHostIfWhen) => void asHostIfWhen.invoke(eject, { slot: slot }));
  else asHost.invoke(eject, { slot: slot });
}

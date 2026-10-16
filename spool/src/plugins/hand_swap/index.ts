/**
 * F-key gestures for an item: tapping F flips it straight back to the main hand and runs `onTap`;
 * Sneak + F leaves it in the off hand, where the holder gets `tag` (for gui's `carry({ tag })`).
 *
 *   const swap = handSwap(dp, "wand", { item: Item("minecraft:stick"), onTap: (ctx) => ... });
 *
 * The flip parks the main-hand item on the cursor, so it only runs while the cursor is empty.
 * Every body runs as the player. Needs no install.
 */
import { and, Detect, Item, itemSlot, Selector, Slot, Trigger } from "helix";
import type { Datapack, FunctionContext } from "helix";
import { sneakingPredicate } from "../gui/carry-shared";
import { itemEvent } from "../item_event";

export interface HandSwapOptions {
  /** The item, as matched in the off hand. */
  readonly item: Item;
  /** Runs before the flip, while the item is still in the off hand. */
  beforeFlip?(ctx: FunctionContext): void;
  /** Runs after the flip, with the item back in the main hand. */
  onTap(ctx: FunctionContext): void;
  /** Runs on every inventory change of the item, after the flip and the tag are handled. */
  onChange?(ctx: FunctionContext): void;
}

export interface HandSwap {
  /** On players whose item stayed in the off hand. */
  readonly tag: string;
}

export function handSwap(dp: Datapack, name: string, opts: HandSwapOptions): HandSwap {
  const tag = `${name}.in_off`;
  const self = () => Selector.self();
  const [main, off, cursor] = [Slot.MAINHAND, Slot.OFFHAND, Slot.CURSOR].map((s) => itemSlot(self(), s));

  const flip = dp.createFunction("flip").build((ctx) => {
    opts.beforeFlip?.(ctx);
    cursor.replace(main);
    main.replace(off);
    off.replace(cursor);
    cursor.replace(Item("minecraft:air"));
    opts.onTap(ctx);
  });

  itemEvent(dp, `${name}_swap`, Trigger.inventoryChanged(opts.item), (ctx) => {
    // Only a fresh arrival flips back: the tag marks one that stayed.
    const fresh = and(
      off.has(opts.item),
      Detect.noEntity(self().tag(tag)),
      Detect.noEntity(self().predicate(sneakingPredicate(dp))),
      cursor.lacks(Item("*")),
    );
    ctx.if(fresh, (c) => c.call(flip));
    ctx.if(off.has(opts.item), (c) => c.tag().add(self(), tag));
    ctx.if(off.lacks(opts.item), (c) => c.tag().remove(self(), tag));
    opts.onChange?.(ctx);
  });
  return { tag };
}

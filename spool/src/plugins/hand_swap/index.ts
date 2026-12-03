/**
 * F-key gestures for an item: tapping F flips it straight back to the main hand and runs `onTap`;
 * Sneak + F leaves it in the off hand, where the holder gets `tag` (for gui's `carry({ tag })`).
 *
 *   const swap = handSwap(dp, "wand", { item: Item.STICK, onTap: (asPlayer) => ... });
 *
 * The flip parks the main-hand item on the cursor, so it only runs while the cursor is empty.
 * Every body runs as the player. Needs no install.
 */
import { and, Detect, Item, Selector, Slot, Trigger } from "@helix-mc/helix";
import type { Datapack, FunctionContext } from "@helix-mc/helix";
import { sneakingPredicate } from "../gui/carry-shared";
import { itemEvent } from "../item_event";

export interface HandSwapOptions<B = void> {
  /** The item, as matched in the off hand. */
  readonly item: Item;
  /** Runs before the flip, while the item is still in the off hand. Its result goes to `onTap`. */
  beforeFlip?(asPlayer: FunctionContext): B;
  /** Runs after the flip, with the item back in the main hand. `before` is what `beforeFlip` returned. */
  onTap(asPlayer: FunctionContext, before: B): void;
  /** Runs on every inventory change of the item, after the flip and the tag are handled. */
  onChange?(asPlayer: FunctionContext): void;
}

export interface HandSwap {
  /** On players whose item stayed in the off hand. */
  readonly tag: string;
}

export function handSwap<B = void>(
  dp: Datapack,
  name: string,
  opts: HandSwapOptions<B>,
): HandSwap {
  const tag = `${name}.in_off`;
  const self = () => Selector.self();
  const [main, off, cursor] = [Slot.MAINHAND, Slot.OFFHAND, Slot.CURSOR].map(
    (slot) => self().slot(slot),
  );

  const flip = dp.createFunction("flip").build((asPlayer) => {
    const before = opts.beforeFlip?.(asPlayer) as B;
    cursor.replace(main);
    main.replace(off);
    off.replace(cursor);
    cursor.replace(Item.AIR);
    opts.onTap(asPlayer, before);
  });

  itemEvent(dp, `${name}_swap`, Trigger.inventoryChanged(opts.item), (asPlayer) => {
    // Only a fresh arrival flips back: the tag marks one that stayed.
    const fresh = and(
      off.has(opts.item),
      Detect.noEntity(self().tag(tag)),
      Detect.noEntity(self().predicate(sneakingPredicate(dp))),
      cursor.lacks(Item.ANY),
    );
    asPlayer.if(fresh, () => flip.run());
    asPlayer.if(off.has(opts.item), () => self().tags.add(tag));
    asPlayer.if(off.lacks(opts.item), () => self().tags.remove(tag));
    opts.onChange?.(asPlayer);
  });
  return { tag };
}

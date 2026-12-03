import type { FunctionContext } from "../context";
import { currentContext } from "../context/ambient";
import type { Detector } from "../detect";
import type { Selector } from "./selector/selector";
import type { ItemSlot } from "../../values/enums";
import { PosValue, type Pos } from "../../values/pos";
import type { Enchantment } from "../../values/resource.generated";
import {
  InlineItemModifier,
  ItemModifier,
  ItemModifierRef,
} from "../../values/item-modifier";
import { LootFunction } from "../../values/loot-function";
import { asItem, type ItemLike } from "../../values/item/like";

/** The explicit `ctx` if given, else the ambient one. */
export function emitInto(
  asCaller: FunctionContext | undefined,
  what: string,
): FunctionContext {
  const target = asCaller ?? (currentContext() as FunctionContext | undefined);
  if (!target)
    throw new Error(
      `${what}: no active function context - call it inside a build()/run()/if() callback, or pass ctx explicitly.`,
    );
  return target;
}

/**
 * One item slot on an entity or a container block, like an {@link AttributeRef} for items.
 * Checks are detectors for `ctx.if`; changes emit into the ambient context.
 *
 *   const hand = Selector.self().slot(Slot.MAINHAND);
 *   asCaller.if(hand.has(Item.CROSSBOW), () => hand.enchant(fireBolts));
 */
export class ItemSlotRef {
  constructor(
    readonly on: Selector | Pos,
    readonly slot: ItemSlot,
  ) {}

  /** Holds when the slot has `item`. */
  has(item: ItemLike): Detector {
    const on = this.on;
    return (chain) =>
      void (on instanceof PosValue
        ? chain.ifItemsBlock(on, this.slot, item)
        : chain.ifItems(on, this.slot, item));
  }

  /** Holds when the slot doesn't have `item`. */
  lacks(item: ItemLike): Detector {
    const on = this.on;
    return (chain) =>
      void (on instanceof PosValue
        ? chain.unlessItemsBlock(on, this.slot, item)
        : chain.unlessItems(on, this.slot, item));
  }

  /** Runs `modifier` on the item. An unregistered {@link ItemModifier} is written into the command. */
  modify(
    modifier: ItemModifierRef | ItemModifier,
    asCaller?: FunctionContext,
  ): this {
    const itemModifier =
      modifier instanceof ItemModifier
        ? new InlineItemModifier(modifier)
        : modifier;
    const item = emitInto(asCaller, "slot").item();
    if (this.on instanceof PosValue) item.modifyBlock(this.on, this.slot, itemModifier);
    else item.modifyEntity(this.on, this.slot, itemModifier);
    return this;
  }

  /** Runs these loot functions on the item, in order. */
  apply(...fns: LootFunction[]): this {
    const modifier = new ItemModifier();
    for (const lootFunction of fns) modifier.apply(lootFunction);
    return this.modify(modifier);
  }

  /** Puts `source` in the slot: an item, or a copy of what another slot holds. */
  replace(source: ItemLike | ItemSlotRef, asCaller?: FunctionContext): this {
    const item = emitInto(asCaller, "slot").item();
    const [to, at] = [this.on, this.slot];
    if (source instanceof ItemSlotRef) {
      const [from, fromAt] = [source.on, source.slot];
      if (to instanceof PosValue)
        from instanceof PosValue
          ? item.replaceBlockFromBlock(to, at, from, fromAt)
          : item.replaceBlockFromEntity(to, at, from, fromAt);
      else
        from instanceof PosValue
          ? item.replaceEntityFromBlock(to, at, from, fromAt)
          : item.replaceEntityFromEntity(to, at, from, fromAt);
    } else if (to instanceof PosValue)
      item.replaceBlockWith(to, at, asItem(source));
    else item.replaceEntityWith(to, at, asItem(source));
    return this;
  }

  /** Sets `enchantment` to `level` on the item; 0 removes it. */
  enchant(enchantment: Enchantment, level = 1): this {
    return this.apply(LootFunction.setEnchantments([[enchantment, level]]));
  }
}

declare module "../../values/pos" {
  interface PosValue {
    /** One item slot in the container block here. See {@link ItemSlotRef}. */
    slot(slot: ItemSlot): ItemSlotRef;
  }
}

PosValue.prototype.slot = function (this: PosValue, slot: ItemSlot) {
  return new ItemSlotRef(this, slot);
};

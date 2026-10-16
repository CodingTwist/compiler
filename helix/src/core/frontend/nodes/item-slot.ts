import type { FunctionContext } from "../context";
import { currentContext } from "../context/ambient";
import type { Detector } from "../detect";
import type { Selector } from "./selector";
import type { ItemSlot } from "../../values/enums";
import type { ItemValue } from "../../values/item";
import type { Enchantment } from "../../values/resource.generated";
import { InlineItemModifier, ItemModifier, ItemModifierRef } from "../../values/item-modifier";
import { LootFunction } from "../../values/loot-function";

/** The explicit `ctx` if given, else the ambient one. */
export function emitInto(ctx: FunctionContext | undefined, what: string): FunctionContext {
  const target = ctx ?? (currentContext() as FunctionContext | undefined);
  if (!target) throw new Error(`${what}: no active function context - call it inside a build()/run()/if() callback, or pass ctx explicitly.`);
  return target;
}

/**
 * One item slot on an entity, like an {@link AttributeRef} for items. Checks are detectors for
 * `ctx.if`; changes emit into the ambient context.
 *
 *   const hand = itemSlot(Selector.self(), Slot.MAINHAND);
 *   ctx.if(hand.has(Item("minecraft:crossbow")), () => hand.enchant(fireBolts));
 */
export class ItemSlotRef {
  constructor(
    readonly who: Selector,
    readonly slot: ItemSlot,
  ) {}

  /** Holds when the slot has `item`. */
  has(item: ItemValue): Detector {
    return (b) => void b.ifItems(this.who, this.slot, item);
  }

  /** Holds when the slot doesn't have `item`. */
  lacks(item: ItemValue): Detector {
    return (b) => void b.unlessItems(this.who, this.slot, item);
  }

  /** Runs `modifier` on the item. An unregistered {@link ItemModifier} is written into the command. */
  modify(modifier: ItemModifierRef | ItemModifier, ctx?: FunctionContext): this {
    const m = modifier instanceof ItemModifier ? new InlineItemModifier(modifier) : modifier;
    emitInto(ctx, "itemSlot").item().modifyEntity(this.who, this.slot, m);
    return this;
  }

  /** Runs these loot functions on the item, in order. */
  apply(...fns: LootFunction[]): this {
    const m = new ItemModifier();
    for (const f of fns) m.apply(f);
    return this.modify(m);
  }

  /** Puts `item` in the slot. */
  replace(item: ItemValue, ctx?: FunctionContext): this {
    emitInto(ctx, "itemSlot").item().replaceEntityWith(this.who, this.slot, item);
    return this;
  }

  /** Sets `enchantment` to `level` on the item; 0 removes it. */
  enchant(enchantment: Enchantment, level = 1): this {
    return this.apply(LootFunction.setEnchantments([[enchantment, level]]));
  }
}

/** One item slot on `who`. See {@link ItemSlotRef}. */
export const itemSlot = (who: Selector, slot: ItemSlot): ItemSlotRef => new ItemSlotRef(who, slot);

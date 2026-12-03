import type { FunctionContext } from "../context";
import type { Detector } from "../detect";
import type { Selector } from "./selector/selector";
import { TreeCommandNode, type CommandPart } from "../../ir/node";
import { Effect } from "../../ir/line-info";
import { argPart, litPart } from "../../commands/base";
import { PlayerGiveNode } from "../../commands/give";
import { asItem, type ItemLike } from "../../values/item/like";
import { ItemPredicateArg } from "../../values/item";
import { emitInto } from "./item-slot";
import type { LootTable } from "../../values/resource.generated";
import type { Pos } from "../../values";

/**
 * The inventory of some players, like an {@link ItemSlotRef} for the whole thing.
 * Checks are detectors for `ctx.if`; changes emit into the ambient context.
 *
 *   players.inventory.give(Item.DIAMOND, 3);
 *   asCaller.if(asCaller.self.inventory.has(Item.STICK), () => asCaller.self.inventory.clear(Item.STICK));
 */
export class InventoryRef {
  constructor(readonly target: Selector) {}

  /** `give`: adds `count` of `item`, or the item's own count (default 1). */
  give(item: ItemLike, count?: number, asCaller?: FunctionContext): this {
    // Copied first, so the count never sticks to an item the caller uses elsewhere.
    const resolved =
      count === undefined ? asItem(item) : asItem(item).copy().count(count);
    emitInto(asCaller, "inventory").emit(
      new PlayerGiveNode(this.target.buildPlayers("inventory.give"), resolved),
    );
    return this;
  }

  /** `loot give ... loot`: rolls `table` and gives what drops. */
  giveLoot(table: LootTable, asCaller?: FunctionContext): this {
    this.target.buildPlayers("inventory.giveLoot");
    emitInto(asCaller, "inventory").loot().giveLoot(this.target, table);
    return this;
  }

  /** `loot give ... kill`: gives what `victim` would drop if killed now. */
  giveKill(victim: Selector, asCaller?: FunctionContext): this {
    this.target.buildPlayers("inventory.giveKill");
    emitInto(asCaller, "inventory").loot().giveKill(this.target, victim);
    return this;
  }

  /** `loot give ... mine`: gives what the block at `pos` would drop if mined with `tool`. */
  giveMine(pos: Pos, tool?: ItemLike, asCaller?: FunctionContext): this {
    this.target.buildPlayers("inventory.giveMine");
    emitInto(asCaller, "inventory").loot().giveMine(this.target, pos, tool);
    return this;
  }

  /** Holds when the hotbar or main inventory has `item`. Any entity works; armor and offhand are {@link Selector.slot}s. */
  has(item: ItemLike): Detector {
    return (chain) => void chain.ifItems(this.target, "container.*", item);
  }

  /** Holds when neither the hotbar nor main inventory has `item`. */
  lacks(item: ItemLike): Detector {
    return (chain) => void chain.unlessItems(this.target, "container.*", item);
  }

  /** `clear`: removes `item` (default every item), at most `maxCount` of it. */
  clear(item?: ItemLike, maxCount?: number, asCaller?: FunctionContext): this {
    this.target.buildPlayers("inventory.clear");
    const node = new TreeCommandNode("clear", {
      effect: Effect.EDITS,
      local: true,
    });
    const parts: CommandPart[] = [litPart("clear"), argPart(this.target)];
    if (item !== undefined)
      parts.push(argPart(new ItemPredicateArg(asItem(item))));
    if (maxCount !== undefined) parts.push(argPart(maxCount));
    node.parts = parts;
    emitInto(asCaller, "inventory").emit(node);
    return this;
  }
}

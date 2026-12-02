import type { FunctionContext } from "../context";
import type { Detector } from "../detect";
import type { Selector } from "./selector/selector";
import { TreeCommandNode, type CommandPart } from "../../ir/node";
import { Effect } from "../../ir/line-info";
import { argPart, litPart } from "../../commands/base";
import { PlayerGiveNode } from "../../commands/give";
import type { SelectorNode } from "../../commands/selector";
import { asItem, type ItemLike } from "../../values/item/like";
import { ItemPredicateArg } from "../../values/item";
import { emitInto } from "./item-slot";

/**
 * The inventory of some players, like an {@link ItemSlotRef} for the whole thing.
 * Checks are detectors for `ctx.if`; changes emit into the ambient context.
 *
 *   players.inventory.give(Item.DIAMOND, 3);
 *   ctx.if(ctx.self.inventory.has(Item.STICK), () => ctx.self.inventory.clear(Item.STICK));
 */
export class InventoryRef {
  constructor(readonly target: Selector) {}

  /** The target as a node, refused unless only players can match, as `give` and `clear` need. */
  private players(verb: string): SelectorNode {
    const node = this.target.build();
    if (!node.picksOnlyPlayers())
      throw new Error(
        `inventory.${verb}: only players have one, so the selector needs type(EntityType.PLAYER) or a player base (@a, @p, @r, @s)`,
      );
    return node;
  }

  /** `give`: adds `count` of `item`, or the item's own count (default 1). */
  give(item: ItemLike, count?: number, ctx?: FunctionContext): this {
    // Copied first, so the count never sticks to an item the caller uses elsewhere.
    const resolved =
      count === undefined ? asItem(item) : asItem(item).copy().count(count);
    emitInto(ctx, "inventory").emit(
      new PlayerGiveNode(this.players("give"), resolved),
    );
    return this;
  }

  /** Holds when the hotbar or main inventory has `item`. Any entity works; armor and offhand are {@link Selector.slot}s. */
  has(item: ItemLike): Detector {
    return (b) => void b.ifItems(this.target, "container.*", item);
  }

  /** Holds when neither the hotbar nor main inventory has `item`. */
  lacks(item: ItemLike): Detector {
    return (b) => void b.unlessItems(this.target, "container.*", item);
  }

  /** `clear`: removes `item` (default every item), at most `maxCount` of it. */
  clear(item?: ItemLike, maxCount?: number, ctx?: FunctionContext): this {
    this.players("clear");
    const node = new TreeCommandNode("clear", {
      effect: Effect.EDITS,
      local: true,
    });
    const parts: CommandPart[] = [litPart("clear"), argPart(this.target)];
    if (item !== undefined)
      parts.push(argPart(new ItemPredicateArg(asItem(item))));
    if (maxCount !== undefined) parts.push(argPart(maxCount));
    node.parts = parts;
    emitInto(ctx, "inventory").emit(node);
    return this;
  }
}

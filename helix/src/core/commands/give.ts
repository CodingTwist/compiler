import { ASTNode } from "../ir/node";
import { SelectorNode } from "./selector";
import { CodegenContext, CommandHandler } from "../ir/commandhandler";
import { validateRegistryId } from "../../versions/registry";
import { Selector } from "../frontend/nodes/selector";
import { Player } from "../frontend/nodes/player";
import { FunctionContext } from "../frontend/context";
import { Item, ItemValue } from "../values/item";
import { asItem, type ItemLike } from "../values/item/like";
import { renderData } from "../ir/lower/item/forms";
import { Enchantment } from "../values/resource.generated";
import { commandLine, Effect } from "../ir/line-info";

/**
 * Legacy item description for `give`. Prefer the {@link Item} builder; this still works
 * with
 * {@link FunctionContext.playerGive}.
 */
export interface ItemSpec {
  id: Item | string;
  count?: number;
  customName?: string;
  customModelData?: number;
  enchantments?: Map<Enchantment, number>;
}

/** Coerce any accepted give input into the rich {@link ItemValue} single-source object. */
export function toItem(input: ItemSpec | ItemLike | string): ItemValue {
  if (input instanceof ItemValue) return input;
  if (typeof input === "function") return asItem(input);
  if (typeof input === "string") return Item(input);
  const item =
    input.id instanceof ItemValue ? input.id : Item(String(input.id));
  if (input.count !== undefined) item.count(input.count);
  if (input.customName !== undefined) item.named(input.customName);
  if (input.customModelData !== undefined)
    item.modelData(input.customModelData);
  if (input.enchantments) {
    for (const [ench, lvl] of input.enchantments) item.enchant(ench, lvl);
  }
  return item;
}

export class PlayerGiveNode extends ASTNode {
  type = "player_give";
  constructor(
    public target: SelectorNode,
    public item: ItemSpec | Item,
  ) {
    super();
  }
}

function resolveTarget(node: PlayerGiveNode, ctx: CodegenContext): string {
  const scratch = new CodegenContext(ctx.datapack, ctx.dispatcher);
  ctx.dispatcher.dispatch(node.target as ASTNode, scratch);
  return scratch.lines[0];
}

export class PlayerGiveCommand extends CommandHandler<PlayerGiveNode> {
  readonly type: PlayerGiveNode["type"] = "player_give";

  generate(node: PlayerGiveNode, ctx: CodegenContext): void {
    const item = toItem(node.item);
    const id = validateRegistryId(
      ctx.version,
      ctx.version.registries.items,
      "item",
      item.baseId(),
    );
    const target = resolveTarget(node, ctx);
    const data = renderData(item.s, ctx.version);
    ctx.emit(
      `give ${target} ${id}${data} ${item.getCount() ?? 1}`,
      commandLine(Effect.EDITS),
    );
  }
}

declare module "../frontend/context" {
  interface FunctionContext {
    /** Gives `count` (default 1) of `item` to the players `selector` matches. */
    playerGive(
      selector: Selector,
      item: ItemSpec | ItemLike | string,
      count?: number,
    ): void;
    /** A named player as a selector helper: `ctx.player("Steve").giveItem(...)`. */
    player(name: string): Player;
  }
}

FunctionContext.prototype.playerGive = function (
  this: FunctionContext,
  selector: Selector,
  item: ItemSpec | ItemLike | string,
  count?: number,
) {
  // Convert to an Item. An explicit `count` wins; otherwise the item keeps its own count.
  // Copied first, so the count never sticks to an item the caller uses elsewhere.
  const resolved = count === undefined ? toItem(item) : toItem(item).copy().count(count);
  this.emit(new PlayerGiveNode(selector.build(), resolved));
};

FunctionContext.prototype.player = function (
  this: FunctionContext,
  name: string,
) {
  return new Player(this.fn, name);
};

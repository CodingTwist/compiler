import { ASTNode } from "../ir/node";
import { SelectorNode } from "./selector";
import { CodegenContext, CommandHandler } from "../ir/commandhandler";
import { validateRegistryId } from "../../versions/registry";
import { ItemValue } from "../values/item";
import { renderData } from "../ir/lower/item/forms";
import { commandLine, Effect } from "../ir/line-info";

/** A `give`; built by {@link InventoryRef.give}. */
export class PlayerGiveNode extends ASTNode {
  type = "player_give";
  constructor(
    public target: SelectorNode,
    public item: ItemValue,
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
    const item = node.item;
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

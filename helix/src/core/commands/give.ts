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

function resolveTarget(node: PlayerGiveNode, codegen: CodegenContext): string {
  const scratch = new CodegenContext(codegen.datapack, codegen.dispatcher);
  codegen.dispatcher.dispatch(node.target as ASTNode, scratch);
  return scratch.lines[0];
}

export class PlayerGiveCommand extends CommandHandler<PlayerGiveNode> {
  readonly type: PlayerGiveNode["type"] = "player_give";

  generate(node: PlayerGiveNode, codegen: CodegenContext): void {
    const item = node.item;
    const id = validateRegistryId(
      codegen.version,
      codegen.version.registries.items,
      "item",
      item.baseId(),
    );
    const target = resolveTarget(node, codegen);
    const data = renderData(item.state, codegen.version);
    codegen.emit(
      `give ${target} ${id}${data} ${item.getCount() ?? 1}`,
      commandLine(Effect.EDITS),
    );
  }
}

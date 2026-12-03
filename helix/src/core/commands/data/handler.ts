// Renders the chosen `data` leaf's tokens in command-tree order.
import { commandLine } from "../../ir/line-info";
import { CommandHandler, CodegenContext } from "../../ir/commandhandler";
import {
  renderArg,
  buildTokens,
  lit,
  arg,
  Token,
} from "../../ir/command-builder";
import { ArgInput } from "../../values/value";
import { DataNode } from "./args";
import { dataEffect, dataLocal } from "./effects";

export class DataHandler extends CommandHandler<DataNode> {
  readonly type: DataNode["type"] = "data";

  generate(node: DataNode, codegen: CodegenContext): void {
    const version = codegen.version;
    const args = node.args;
    const token = (x: ArgInput) => arg(renderArg(x, version));
    const opt = (x: ArgInput | undefined) => (x !== undefined ? [token(x)] : []);
    let tokens: Token[];
    switch (args.sub) {
      case "getBlock":
        tokens = [
          lit("data"),
          lit("get"),
          lit("block"),
          token(args.targetPos),
          ...opt(args.path),
          ...opt(args.scale),
        ];
        break;
      case "getEntity":
        tokens = [
          lit("data"),
          lit("get"),
          lit("entity"),
          token(args.target),
          ...opt(args.path),
          ...opt(args.scale),
        ];
        break;
      case "getStorage":
        tokens = [
          lit("data"),
          lit("get"),
          lit("storage"),
          token(args.target),
          ...opt(args.path),
          ...opt(args.scale),
        ];
        break;
      case "removeBlock":
        tokens = [
          lit("data"),
          lit("remove"),
          lit("block"),
          token(args.targetPos),
          token(args.path),
        ];
        break;
      case "removeEntity":
        tokens = [
          lit("data"),
          lit("remove"),
          lit("entity"),
          token(args.target),
          token(args.path),
        ];
        break;
      case "removeStorage":
        tokens = [
          lit("data"),
          lit("remove"),
          lit("storage"),
          token(args.target),
          token(args.path),
        ];
        break;
      case "modifyStorageMergeFromEntity":
        tokens = [
          lit("data"),
          lit("modify"),
          lit("storage"),
          token(args.target),
          token(args.targetPath),
          lit("merge"),
          lit("from"),
          lit("entity"),
          token(args.source),
          ...opt(args.sourcePath),
        ];
        break;
      case "modifyEntitySetFromEntity":
        tokens = [
          lit("data"),
          lit("modify"),
          lit("entity"),
          token(args.target),
          token(args.targetPath),
          lit("set"),
          lit("from"),
          lit("entity"),
          token(args.source),
          ...opt(args.sourcePath),
        ];
        break;
      case "modifyEntitySetFromBlock":
        tokens = [
          lit("data"),
          lit("modify"),
          lit("entity"),
          token(args.target),
          token(args.targetPath),
          lit("set"),
          lit("from"),
          lit("block"),
          token(args.source),
          ...opt(args.sourcePath),
        ];
        break;
      case "modifyBlockSetFromEntity":
        tokens = [
          lit("data"),
          lit("modify"),
          lit("block"),
          token(args.targetPos),
          token(args.targetPath),
          lit("set"),
          lit("from"),
          lit("entity"),
          token(args.source),
          ...opt(args.sourcePath),
        ];
        break;
      case "modifyBlockSetValue":
        tokens = [
          lit("data"),
          lit("modify"),
          lit("block"),
          token(args.targetPos),
          token(args.targetPath),
          lit("set"),
          lit("value"),
          token(args.value),
        ];
        break;
      case "mergeEntity":
        tokens = [
          lit("data"),
          lit("merge"),
          lit("entity"),
          token(args.target),
          token(args.value),
        ];
        break;
      case "mergeBlock":
        tokens = [
          lit("data"),
          lit("merge"),
          lit("block"),
          token(args.targetPos),
          token(args.value),
        ];
        break;
      case "mergeStorage":
        tokens = [
          lit("data"),
          lit("merge"),
          lit("storage"),
          token(args.target),
          token(args.value),
        ];
        break;
      default: {
        const _exhaustive: never = args;
        throw new Error(
          `Incomplete \`data\` command: ${JSON.stringify(_exhaustive)}`,
        );
      }
    }
    codegen.emit(
      buildTokens(version, tokens),
      commandLine(dataEffect(args, version), { local: dataLocal(args) }),
    );
  }
}

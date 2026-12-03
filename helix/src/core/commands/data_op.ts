import { nbtKeys } from "../ir/lower/nbt/values";
import { ASTNode } from "../ir/node";
import type { ArgInput } from "../values/value";
import { renderArg } from "../ir/command-builder";
import { CodegenContext, CommandHandler } from "../ir/commandhandler";
import { VersionProfile } from "../../versions/profile";
import { Token, lit, arg, buildTokens } from "../ir/command-builder";
import {
  commandLine,
  Effect,
  entityMergeEffect,
  entityWriteEffect,
} from "../ir/line-info";
import { NbtValue } from "../values/nbt";

/** What kind of thing holds the NBT a `data` command reads or writes. */
export type NbtKind = "storage" | "entity" | "block";

/** A holder plus the rendered locator (storage id / entity selector / block pos). */
export interface NbtTargetSpec {
  kind: NbtKind;
  locator: ArgInput;
}

/** Where a copy/modify operation pulls its data from. */
export type DataSourceSpec =
  | { via: "value"; value: ArgInput }
  | { via: "from"; target: NbtTargetSpec; path?: ArgInput }
  | {
      via: "string";
      target: NbtTargetSpec;
      path?: ArgInput;
      start?: number;
      end?: number;
    };

/** The list-modifying actions of `data modify`. */
export type ModifyAction = "set" | "merge" | "append" | "prepend" | "insert";

/** A single `data` operation, modelled as a domain action rather than a grammar path. */
export type DataOp =
  | { op: "get"; target: NbtTargetSpec; path?: ArgInput; scale?: number }
  | { op: "remove"; target: NbtTargetSpec; path: ArgInput }
  | { op: "mergeAll"; target: NbtTargetSpec; value: ArgInput }
  | {
      op: "modify";
      action: ModifyAction;
      index?: number; // only for "insert"
      target: NbtTargetSpec;
      path: ArgInput;
      source: DataSourceSpec;
    };

/**
 * The node behind `ctx.storage(...)`, `sel.data` and `ctx.block(...)`; renders to a
 * `data` command.
 */
export class DataOpNode extends ASTNode {
  readonly type = "data_op";
  constructor(public op: DataOp) {
    super();
  }
}

/** `<kind> <locator>`, e.g. `storage example:state` or `entity @s`. */
function targetTokens(target: NbtTargetSpec, version: VersionProfile): Token[] {
  return [lit(target.kind), arg(renderArg(target.locator, version))];
}

/** The `value ... | from ... | string ...` tail of a `data modify`. */
function sourceTokens(source: DataSourceSpec, version: VersionProfile): Token[] {
  switch (source.via) {
    case "value":
      return [lit("value"), arg(renderArg(source.value, version))];
    case "from":
      return [
        lit("from"),
        ...targetTokens(source.target, version),
        ...(source.path ? [arg(renderArg(source.path, version))] : []),
      ];
    case "string":
      return [
        lit("string"),
        ...targetTokens(source.target, version),
        ...(source.path ? [arg(renderArg(source.path, version))] : []),
        ...(source.start !== undefined ? [arg(source.start)] : []),
        ...(source.end !== undefined ? [arg(source.end)] : []),
      ];
  }
}

export class DataOpCommand extends CommandHandler<DataOpNode> {
  readonly type: DataOpNode["type"] = "data_op";

  generate(node: DataOpNode, codegen: CodegenContext): void {
    const version = codegen.version;
    const op = node.op;
    let tokens: Token[];

    switch (op.op) {
      case "get":
        tokens = [
          lit("data"),
          lit("get"),
          ...targetTokens(op.target, version),
          ...(op.path ? [arg(renderArg(op.path, version))] : []),
          ...(op.scale !== undefined ? [arg(op.scale)] : []),
        ];
        break;
      case "remove":
        tokens = [
          lit("data"),
          lit("remove"),
          ...targetTokens(op.target, version),
          arg(renderArg(op.path, version)),
        ];
        break;
      case "mergeAll":
        tokens = [
          lit("data"),
          lit("merge"),
          ...targetTokens(op.target, version),
          arg(renderArg(op.value, version)),
        ];
        break;
      case "modify":
        tokens = [
          lit("data"),
          lit("modify"),
          ...targetTokens(op.target, version),
          arg(renderArg(op.path, version)),
          lit(op.action),
          ...(op.action === "insert" ? [arg(op.index ?? 0)] : []),
          ...sourceTokens(op.source, version),
        ];
        break;
    }

    codegen.emit(buildTokens(version, tokens), commandLine(dataOpEffect(op, version)));
  }
}

/** What a `data` operation does to entities. Only entity writes do anything. */
function dataOpEffect(op: DataOp, version: VersionProfile): Effect {
  if (op.op === "get" || op.target.kind === "storage") return Effect.NONE;
  if (op.target.kind === "block") return Effect.EDITS;
  // A merged compound may hold `Pos` or `Rotation`.
  if (op.op === "mergeAll")
    return op.value instanceof NbtValue
      ? entityMergeEffect(nbtKeys(op.value, version))
      : Effect.MOVES;
  return entityWriteEffect(op.path);
}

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
 * The node behind `ctx.storage(...)`, `ctx.entity(...)` and `ctx.block(...)`; renders to a
 * `data` command.
 */
export class DataOpNode extends ASTNode {
  readonly type = "data_op";
  constructor(public op: DataOp) {
    super();
  }
}

/** `<kind> <locator>`, e.g. `storage example:state` or `entity @s`. */
function targetTokens(t: NbtTargetSpec, v: VersionProfile): Token[] {
  return [lit(t.kind), arg(renderArg(t.locator, v))];
}

/** The `value ... | from ... | string ...` tail of a `data modify`. */
function sourceTokens(s: DataSourceSpec, v: VersionProfile): Token[] {
  switch (s.via) {
    case "value":
      return [lit("value"), arg(renderArg(s.value, v))];
    case "from":
      return [
        lit("from"),
        ...targetTokens(s.target, v),
        ...(s.path ? [arg(renderArg(s.path, v))] : []),
      ];
    case "string":
      return [
        lit("string"),
        ...targetTokens(s.target, v),
        ...(s.path ? [arg(renderArg(s.path, v))] : []),
        ...(s.start !== undefined ? [arg(s.start)] : []),
        ...(s.end !== undefined ? [arg(s.end)] : []),
      ];
  }
}

export class DataOpCommand extends CommandHandler<DataOpNode> {
  readonly type: DataOpNode["type"] = "data_op";

  generate(node: DataOpNode, ctx: CodegenContext): void {
    const v = ctx.version;
    const op = node.op;
    let tokens: Token[];

    switch (op.op) {
      case "get":
        tokens = [
          lit("data"),
          lit("get"),
          ...targetTokens(op.target, v),
          ...(op.path ? [arg(renderArg(op.path, v))] : []),
          ...(op.scale !== undefined ? [arg(op.scale)] : []),
        ];
        break;
      case "remove":
        tokens = [
          lit("data"),
          lit("remove"),
          ...targetTokens(op.target, v),
          arg(renderArg(op.path, v)),
        ];
        break;
      case "mergeAll":
        tokens = [
          lit("data"),
          lit("merge"),
          ...targetTokens(op.target, v),
          arg(renderArg(op.value, v)),
        ];
        break;
      case "modify":
        tokens = [
          lit("data"),
          lit("modify"),
          ...targetTokens(op.target, v),
          arg(renderArg(op.path, v)),
          lit(op.action),
          ...(op.action === "insert" ? [arg(op.index ?? 0)] : []),
          ...sourceTokens(op.source, v),
        ];
        break;
    }

    ctx.emit(buildTokens(v, tokens), commandLine(dataOpEffect(op, v)));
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

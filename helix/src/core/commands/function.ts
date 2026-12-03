import { ASTNode, FunctionNode } from "../ir/node";
import { CodegenContext, CommandHandler } from "../ir/commandhandler";
import { buildCommand } from "../ir/command-builder";
import { callLine, UNKNOWN_LINE } from "../ir/line-info";
import { FunctionContext } from "../frontend/context";
import { FunctionTagRef } from "../values/function-tag";
// Type-only, or it would close the command-file import cycle.
import type { CallableFn, MacroFn } from "../function_ref";
import type { Score } from "../frontend/nodes/score";
import { invokeMacro } from "./macro";
import { NbtRef } from "../frontend/nodes/nbt_ref";

export class FunctionCommand extends CommandHandler<FunctionNode> {
  generate(node: FunctionNode, codegen: CodegenContext): void {
    codegen.emit(
      buildCommand(codegen.version, ["function"], {
        name: `${codegen.datapack.name}:${node.name}`,
      }),
      callLine(node.name),
    );
  }
  readonly type: FunctionNode["type"] = "function";
}

/** `function #<ns>:<name>` - run every member of a function tag. */
export class FunctionTagCallNode extends ASTNode {
  readonly type = "function_tag_call";
  constructor(public readonly tag: FunctionTagRef) {
    super();
  }
}

export class FunctionTagCallCommand extends CommandHandler<FunctionTagCallNode> {
  readonly type: FunctionTagCallNode["type"] = "function_tag_call";

  generate(node: FunctionTagCallNode, codegen: CodegenContext): void {
    codegen.emit(
      buildCommand(codegen.version, ["function"], {
        name: node.tag.render(),
      }),
      // Tag members aren't followed.
      UNKNOWN_LINE,
    );
  }
}

declare module "../frontend/context" {
  interface FunctionContext {
    /**
     * `function #<tag>`: calls every function in a tag. Build one with
     * `dp.functionTag(name, { values })`.
     */
    callTag(tag: FunctionTagRef): void;
  }
}

FunctionContext.prototype.callTag = function (
  this: FunctionContext,
  tag: FunctionTagRef,
) {
  this.emit(new FunctionTagCallNode(tag));
};

declare module "../frontend/context" {
  interface FunctionContext {
    /** Calls a `dp.fn` function with `args` copied into its params, storing its result in `into`. */
    invoke<P extends Score[]>(
      fn: CallableFn<P>,
      args: { [K in keyof P]: number | Score },
      into?: Score,
    ): void;
  }
}

FunctionContext.prototype.invoke = function (
  this: FunctionContext,
  fn: CallableFn | MacroFn,
  args: readonly (number | Score)[] | Record<string, unknown> | NbtRef,
  into?: Score,
) {
  if (!Array.isArray(args))
    return invokeMacro(
      this,
      fn as MacroFn,
      args as Record<string, unknown> | NbtRef,
    );
  return invokeFn(this, fn as CallableFn, args, into);
};

function invokeFn(
  asCaller: FunctionContext,
  fn: CallableFn,
  args: readonly (number | Score)[],
  into?: Score,
) {
  const name = fn.getName();
  if (args.length !== fn.params.length)
    throw new Error(
      `${name} takes ${fn.params.length} args, got ${args.length}`,
    );
  if (into && !fn.returns) throw new Error(`${name} returns nothing to store`);
  fn.params.forEach((score, i) => {
    const arg = args[i];
    if (typeof arg === "number") score.set(arg, asCaller);
    else score.assign(arg, asCaller);
  });
  if (into)
    asCaller
      .execute()
      .storeResultScore(into)
      .run((asCallerStoring) => asCallerStoring.emit(fn.node));
  else asCaller.emit(fn.node);
}

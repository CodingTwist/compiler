import { ASTNode, FunctionNode } from "../ir/node";
import { CodegenContext, CommandHandler } from "../ir/commandhandler";
import type { ArgInput } from "../values/value";
import { renderArg } from "../ir/command-builder";
import { Id, IdValue } from "../values/id";
import { FunctionContext } from "../frontend/context";

/**
 * A call to a companion server plugin's command, for ops too costly or impossible in
 * vanilla.
 *
 * On `"paper"` builds it emits `<name> <args...>` unvalidated. On `"vanilla"` it runs the
 * `fallback`,
 * or fails the build if there isn't one.
 */
export class NativeCallNode extends ASTNode {
  type = "native";

  constructor(
    public name: ArgInput,
    public args: ArgInput[],
    /** Vanilla commands to run when this build isn't targeting the plugin. */
    public fallback?: FunctionNode,
  ) {
    super();
  }
}

/**
 * Returned by `ctx.native(...)`. `.fallback(...)` sets the commands to run on non-paper
 * builds.
 */
export class NativeCall {
  constructor(
    private readonly asCaller: FunctionContext,
    private readonly node: NativeCallNode,
  ) {}

  /** Author the vanilla commands to run when this build isn't targeting Paper. */
  fallback(builder: (asCaller: FunctionContext) => void): this {
    const body = this.asCaller.createChildFunction("native");
    const child = new (this.asCaller.constructor as new (
      fn: FunctionNode,
    ) => FunctionContext)(body);
    builder(child);
    this.node.fallback = body;
    return this;
  }
}

declare module "../frontend/context" {
  interface FunctionContext {
    /**
     * Calls a Paper plugin command instead of vanilla commands.
     *
     * Only emitted on `"paper"` builds; `"vanilla"` runs `.fallback(...)`, or errors
     * without one.
     */
    native(name: Id | string, ...args: ArgInput[]): NativeCall;
  }
}

FunctionContext.prototype.native = function (
  this: FunctionContext,
  name: Id | string,
  ...args: ArgInput[]
): NativeCall {
  const id = name instanceof IdValue ? name : Id(name);
  const node = new NativeCallNode(id, args);
  this.emit(node);
  return new NativeCall(this, node);
};

export class NativeCallHandler extends CommandHandler<NativeCallNode> {
  readonly type: NativeCallNode["type"] = "native";

  generate(node: NativeCallNode, codegen: CodegenContext): void {
    if (codegen.target === "paper") {
      const parts = [
        renderArg(node.name, codegen.version),
        ...node.args.map((arg) => renderArg(arg, codegen.version)),
      ].filter((part) => part.length > 0);
      codegen.emitExternal(parts.join(" "));
      return;
    }

    // Vanilla build: run the fallback inline so it validates and shows in the report, or
    // fail if there's none.
    if (!node.fallback) {
      throw new Error(
        `Native op "${renderArg(node.name, codegen.version)}" has no vanilla fallback; ` +
          `it is server-only and cannot be compiled for target "${codegen.target}". ` +
          `Add a .fallback(...) or build with target "paper".`,
      );
    }
    for (const child of node.fallback.nodes) {
      codegen.dispatcher.dispatch(child, codegen);
    }
  }
}

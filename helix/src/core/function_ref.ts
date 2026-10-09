import { FunctionContext } from "./frontend";
import type { Score } from "./frontend/nodes/score";
import { FunctionNode } from "./ir/node";
import { runInContext } from "./frontend/context/ambient";

/** A function in the pack. Run it with `ctx.call(ref)`; add commands with `.build(...)`. */
export class FunctionRef {
  constructor(public node: FunctionNode) {}

  /** Appends `builder`'s commands to the function; returns the ref. */
  build(builder: (ctx: FunctionContext) => void): this {
    const ctx = new FunctionContext(this.node);
    runInContext(ctx, builder);
    return this;
  }

  /** The function's output name, e.g. `zzzprivate/door/open`. */
  getName() {
    return this.node.name;
  }
}
/** A function built by `dp.fn`: score params, and a score result if `returns`. Call it with `ctx.invoke`. */
export class CallableFn<P extends Score[] = Score[]> extends FunctionRef {
  constructor(
    node: FunctionNode,
    public readonly params: P,
    public readonly returns: boolean,
  ) {
    super(node);
  }
}

/** A function built by `dp.macro`: its body reads `args` as `$(name)` placeholders. Call it with `ctx.invoke`. */
export class MacroFn<A extends object = object> extends FunctionRef {
  /** Only carries `A` for `ctx.invoke` to check args against. */
  declare readonly args?: A;

  constructor(
    node: FunctionNode,
    /** The arg names the body reads. */
    public readonly params: ReadonlySet<string>,
  ) {
    super(node);
  }
}

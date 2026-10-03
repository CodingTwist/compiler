import { FunctionContext } from "./frontend";
import type { Score } from "./frontend/nodes/score";
import { FunctionNode } from "./ir/node";
import { runInContext } from "./frontend/context/ambient";

export class FunctionRef {
  constructor(public node: FunctionNode) {}

  build(builder: (ctx: FunctionContext) => void) {
    const ctx = new FunctionContext(this.node);
    runInContext(ctx, builder);
  }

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

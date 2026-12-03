import { FunctionContext } from "./frontend";
import type { Score } from "./frontend/nodes/score";
import { FunctionNode } from "./ir/node";
import { currentContext, runInContext } from "./frontend/context/ambient";
import type { CommandValue } from "./values/value";

/**
 * A function in the pack. Run it with `ref.run()`; add commands with `.build(...)`.
 *
 * It renders as its id, so it can go wherever a command takes a function (`schedule`).
 */
export class FunctionRef implements CommandValue {
  constructor(public node: FunctionNode) {}

  /** Appends `builder`'s commands to the function; returns the ref. */
  build(builder: (asCaller: FunctionContext) => void): this {
    const asCaller = new FunctionContext(this.node);
    runInContext(asCaller, builder);
    return this;
  }

  /** Runs this function in the current context (`function <id>`). */
  run(): void {
    const current = currentContext();
    if (!current)
      throw new Error(
        `${this.node.name}.run() has no active context: call it inside a build()/run()/if() callback.`,
      );
    current.emit(this.node);
  }

  /** The function's output name, e.g. `zzzprivate/door/open`. */
  getName() {
    return this.node.name;
  }

  /** The function's id, e.g. `pack:zzzprivate/door/open`. */
  render(): string {
    if (!this.node.namespace)
      throw new Error(
        `function ${this.node.name} wasn't made by a pack, so it has no id`,
      );
    return `${this.node.namespace}:${this.node.name}`;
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

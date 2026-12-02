import { ASTNode, FunctionNode } from "../../ir/node";
import { privateChild } from "../../private-fn";
import { isBuildingInside } from "./ambient";

// Child-name counters per function, not per context: each `build()` call makes a new
// context, and two builds of one function (two `dp.tick`s) must not reuse `exec_0`.
const suffixCounters = new WeakMap<FunctionNode, Map<string, number>>();

/** The core of `FunctionContext`: the function being built, and emit/call plumbing. */
export class ContextBase {
  constructor(
    /** @internal Public so command augmentations can reach it. */
    public fn: FunctionNode,
  ) {}

  /** Appends a raw IR node. For plugins; pack code shouldn't need it. */
  emit(node: ASTNode) {
    this.guard();
    this.fn.push(node);
  }

  /** Throws when a branch of this context is being built, since the command would land outside it. */
  private guard(): void {
    if (isBuildingInside(this))
      throw new Error(
        `wrote to the context of ${this.fn.name} while one of its branches is being built; use the branch's context`,
      );
  }

  /**
   * Removes `node` if it's still the last thing emitted, e.g. an empty `execute` chain.
   * @internal
   */
  retract(node: ASTNode): boolean {
    if (this.fn.nodes[this.fn.nodes.length - 1] !== node) return false;
    this.fn.nodes.pop();
    return true;
  }

  /**
   * Creates a uniquely named child function for control-flow bodies.
   *
   * Private and nested under the parent's path: `mace/tick` -> `zzzprivate/mace/tick/if_0`.
   * @internal
   */
  createChildFunction(suffix: string): FunctionNode {
    let counters = suffixCounters.get(this.fn);
    if (!counters) suffixCounters.set(this.fn, (counters = new Map()));
    const count = counters.get(suffix) ?? 0;
    counters.set(suffix, count + 1);
    const child = new FunctionNode(
      privateChild(this.fn.name, `${suffix}_${count}`, this.fn.root.layout),
    );
    child.root = this.fn.root;
    return child;
  }
}

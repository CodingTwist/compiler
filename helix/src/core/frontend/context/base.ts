import { ASTNode, FunctionNode } from "../../ir/node";
import { FunctionRef } from "../../function_ref";
import { privateChild } from "../../private-fn";

/** The core of `FunctionContext`: the function being built, and emit/call plumbing. */
export class ContextBase {
  private suffixCounters = new Map<string, number>();

  constructor(
    /** @internal Public so command augmentations can reach it. */
    public fn: FunctionNode,
  ) {}

  /** Appends a raw IR node. For plugins; pack code shouldn't need it. */
  emit(node: ASTNode) {
    this.fn.push(node);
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

  /** Runs another function here (`function <name>`). */
  call(node: FunctionRef) {
    this.fn.push(node.node);
  }

  /**
   * Creates a uniquely named child function for control-flow bodies.
   *
   * Private and nested under the parent's path: `mace/tick` → `zzzprivate/mace/tick/if_0`.
   * @internal
   */
  createChildFunction(suffix: string): FunctionNode {
    const count = this.suffixCounters.get(suffix) ?? 0;
    this.suffixCounters.set(suffix, count + 1);
    const child = new FunctionNode(
      privateChild(this.fn.name, `${suffix}_${count}`, this.fn.root.layout),
    );
    child.root = this.fn.root;
    return child;
  }
}

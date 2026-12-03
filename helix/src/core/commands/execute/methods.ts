// Installs `ctx.execute()` and the shortcuts built on it (atEntity, whenItems, returnRun, dispatchScore).
import { Range } from "../../ir/node";
import { FunctionContext } from "../../frontend/context";
import { runInContext } from "../../frontend/context/ambient";
import { Score } from "../../frontend/nodes/score";
import { Selector } from "../../frontend/nodes/selector";
import { ItemSlot, Swizzle } from "../../values";
// Type-only: erased at runtime, so it can't form the import cycle a value import would.
import type { FunctionRef } from "../../function_ref";
import { notePlumbing } from "../../debug/sources";
import { ExecuteBuilder } from "./builder";
import { ReturnRunNode } from "./handler";
import { ExecuteNode, type Cond } from "./types";
import type { ItemLike } from "../../values/item/like";

/** One {@link FunctionContext.dispatchScore} case: the range, and what runs in it. */
export interface DispatchCase {
  range: Range;
  fn: FunctionRef | ((asCaller: FunctionContext) => void);
}

/** Cases per function before a dispatch splits in two. */
const DISPATCH_LEAF = 8;

declare module "../../frontend/context" {
  interface FunctionContext {
    /** A general `execute ... run ...` chain. See {@link ExecuteBuilder}. */
    execute(): ExecuteBuilder;
    /**
     * Runs the commands from `build` at `selector` with one `execute at <selector> [align]
     * run ...`.
     *
     * Multiple commands go in one child function, so the selector is evaluated once.
     * `align` (e.g. "xyz") snaps to the block grid, needed for block ops at fractional
     * positions.
     */
    atEntity(
      selector: Selector,
      build: (asCaller: FunctionContext) => void,
      align?: Swizzle,
    ): void;
    /**
     * Runs the commands from `build` only when `target`'s `slot` holds `item`. See
     * {@link ExecuteBuilder.ifItems}.
     */
    whenItems(
      target: Selector,
      slot: ItemSlot,
      item: ItemLike,
      build: (asCaller: FunctionContext) => void,
      mode?: Cond,
    ): void;
    /** `return run <command>` - return the result of running `build`'s command. */
    returnRun(build: (asCaller: FunctionContext) => void): void;
    /**
     * Score-range switch: the first matching range runs its case and returns its result.
     *
     * A case is a function or the commands to run. More than 8 sorted, non-overlapping cases
     * become a binary search, so a lookup costs about 2*log2(n) commands instead of n.
     */
    dispatchScore(score: Score, cases: readonly DispatchCase[]): void;
  }
}

FunctionContext.prototype.execute = function (
  this: FunctionContext,
): ExecuteBuilder {
  const node = new ExecuteNode();
  this.emit(node);
  return new ExecuteBuilder(this, node);
};

FunctionContext.prototype.returnRun = function (
  this: FunctionContext,
  build: (asCaller: FunctionContext) => void,
): void {
  const node = new ReturnRunNode();
  this.emit(node);
  const body = this.createChildFunction("return");
  runInContext(new FunctionContext(body), build);
  node.runBody = body;
};

FunctionContext.prototype.atEntity = function (
  this: FunctionContext,
  selector: Selector,
  build: (asCaller: FunctionContext) => void,
  align?: Swizzle,
): void {
  const chain = this.execute().at(selector);
  if (align) chain.align(align);
  chain.run(build);
};

FunctionContext.prototype.whenItems = function (
  this: FunctionContext,
  target: Selector,
  slot: ItemSlot,
  item: ItemLike,
  build: (asCaller: FunctionContext) => void,
  mode: Cond = "if",
): void {
  notePlumbing(
    this.fn,
    "whenItems",
    "use ctx.if(target.slot(slot).has(item), build)",
  );
  const chain = this.execute();
  (mode === "if" ? chain.ifItems : chain.unlessItems).call(
    chain,
    target,
    slot,
    item,
  );
  chain.run(build);
};

FunctionContext.prototype.dispatchScore = function (
  this: FunctionContext,
  score: Score,
  cases: readonly DispatchCase[],
): void {
  const branch = (range: Range, build: (asCaller: FunctionContext) => void) =>
    this.execute().ifScoreMatches(score, range).returnRun(build);
  // Overlapping cases rely on first-match order, so only disjoint ones split; they can go in any order.
  const sorted = [...cases].sort(
    (left, right) => (left.range.min ?? -Infinity) - (right.range.min ?? -Infinity),
  );
  if (cases.length <= DISPATCH_LEAF || !disjoint(sorted)) {
    for (const { range, fn } of cases)
      branch(range, (x) =>
        typeof fn === "function" ? fn(x) : x.emit(fn.node),
      );
    return;
  }
  const mid = sorted.length >> 1;
  for (const half of [sorted.slice(0, mid), sorted.slice(mid)])
    branch(new Range(half[0].range.min, half[half.length - 1].range.max), (x) =>
      x.dispatchScore(score, half),
    );
};

/** Whether each sorted case ends below where the next starts, with only the outer ends open. */
function disjoint(cases: readonly DispatchCase[]): boolean {
  return cases.every(({ range }, i) => {
    const next = cases[i + 1]?.range;
    if (!next) return true;
    return (
      range.max !== undefined && next.min !== undefined && range.max < next.min
    );
  });
}

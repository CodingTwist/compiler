// `ctx.while(cond, body, opts)`: a loop on a condition, with an optional cap and position shift.
import { FunctionContext } from "../../frontend/context";
import { runInContext } from "../../frontend/context/ambient";
import type { Detector } from "../../frontend/detect";
import type { Condition } from "../if";
import { scoreLitNode } from "../scoreboard";
import { allocLocal } from "../local";
import { buildLoop } from "./build";

/** The `else` continuation returned by `ctx.while(...)`. */
export interface LoopBuilder {
  /** Runs where the loop stopped, once its condition fails. A `return` in the body skips it. */
  else(fn: (asCaller: FunctionContext) => void): void;
}

/** Options for `ctx.while`. */
export interface LoopOptions {
  /** Context shifts for each next pass, e.g. `(e) => e.positioned(Pos.local(0, 0, 0.5))`. */
  advance?: Detector;
  /** Most passes. A small cap with no `advance` or `else` lets helix write the passes out in place. */
  max?: number;
}

declare module "../../frontend/context" {
  interface FunctionContext {
    /**
     * Runs `body` while `cond` holds, checked before each pass.
     *
     * Compiles to a recursive function, so the command chain limit caps passes per tick. A
     * `return` at the top of the body ends the loop and returns its value. Needs `return run`,
     * unless a small `max` lets it unroll.
     */
    while(
      cond: Condition,
      body: (asCaller: FunctionContext) => void,
      opts?: LoopOptions,
    ): LoopBuilder;
  }
}

FunctionContext.prototype.while = function (
  this: FunctionContext,
  cond: Condition,
  body: (asCaller: FunctionContext) => void,
  opts: LoopOptions = {},
): LoopBuilder {
  const { max, advance } = opts;
  // The counter starts at `max`, and the loop's first check takes it as passing.
  if (max !== undefined && max < 1)
    throw new Error(`ctx.while: max must be at least 1, got ${max}`);
  const counter = max === undefined ? undefined : allocLocal(this.fn);
  const { step, child, loopCtx } = buildLoop(this, cond, body, {
    advance,
    init: counter ? [scoreLitNode("set", counter, max!)] : [],
    tail: counter && ((asCaller) => void counter.remove(1, asCaller)),
    extra: counter?.atLeast(1),
    unroll: (condition) =>
      max === undefined || advance
        ? undefined
        : { kind: "max", n: max, condition },
  });
  return {
    else: (fn) => {
      const exit = loopCtx.createChildFunction("else");
      runInContext(child(exit), fn);
      step.elseBody = exit;
    },
  };
};

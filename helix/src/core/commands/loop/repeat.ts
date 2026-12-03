// `ctx.repeat(count, body)`: a counted loop, unrolled in place when `count` is a small number.
import { FunctionContext } from "../../frontend/context";
import type { Score } from "../../frontend/nodes/score";
import { scoreLitNode } from "../scoreboard";
import { allocLocal } from "../local";
import { buildLoop } from "./build";

declare module "../../frontend/context" {
  interface FunctionContext {
    /**
     * Runs `body` `count` times, with `i` counting up from 0 in a local.
     *
     * A number `count` with a small, `return`-free body is written out in place instead of looping.
     */
    repeat(
      count: number | Score,
      body: (asCaller: FunctionContext, i: Score) => void,
    ): void;
    /**
     * Writes `body` out `count` times in place, with `i` as a compile-time number.
     *
     * No counter or recursion, so it costs only the body's commands, at the price of `count` copies.
     */
    repeat(
      count: number,
      body: (asCaller: FunctionContext, i: number) => void,
      opts: { unroll: true },
    ): void;
  }
}

FunctionContext.prototype.repeat = function (
  this: FunctionContext,
  count: number | Score,
  body:
    | ((asCaller: FunctionContext, i: Score) => void)
    | ((asCaller: FunctionContext, i: number) => void),
  opts?: { unroll: true },
): void {
  // The overloads pair `unroll` with a number body, so each branch knows which one it has.
  if (opts?.unroll) {
    const each = body as (asCaller: FunctionContext, i: number) => void;
    for (let index = 0; index < (count as number); index++) each(this, index);
    return;
  }
  const each = body as (asCaller: FunctionContext, i: Score) => void;
  const i = allocLocal(this.fn);
  buildLoop(this, i.lessThan(count), (asCaller) => each(asCaller, i), {
    init: [scoreLitNode("set", i, 0)],
    tail: (asCaller) => void i.add(1, asCaller),
    unroll: () => (typeof count === "number" ? { kind: "count", n: count, i } : undefined),
  });
};

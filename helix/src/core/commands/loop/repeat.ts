// `ctx.repeat(n, body)`: a counted loop, unrolled in place when `n` is a small number.
import { FunctionContext } from "../../frontend/context";
import type { Score } from "../../frontend/nodes/score";
import { scoreLitNode } from "../scoreboard";
import { allocLocal } from "../local";
import { buildLoop } from "./build";

declare module "../../frontend/context" {
  interface FunctionContext {
    /**
     * Runs `body` `n` times, with `i` counting up from 0 in a local.
     *
     * A number `n` with a small, `return`-free body is written out in place instead of looping.
     */
    repeat(
      n: number | Score,
      body: (ctx: FunctionContext, i: Score) => void,
    ): void;
    /**
     * Writes `body` out `n` times in place, with `i` as a compile-time number.
     *
     * No counter or recursion, so it costs only the body's commands, at the price of `n` copies.
     */
    repeat(
      n: number,
      body: (ctx: FunctionContext, i: number) => void,
      opts: { unroll: true },
    ): void;
  }
}

FunctionContext.prototype.repeat = function (
  this: FunctionContext,
  n: number | Score,
  body:
    | ((ctx: FunctionContext, i: Score) => void)
    | ((ctx: FunctionContext, i: number) => void),
  opts?: { unroll: true },
): void {
  // The overloads pair `unroll` with a number body, so each branch knows which one it has.
  if (opts?.unroll) {
    const each = body as (ctx: FunctionContext, i: number) => void;
    for (let k = 0; k < (n as number); k++) each(this, k);
    return;
  }
  const each = body as (ctx: FunctionContext, i: Score) => void;
  const i = allocLocal(this.fn);
  buildLoop(this, i.lessThan(n), (c) => each(c, i), {
    init: [scoreLitNode("set", i, 0)],
    tail: (c) => void i.add(1, c),
    unroll: () => (typeof n === "number" ? { kind: "count", n, i } : undefined),
  });
};

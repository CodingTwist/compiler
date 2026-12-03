// The `hand-rolled-loop` rule: a function that calls itself behind a condition, a loop helix can't see.
import type { Datapack } from "../../../ir/datapack";
import { indexedCommandLines } from "../lines";
import type { AddLint } from "./types";

const HINT =
  "a loop by hand: use ctx.while(cond, body, { max, advance }) or ctx.repeat so helix can unroll it";

/** Flags each `execute if|unless ... run function <self>` line; unguarded recursion walks a tree instead. */
export function handRolledLoop(
  dp: Datapack,
  addFor: (fn: string) => AddLint,
): void {
  for (const [fn, text] of dp.files) {
    // helix's own `ctx.while` pass calls itself the same way.
    if (/(^|\/)while_\d+\/pass_\d+$/.test(fn)) continue;
    const self = new RegExp(
      `^\\$?execute .*\\b(if|unless)\\b.* function ${dp.name}:${escape(fn)}$`,
    );
    for (const [line, i] of indexedCommandLines(text))
      if (self.test(line)) addFor(fn)("hand-rolled-loop", line, i, HINT);
  }
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The `hand-rolled-loop` rule: a function that calls itself behind a condition, a loop helix can't see.
import type { Datapack } from "../../../ir/datapack";
import type { PackLines } from "../lines";
import type { AddLint } from "./types";

const HINT =
  "a loop by hand: use ctx.while(cond, body, { max, advance }) or ctx.repeat so helix can unroll it";

/** Flags each `execute if|unless ... run function <self>` line; unguarded recursion walks a tree instead. */
export function handRolledLoop(
  dp: Datapack,
  pack: PackLines,
  addFor: (fn: string) => AddLint,
): void {
  for (const fn of pack.names()) {
    // helix's own `ctx.while` pass calls itself the same way.
    if (/(^|\/)while_\d+\/pass_\d+$/.test(fn)) continue;
    const call = ` function ${dp.name}:${fn}`;
    for (const [line, i] of pack.of(fn)) {
      // The cheap suffix test first: the guard regex backtracks on long lines.
      if (!line.endsWith(call) || !/^\$?execute .*\b(if|unless)\b/.test(line.slice(0, -call.length)))
        continue;
      addFor(fn)("hand-rolled-loop", line, i, HINT);
    }
  }
}

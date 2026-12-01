// The `plumbing` rule: low-level helix calls made straight from author code, where a verb says it.
import type { Datapack } from "../../../ir/datapack";
import { plumbingIn } from "../../../debug/sources";
import type { AddLint } from "./types";

/** Flags each low-level call `notePlumbing` recorded, on the author line that made it. */
export function plumbing(dp: Datapack, addFor: (fn: string) => AddLint): void {
  for (const fn of dp.functions.values()) {
    if (fn.root !== fn) continue;
    for (const { call, hint, source } of plumbingIn(fn))
      addFor(fn.name)("plumbing", `.${call}(…)`, -1, hint, source);
  }
}

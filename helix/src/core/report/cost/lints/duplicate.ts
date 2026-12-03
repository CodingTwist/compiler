// The `duplicate-function` rule: private functions whose commands match another function's.
import type { Datapack } from "../../../ir/datapack";
import { isPrivate } from "../../../private-fn";
import { indexedCommandLines } from "../lines";
import type { AddLint } from "./types";

/**
 * Flags each set of private functions whose commands match another function's, once per set.
 *
 * Comments are ignored so debug builds find the same copies. Public copies aren't flagged,
 * since their names are what callers run.
 */
export function duplicateFunctions(
  dp: Datapack,
  addFor: (fn: string) => AddLint,
): void {
  const byBody = new Map<string, string[]>();
  for (const [fn, text] of [...dp.files].sort(([left], [right]) =>
    left.localeCompare(right),
  )) {
    const body = indexedCommandLines(text)
      .map(([line]) => line)
      .join("\n");
    if (body) byBody.set(body, [...(byBody.get(body) ?? []), fn]);
  }
  for (const [body, [kept, ...rest]] of byBody) {
    const copies = rest.filter(
      (fn) => isPrivate(fn) && !dp.publicNames.has(fn),
    );
    if (!copies.length) continue;
    const [fn] = copies;
    const more = copies.length > 1 ? ` (${copies.length} copies)` : "";
    const line = indexedCommandLines(dp.files.get(fn)!)[0];
    addFor(fn)(
      "duplicate-function",
      body.split("\n")[0],
      line[1],
      `same commands as ${dp.name}:${kept}${more}; build it once and call that`,
    );
  }
}

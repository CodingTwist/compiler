// What both inlining passes share: which functions must keep their file, and dropping one.
import type { Datapack } from "../../ir/datapack";
import { isPrivate } from "../../private-fn";

/**
 * A test for functions that must stay files: public, `dp.keep`-ed, `dp.allow`-ed, or not private.
 * Allows are keyed by function name, so inlining would move the allowed lines out of reach.
 */
export function keepsFile(dp: Datapack): (name: string) => boolean {
  const allowed = new Set(
    [...dp.allowed.values()].flatMap((fns) => [...fns.keys()]),
  );
  return (name) =>
    !isPrivate(name) ||
    dp.publicNames.has(name) ||
    dp.keptNames.has(name) ||
    allowed.has(name);
}

/** How many times each function name appears in the pack's function files and `otherFiles`. */
export function referenceCounts(
  dp: Datapack,
  otherFiles: Iterable<string>,
): Map<string, number> {
  const counts = new Map<string, number>();
  const ref = new RegExp(`${dp.name}:([\\w./-]+)`, "g");
  for (const text of [...dp.files.values(), ...otherFiles])
    for (const match of text.matchAll(ref))
      counts.set(match[1], (counts.get(match[1]) ?? 0) + 1);
  return counts;
}

/** Deletes an inlined function's file, and records it so a rebuild doesn't make it again. */
export function dropFunction(dp: Datapack, name: string): void {
  dp.files.delete(name);
  dp.sourceMap.delete(name);
  dp.lineInfo.delete(name);
  dp.inlined.add(name);
}

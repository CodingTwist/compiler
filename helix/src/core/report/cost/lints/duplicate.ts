// The `duplicate-function` rule: private functions whose commands match another function's.
import type { Datapack } from "../../../ir/datapack";
import { isPrivate } from "../../../private-fn";
import type { PackLines } from "../lines";
import type { AddLint } from "./types";

/**
 * Flags each set of private functions whose commands match another function's, once per set.
 *
 * Comments are ignored so debug builds find the same copies. Public copies aren't flagged,
 * since their names are what callers run.
 */
export function duplicateFunctions(
  dp: Datapack,
  pack: PackLines,
  addFor: (fn: string) => AddLint,
): void {
  // Grouped by a hash of the lines, not the joined text: joining a big pack doubles its memory.
  const byHash = new Map<number, string[][]>();
  for (const fn of [...pack.names()].sort((left, right) => left.localeCompare(right))) {
    const lines = pack.of(fn);
    if (!lines.length) continue;
    const hash = hashLines(lines);
    const groups = byHash.get(hash) ?? [];
    byHash.set(hash, groups);
    const same = groups.find((group) => sameLines(pack.of(group[0]), lines));
    if (same) same.push(fn);
    else groups.push([fn]);
  }
  for (const [kept, ...rest] of [...byHash.values()].flat()) {
    const copies = rest.filter(
      (fn) => isPrivate(fn) && !dp.publicNames.has(fn),
    );
    if (!copies.length) continue;
    const [fn] = copies;
    const more = copies.length > 1 ? ` (${copies.length} copies)` : "";
    const line = pack.of(fn)[0];
    addFor(fn)(
      "duplicate-function",
      line[0],
      line[1],
      `same commands as ${dp.name}:${kept}${more}; build it once and call that`,
    );
  }
}

/** FNV-1a over the lines' text, with a separator so line breaks count. */
function hashLines(lines: [string, number][]): number {
  let hash = 0x811c9dc5;
  for (const [line] of lines) {
    for (let k = 0; k < line.length; k++) hash = Math.imul(hash ^ line.charCodeAt(k), 0x01000193);
    hash = Math.imul(hash ^ 10, 0x01000193);
  }
  return hash;
}

const sameLines = (left: [string, number][], right: [string, number][]) =>
  left.length === right.length && left.every(([line], k) => line === right[k][0]);

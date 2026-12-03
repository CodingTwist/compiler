// The `internReads` output pass: a `/compute` score read that appears more than once becomes
// the id of one registered provider file, since a read is most of a big formula's text.
import type { Datapack } from "../ir/datapack";

/** A rendered score read: the float form (`from_int` of a score) first, then the bare int form. */
const READ =
  /\{"type":"from_int","input":\{"type":"score","target":\{[^{}]*\},"score":"[^"]*"\}\}|\{"type":"score","target":\{[^{}]*\},"score":"[^"]*"\}/g;

/**
 * Replaces each score read used at least twice across the pack's `/compute` lines with its id,
 * and adds the provider files to `files`.
 *
 * Reads used once stay inline: a file of their own would cost more than it saves.
 */
export function internReads(dp: Datapack, files: Map<string, string>): void {
  const counts = new Map<string, number>();
  const compute = (text: string) => text.includes("compute ");
  for (const text of dp.files.values()) {
    if (!compute(text)) continue;
    for (const [read] of text.matchAll(READ))
      counts.set(read, (counts.get(read) ?? 0) + 1);
  }

  const ids = new Map<string, string>();
  for (const [read, count] of counts) {
    if (count < 2) continue;
    const path = `zzz/${ids.size.toString(36)}`;
    ids.set(read, `"${dp.name}:${path}"`);
    const registry = read.startsWith('{"type":"from_int"')
      ? "context_float_provider"
      : "context_int_provider";
    files.set(`data/${dp.name}/${registry}/${path}.json`, read);
  }
  if (ids.size === 0) return;

  for (const [fn, text] of dp.files) {
    if (!compute(text)) continue;
    dp.files.set(
      fn,
      text.replace(READ, (read) => ids.get(read) ?? read),
    );
  }
}

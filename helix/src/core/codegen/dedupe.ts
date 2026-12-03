// Merges private functions with identical bodies into one file, repointing every call.
import type { Datapack } from "../ir/datapack";
import { dropFunction, keepsFile } from "./inline/rules";

/**
 * Keeps the first of each set of private functions whose text matches exactly, rewrites calls
 * to the others, and drops them.
 *
 * Repeats until nothing changes, since merging children can make their parents match. Functions
 * named in `otherFiles` (JSON) or a tag keep their file, as JSON can't be rewritten here.
 */
export function dedupeFunctions(
  dp: Datapack,
  otherFiles: Iterable<string>,
): void {
  const json = [...otherFiles].join("\n");
  // One scan up front; searching the whole JSON once per name made big packs slow.
  const inJson = new Set(
    Array.from(
      json.matchAll(new RegExp(`${dp.name}:([\\w./-]+)"`, "g")),
      (match) => match[1],
    ),
  );
  const tagged = new Set([...dp.tags.values()].flatMap((names) => [...names]));
  const keeps = keepsFile(dp);
  const movable = (name: string) =>
    !keeps(name) && !tagged.has(name) && !inJson.has(name);

  for (;;) {
    const firstWith = new Map<string, string>();
    const replace = new Map<string, string>();
    for (const [name, text] of dp.files) {
      if (!movable(name)) continue;
      const kept = firstWith.get(text);
      if (kept === undefined) firstWith.set(text, name);
      else replace.set(name, kept);
    }
    if (replace.size === 0) return;

    const ref = new RegExp(`${dp.name}:([\\w./-]+)`, "g");
    for (const [name, text] of dp.files) {
      const next = text.replace(ref, (whole, id) =>
        replace.has(id) ? `${dp.name}:${replace.get(id)}` : whole,
      );
      if (next === text) continue;
      dp.files.set(name, next);
      for (const info of dp.lineInfo.get(name) ?? [])
        info.calls = info.calls.map((call) => replace.get(call) ?? call);
    }
    for (const name of replace.keys()) dropFunction(dp, name);
  }
}

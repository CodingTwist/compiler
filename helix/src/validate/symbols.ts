// Filters Spyglass diagnostics down to real problems, and places them in the file.
import { Datapack, registryFilePath } from "../core/ir/datapack";

/** Map a 0-based character offset in `text` to a 1-based line/column. */
export function offsetToLineCol(
  text: string,
  offset: number,
): { line: number; column: number } {
  let line = 1;
  let last = 0;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text[i] === "\n") {
      line++;
      last = i + 1;
    }
  }
  return { line, column: offset - last + 1 };
}

// Spyglass doesn't index the pack's own files, so collect what the pack defines (functions,
// objectives, registry entries like enchantments) to avoid false "Cannot find" errors.
export function declaredSymbols(files: Map<string, string>): Set<string> {
  const declared = new Set<string>();
  for (const [rel, content] of files) {
    const res = /^data\/([^/]+)\/([^/]+)\/(.+)\.json$/.exec(rel);
    if (res) declared.add(`${res[2]} ${res[1]}:${res[3]}`);
    const fn = /^data\/([^/]+)\/functions?\/(.+)\.mcfunction$/.exec(rel);
    if (!fn) continue;
    declared.add(`function ${fn[1]}:${fn[2]}`);
    for (const match of content.matchAll(/scoreboard objectives add (\S+)/g)) {
      declared.add(`objective ${match[1]}`);
    }
  }
  return declared;
}

/** Is this an undeclared-symbol diagnostic for something the pack defines? */
export function isDeclaredByPack(
  message: string,
  declared: Set<string>,
): boolean {
  const match = /Cannot find (\S+) “(.+?)”/.exec(message);
  return !!match && declared.has(`${match[1]} ${match[2]}`);
}

/** Is `rel` one of the pack's `dp.registryFile(...)` resources? */
export function isRegistryFile(dp: Datapack, rel: string): boolean {
  for (const key of dp.registryFileDefs.keys())
    if (registryFilePath(dp, key) === rel) return true;
  return false;
}

// Spots datapack changes that `/reload` can't apply, so `helix build` can say "rejoin the world".
import crypto from "crypto";
import fs from "fs";
import path from "path";

// Everything else under data/<ns>/ (enchantment, damage_type, worldgen, ...) is only read when a
// world loads; a reload that references a new one fails outright.
const RELOADABLE = new Set([
  "function",
  "tags",
  "advancement",
  "recipe",
  "loot_table",
  "predicate",
  "item_modifier",
  "structure",
  "context_int_provider",
  "context_float_provider",
]);

/** Hashes each world-load file in a written datapack folder, keyed by path. */
export function worldLoadFiles(packDir: string): Map<string, string> {
  const files = new Map<string, string>();
  const data = path.join(packDir, "data");
  if (!fs.existsSync(data)) return files;
  for (const ns of fs.readdirSync(data)) {
    const nsDir = path.join(data, ns);
    if (!fs.statSync(nsDir).isDirectory()) continue;
    for (const kind of fs.readdirSync(nsDir)) {
      if (RELOADABLE.has(kind)) continue;
      const dir = path.join(nsDir, kind);
      for (const rel of fs.readdirSync(dir, { recursive: true }) as string[]) {
        const file = path.join(dir, rel);
        if (!fs.statSync(file).isFile()) continue;
        const hash = crypto.createHash("sha1").update(fs.readFileSync(file));
        files.set(path.join(ns, kind, rel), hash.digest("hex"));
      }
    }
  }
  return files;
}

/** Lists the registry kinds (e.g. "enchantment") whose files differ between two snapshots. */
export function changedKinds(
  before: Map<string, string>,
  after: Map<string, string>,
): string[] {
  const kinds = new Set<string>();
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    if (before.get(key) !== after.get(key)) kinds.add(key.split(path.sep)[1]);
  }
  return [...kinds].sort();
}

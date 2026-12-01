// Registry-id NBT fields -> helix's typed concept for that registry. Shared by
// gen-entity-nbt.mjs and gen-block-entity-nbt.mjs.
//
//   const c = conceptFor(type); if (c) return c;   // inside encoderFor
//   header += conceptImports();                    // after every field is mapped
import fs from "node:fs";
import path from "node:path";

const VALUES = path.join("src", "core", "values");

/** registry (no namespace) -> { concept, file }, read off the files that declare each concept. */
const CONCEPTS = new Map();
/** Every concept type's name, so generated types can avoid them. */
export const conceptNames = () =>
  new Set([...CONCEPTS.values()].map((c) => c.concept));
for (const file of [
  "resource.generated.ts",
  "sound.ts",
  "game-event.ts",
  "fluid.ts",
]) {
  const src = fs.readFileSync(path.join(VALUES, file), "utf-8");
  for (const [, concept, registry] of src.matchAll(
    /export type (\w+) = ResourceId<"minecraft:([^"]+)">/g,
  ))
    CONCEPTS.set(registry, { concept, file: "./" + file.replace(/\.ts$/, "") });
}

/** NBT keys that hold registry ids but that mcdoc doesn't mark `#[id]`. */
const UNMARKED = { LootTable: "loot_table", DeathLootTable: "loot_table" };

/** Concepts the generated file uses, so its imports stay exact. */
const used = new Map();

/**
 * The `{ enc, ts }` for a field mcdoc marks `#[id="<registry>"]`, so it takes the concept
 * (`MobEffect.SPEED`) rather than an id string; undefined for anything else.
 */
export function conceptFor(type, t, key) {
  const registry = /#\[id="([^"]+)"\]/.exec(type)?.[1] ?? UNMARKED[key];
  const c = registry && CONCEPTS.get(registry.replace(/^minecraft:/, ""));
  // A plain id, or a union of id aliases (`AttributeName | string`); never an inline struct.
  if (!c || !/^(string\b|\()/.test(t) || /\bstruct\b/.test(t)) return undefined;
  used.set(c.concept, c.file);
  return { enc: `(v: ${c.concept}) => v.render()`, ts: c.concept };
}

/** The `import type` lines for every concept {@link conceptFor} handed out. */
export function conceptImports() {
  const byFile = new Map();
  for (const [concept, file] of used)
    byFile.set(file, [...(byFile.get(file) ?? []), concept]);
  return [...byFile]
    .sort()
    .map(
      ([file, cs]) =>
        `import type { ${cs.sort().join(", ")} } from "${file}";\n`,
    )
    .join("");
}

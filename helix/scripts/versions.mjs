/**
 * Fetch Minecraft version data from misode/mcmeta into the @helix-mc/data package
 * (../data/versions, gitignored; published to npm), and generate helix's
 * src/versions/data/ids.ts + block-states.ts and src/versions/profiles.ts from it.
 *
 * REQUIRES NETWORK ACCESS.
 *
 *   node scripts/versions.mjs sync            # fetch any missing supported data
 *   node scripts/versions.mjs sync --force    # re-fetch everything
 *   node scripts/versions.mjs add <id>        # add a new supported version
 *
 * `sync` runs as part of `npm run build` / `npm test`; it skips versions whose
 * data is already present, so a normal build needs no network.
 */
import fs from "fs";
import path from "path";
import { createRequire } from "module";
import {
  CONCEPT_REGISTRIES,
  CONCEPT_TAG_REGISTRIES,
  idsConstName,
  tagsConstName,
  memberKey,
} from "./concept-registries.mjs";
import { writeBlockStates } from "./block-states.mjs";
import { normalizeTree } from "./normalize-commands.mjs";

const RAW = "https://raw.githubusercontent.com/misode/mcmeta";
const VERSIONS_URL = `${RAW}/summary/versions/data.min.json`;

// Resolved through the file: link so it is the same folder helix loads from.
const DATA_DIR = path.join(
  path.dirname(createRequire(import.meta.url).resolve("@helix-mc/data/package.json")),
  "versions",
);
const GEN_DIR = path.join("src", "versions", "data");
const MANIFEST = path.join("scripts", "supported-versions.json");

const sanitize = (id) => id.replace(/[.\-]/g, "_");
const dataFile = (id) => path.join(DATA_DIR, `${sanitize(id)}.json`);
const readManifest = () => JSON.parse(fs.readFileSync(MANIFEST, "utf-8"));

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status} ${res.statusText}`);
  return res.json();
}

/** Download one version's combined raw data into @helix-mc/data. */
async function fetchVersion(id) {
  const versions = await fetchJson(VERSIONS_URL);
  const meta = versions.find((v) => v.id === id);
  if (!meta) throw new Error(`Version "${id}" not found in mcmeta versions`);

  const summary = (file) => `${RAW}/${id}-summary/${file}/data.min.json`;
  const [registries, commands, components, recipes, itemTags] =
    await Promise.all([
      fetchJson(summary("registries")),
      fetchJson(summary("commands")),
      fetchJson(summary("item_components")).catch(() => ({})), // none before 1.20.5
      fetchJson(summary("data/recipe")),
      fetchJson(summary("data/tag/item")),
    ]);

  const data = {
    id,
    dataVersion: meta.data_version,
    dataPackVersion: meta.data_pack_version,
    dataPackVersionMinor: meta.data_pack_version_minor ?? 0,
    // Resource packs carry a DIFFERENT pack_format from datapacks (e.g. 1.21.4
    // data 61 / resource 46). Fall back to the data format if the summary omits
    // it, so an older/odd version never breaks the build.
    resourcePackVersion: meta.resource_pack_version ?? meta.data_pack_version,
    resourcePackVersionMinor: meta.resource_pack_version_minor ?? 0,
    registries,
    commands: normalizeTree(commands),
    itemUses: itemUses(registries, components, recipes, itemTags),
  };

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(dataFile(id), JSON.stringify(data));
  return dataFile(id);
}

const bare = (id) => id.replace(/^minecraft:/, "");

/**
 * What vanilla does with each item: `place` (it's also a block id), `eat` (consumable by
 * default) and `craft` (an ingredient of any recipe, tags expanded). Lists of bare ids.
 */
function itemUses(registries, components, recipes, itemTags) {
  // ponytail: items placing a block of another name (seeds, redstone, string) aren't in `place`.
  const blocks = new Set(registries.block);
  const place = registries.item.filter((i) => blocks.has(i) && i !== "air");
  const eat = Object.entries(components)
    .filter(([, c]) => "minecraft:consumable" in c)
    .map(([i]) => bare(i));
  const tagItems = (name, seen = new Set()) => {
    if (seen.has(name)) return [];
    seen.add(name);
    return (itemTags[name]?.values ?? []).flatMap((v) => {
      const ref = typeof v === "string" ? v : v.id;
      return ref.startsWith("#")
        ? tagItems(bare(ref.slice(1)), seen)
        : [bare(ref)];
    });
  };
  const craft = new Set();
  // Ingredients are ids, `#tags`, `{item}`/`{tag}` objects (before 1.21.2) or lists of them.
  const ingredient = (x) => {
    if (typeof x === "string")
      for (const i of x.startsWith("#")
        ? tagItems(bare(x.slice(1)))
        : [bare(x)])
        craft.add(i);
    else if (Array.isArray(x)) x.forEach(ingredient);
    else if (x && typeof x === "object") {
      if (x.item) ingredient(x.item);
      if (x.tag) ingredient(`#${x.tag}`);
    }
  };
  for (const r of Object.values(recipes)) {
    for (const field of [
      "ingredient",
      "ingredients",
      "template",
      "base",
      "addition",
    ])
      ingredient(r[field]);
    Object.values(r.key ?? {}).forEach(ingredient);
  }
  return { place, eat, craft: [...craft].sort() };
}

async function sync(force) {
  for (const id of readManifest()) {
    const present =
      fs.existsSync(dataFile(id)) &&
      "itemUses" in JSON.parse(fs.readFileSync(dataFile(id), "utf-8"));
    if (!force && present) {
      console.error(`skip ${id} (data present)`);
      continue;
    }
    console.error(`fetch ${id} ...`);
    await fetchVersion(id);
    console.error(`  wrote ${dataFile(id)}`);
  }
  const newest = writeIds();
  if (newest) await writeBlockStates(newest);
  writeProfiles();
}

/**
 * Emit `src/versions/profiles.ts`: one eager, disk-backed `VersionProfile`
 * const per supported version. One generated file rather than one module per
 * version - they were five identical one-liners.
 */
function writeProfiles() {
  const lines = readManifest()
    .map(sanitize)
    .map((base) => `export const v${base} = loadProfile("${base}.json");`);
  fs.writeFileSync(
    path.join("src", "versions", "profiles.ts"),
    `// GENERATED by scripts/versions.mjs -- do not edit by hand.\n` +
      `// Source: misode/mcmeta; each profile's data lives in ./data/<version>.json.\n` +
      `import { loadProfile } from "./load";\n\n` +
      lines.join("\n") +
      "\n",
  );
}

/**
 * Emit `src/versions/data/ids.ts`: one `<X>_IDS` const per concept registry
 * (see scripts/concept-registries.mjs), mapping a SCREAMING_SNAKE member key to
 * its full `minecraft:` id - e.g. `BLOCK_IDS.GRASS_BLOCK = "minecraft:grass_block"`.
 * The value layer wraps each id in its concept type to give typed member
 * accessors (`Block.GRASS_BLOCK`, `Enchantment.SHARPNESS`).
 *
 * The union of every supported version, so an id a newer version removed keeps its member;
 * per-version correctness stays the job of the runtime registry validation in handlers.
 * This file imports nothing (pure data), so the value layer can depend on it
 * without an import cycle. Gitignored like the data JSON; regenerated on `sync`.
 */
function writeIds() {
  const present = readManifest()
    .map(sanitize)
    .filter((base) => fs.existsSync(path.join(DATA_DIR, `${base}.json`)))
    .map((base) =>
      JSON.parse(fs.readFileSync(path.join(DATA_DIR, `${base}.json`), "utf-8")),
    );
  if (present.length === 0) return undefined;

  const newest = present.reduce((a, b) =>
    b.dataVersion > a.dataVersion ? b : a,
  );

  // Every supported version's ids for `key`.
  const union = (key) =>
    new Set(present.flatMap((p) => p.registries[key] ?? []));

  // A `{ MEMBER_KEY: "minecraft:id" }` const body from a list of bare ids.
  // Dedupe member keys (distinct ids can't collide, but guard anyway).
  const constBody = (ids) => {
    const seen = new Set();
    const entries = [...ids]
      .sort()
      .map((id) => {
        let key = memberKey(`minecraft:${id}`);
        while (seen.has(key)) key += "_";
        seen.add(key);
        return `  ${key}: "minecraft:${id}",`;
      })
      .join("\n");
    return entries ? `\n${entries}\n` : "";
  };

  // Ids the game accepts that no registry lists: `minecraft:empty` is the built-in empty
  // loot table.
  const BUILT_IN = { loot_table: ["empty"] };
  const blocks = [];
  for (const registry of CONCEPT_REGISTRIES) {
    const regKey = registry.replace(/^minecraft:/, "");
    const body = constBody([...(BUILT_IN[regKey] ?? []), ...union(regKey)]);
    blocks.push(`export const ${idsConstName(registry)} = {${body}} as const;`);
  }
  // Tag namespaces (`BLOCK_TAGS.AIR = "minecraft:air"`), from the same summary's
  // `tag/<registry>` lists. Values carry no leading `#` (like the id maps) - the
  // value layer's `Block.tag(...)` adds it.
  for (const registry of CONCEPT_TAG_REGISTRIES) {
    const body = constBody(union(registry));
    blocks.push(
      `export const ${tagsConstName(registry)} = {${body}} as const;`,
    );
  }

  // The first supported version holding each id the oldest one lacks, for "isn't supported
  // until X" errors. Only registries helix writes ids from (concepts, tags, `*_type`), since
  // assets, recipes and the like would make this huge.
  const checked = new Set(
    CONCEPT_REGISTRIES.map((r) => r.replace(/^minecraft:/, "")),
  );
  const byAge = [...present].sort((a, b) => a.dataVersion - b.dataVersion);
  const since = {};
  for (const key of new Set(byAge.flatMap((p) => Object.keys(p.registries)))) {
    if (!(checked.has(key) || key.startsWith("tag/") || key.endsWith("_type")))
      continue;
    const oldest = new Set(byAge[0].registries[key] ?? []);
    for (const p of byAge.slice(1)) {
      for (const id of p.registries[key] ?? []) {
        if (oldest.has(id) || since[key]?.[id]) continue;
        (since[key] ??= {})[id] = p.id;
      }
    }
  }
  // The same for command literal paths (`execute if items`, arguments skipped), up to 4 deep.
  const literalPaths = (tree) => {
    const out = new Set();
    const walk = (node, path) => {
      for (const [name, child] of Object.entries(node.children ?? {})) {
        const next = child.type === "literal" ? [...path, name] : path;
        if (next.length > 4) continue;
        if (child.type === "literal") out.add(next.join(" "));
        walk(child, next);
      }
    };
    walk(tree, []);
    return out;
  };
  const oldestCommands = literalPaths(byAge[0].commands);
  const commandSince = {};
  for (const p of byAge.slice(1)) {
    for (const key of literalPaths(p.commands)) {
      if (!oldestCommands.has(key) && !commandSince[key])
        commandSince[key] = p.id;
    }
  }
  blocks.push(
    `/** First supported version with each command literal path the oldest one lacks. */\n` +
      `export const COMMAND_SINCE: Record<string, string> = ${JSON.stringify(commandSince)};`,
  );
  blocks.push(
    `/** First supported version with each id the oldest supported version lacks, by mcmeta registry. */\n` +
      `export const ID_SINCE: Record<string, Record<string, string>> = ${JSON.stringify(since)};`,
  );

  const out = path.join(GEN_DIR, "ids.ts");
  fs.mkdirSync(GEN_DIR, { recursive: true });
  fs.writeFileSync(
    out,
    `// GENERATED by scripts/versions.mjs -- do not edit by hand.\n` +
      `// Minecraft ids + tags (all supported versions), keyed for typed member accessors:\n` +
      `//   Block.GRASS_BLOCK   Item.DIAMOND   Enchantment.SHARPNESS   Block.tag(BLOCK_TAGS.AIR)\n` +
      `// Pure data (no imports) so the value layer can wrap these without a cycle.\n` +
      `// Mojang-derived data: gitignored, regenerated at build, not committed.\n\n` +
      blocks.join("\n\n") +
      "\n",
  );
  console.error(`  wrote ${out} (ids from all versions)`);
  return newest.id;
}

async function add(id) {
  console.error(`fetch ${id} ...`);
  await fetchVersion(id);
  console.error(`  wrote ${dataFile(id)}`);

  const ids = readManifest();
  if (!ids.includes(id)) {
    ids.push(id);
    fs.writeFileSync(MANIFEST, JSON.stringify(ids, null, 2) + "\n");
    console.error(`  added "${id}" to ${MANIFEST}`);
  }

  await writeBlockStates(writeIds());
  writeProfiles();
  console.error(`  wrote src/versions/profiles.ts (v${sanitize(id)})`);
}

const args = process.argv.slice(2);
const force = args.includes("--force");
const cmd = args.find((a) => !a.startsWith("--")) ?? "sync";

const run =
  cmd === "add"
    ? add(args[args.indexOf("add") + 1])
    : cmd === "sync"
      ? sync(force)
      : Promise.reject(new Error(`Unknown command "${cmd}"`));

run.catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});

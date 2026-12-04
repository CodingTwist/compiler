/**
 * Generate `src/core/values/entities.generated.ts` - one typed NBT concept per entity in
 * the game - from SpyglassMC/vanilla-mcdoc's `java/world/entity/**.mcdoc`.
 *
 * mcdoc is the same source the hand-written schemas were transcribed from; at ~700 fields
 * across 120-odd entities, transcribing stopped being cheaper than parsing. The dialect
 * used by these files is small: `dispatch minecraft:entity[ids] to struct X { ... }`,
 * `struct X { ...Parent, Key?: type }`, and `#[since=]`/`#[until=]` gates. Everything it
 * does not model (enums, unions, nested structs) degrades to a raw `NbtInput` field, which
 * is exactly what the author would have written by hand anyway.
 *
 *   node scripts/gen-entity-nbt.mjs
 *
 * The output is committed, so a normal build needs no network.
 */
import fs from "node:fs";
import path from "node:path";
import {
  fetchDataVersions,
  updateGateTable,
  ensureMcdoc,
  walk,
  matchBracket,
  parseBody,
  bare,
  gatesOf,
  mergeGates,
  idList,
  camel,
} from "./mcdoc.mjs";
import { conceptFor, conceptImports } from "./nbt-concepts.mjs";

const OUT = path.join("src", "core", "values", "entities.generated.ts");

// Structs whose generated names are the ones the hand-written schemas already used, so
// consumers keep `ENTITY`/`MobFields`/... across this change.
const ALIASES = {
  EntityBase: "Entity",
  LivingEntity: "Living",
  MobBase: "Mob",
  // `Attribute` is taken by the registry concept (`Attribute.MAX_HEALTH`); this struct
  // is one *entry* of an entity's attribute list.
  Attribute: "AttributeInstance",
};
// Entity ids whose PascalCase name would collide with an existing helix value export.
const FACTORY_RENAMES = {
  "minecraft:item": "ItemEntity",
  "minecraft:player": "PlayerEntity",
};
// Structs that get an id-less factory too: the three bases (any entity can be summoned
// with them) plus the shared compounds a `data merge` writes on their own (a display's
// transform tween is a partial Display, not a whole entity).
const BASE_FACTORIES = [
  "Entity",
  "Living",
  "Mob",
  "DisplayBase",
  "ProjectileBase",
  "DecomposedTransformation",
  // A mob's `attributes`/`active_effects` are lists of these compounds, so they are
  // written on their own rather than as a whole entity.
  "AttributeInstance",
];
// Entities mcdoc dispatches nothing for - they carry only their base's fields, but they
// are still summonable, so they still get a factory.
const EXTRA_DISPATCH = {
  EntityBase: ["fishing_bobber", "lightning_bolt"],
  ProjectileBase: ["wind_charge"],
};

/** Every `struct X {}` and `dispatch minecraft:entity[...] to ...` in the tree. */
function parseFile(text) {
  const structs = [];
  const re =
    /(?:dispatch\s+minecraft:entity\[([^\]]*)\]\s+to\s+)?struct\s+([A-Za-z_]\w*)\s*\{/g;
  let m;
  while ((m = re.exec(text))) {
    const open = text.indexOf("{", m.index + m[0].length - 1);
    const close = matchBracket(text, open);
    structs.push({
      name: m[2],
      ids: idList(m[1]),
      entries: parseBody(text.slice(open + 1, close)),
    });
    re.lastIndex = close;
  }
  // The other dispatch form: ids onto a struct declared elsewhere (`... to MobBase`), which
  // is how the 40-odd entities with no NBT of their own - blaze, spider, every boat - are
  // spelled. No entry list, just more ids for a struct another file defines.
  const ref =
    /dispatch\s+minecraft:entity\[([^\]]*)\]\s+to\s+(?!struct\b)([A-Za-z_]\w*)/g;
  while ((m = ref.exec(text)))
    structs.push({ name: m[2], ids: idList(m[1]), entries: [] });
  // `type X = ( #[canonical] Y | ... )`: a field typed `X` is written as its canonical form.
  const alias = /type\s+([A-Za-z_]\w*)\s*=\s*\(/g;
  while ((m = alias.exec(text))) {
    const open = m.index + m[0].length - 1;
    const body = text.slice(open + 1, matchBracket(text, open));
    const canon = /#\[canonical\]\s*(struct\s+([A-Za-z_]\w*)|[^|]+)/.exec(body);
    if (canon) CANONICAL.set(m[1], canon[2] ?? canon[1].trim());
  }
  return structs;
}

/** Union alias name -> the type its `#[canonical]` member is written as. */
const CANONICAL = new Map();

// --- mcdoc type -> encoder ----------------------------------------------------------

/**
 * Fields whose mcdoc type is an opaque struct but which helix already has a value class
 * for - the author states the concept, not its NBT shape.
 */
const OVERRIDES = {
  blockState: { enc: "asBlockState", ts: "BlockValue" },
  displayState: { enc: "asBlockState", ts: "BlockValue" },
  // Every entity `Items` list is a slotted container (chest boats and minecarts, llamas).
  items: { enc: "asItems", ts: "SlottedItems" },
  // mcdoc spells this as a slot-keyed map, which the parser leaves opaque.
  equipment: { enc: "asEquipment", ts: "EquipmentInput" },
};

/** `{ enc, ts }`: the `field({ encode })` argument and the author-facing TS type. */
function encoderFor(type, key) {
  const t = type
    .replace(/#\[[^\]]*\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const uuid = /#\[uuid\]/.test(type);
  // A registry-backed id: state the concept, let it render its own id.
  const concept = conceptFor(type, t, key);
  if (concept) return concept;
  // A homogeneous list of scalars keeps its element type; anything richer is raw NBT.
  const list = /^\[\s*(?:#\[[^\]]*\]\s*)?(\w+)/.exec(t);
  if (list && /^(string|int|short|long|byte)$/.test(list[1]))
    return {
      enc: "asList",
      ts: `readonly ${list[1] === "string" ? "string" : "number"}[]`,
    };
  if (/^boolean$/.test(t)) return { enc: "asByte", ts: "boolean" };
  if (/^byte\b/.test(t)) return { enc: "Byte", ts: "number" };
  if (/^short\b/.test(t)) return { enc: "Short", ts: "number" };
  if (/^long\b/.test(t)) return { enc: "Long", ts: "number" };
  if (/^float\b/.test(t)) return { enc: "Float", ts: "number" };
  if (/^double\b/.test(t)) return { enc: "Double", ts: "number" };
  if (/^int\b(?!\[)/.test(t)) return { enc: undefined, ts: "number" };
  if (/^string\b/.test(t)) return { enc: undefined, ts: "string" };
  if (/^int\[\]/.test(t))
    return { enc: "IntArray", ts: "readonly number[]", uuid };
  if (/^\[double\]/.test(t))
    return { enc: "asDoubles", ts: "readonly number[]" };
  if (/^\[float\]/.test(t)) return { enc: "asFloats", ts: "readonly number[]" };
  if (/^\[/.test(t)) return { enc: "asList", ts: "readonly NbtInput[]" };
  if (/text_component|\bText\b/.test(t) && /string/.test(t))
    return { enc: "asText", ts: "TextComponent" };
  return { enc: undefined, ts: "NbtInput" };
}

const pascal = (id) =>
  id
    .replace(/^minecraft:/, "")
    .replace(/(^|_)(\w)/g, (_, __, c) => c.toUpperCase());

const structConst = (name) =>
  name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toUpperCase();

// --- emit ---------------------------------------------------------------------------

function fieldSource(f) {
  const { enc } = f;
  const key = JSON.stringify(f.key);
  const parts = [`key: ${key}`];
  if (enc) parts.push(`encode: ${enc}`);
  if (f.since) parts.push(`since: ${JSON.stringify(f.since)}`);
  if (f.until) parts.push(`until: ${JSON.stringify(f.until)}`);
  return `field({ ${parts.join(", ")} })`;
}

/** A key renamed at a version: both spellings live, and the IR picks one per version. */
function renameSource(older, newer) {
  const parts = [`key: ${JSON.stringify(newer.key)}`];
  if (newer.enc) parts.push(`encode: ${newer.enc}`);
  const was = [
    `key: ${JSON.stringify(older.key)}`,
    `until: ${JSON.stringify(newer.since)}`,
  ];
  if (older.enc !== newer.enc) {
    // Without its own encoder the older key would fall back to the newer one's.
    if (!older.enc)
      throw new Error(
        `rename ${older.key} -> ${newer.key}: unencoded older key`,
      );
    was.push(`encode: ${older.enc}`);
  }
  parts.push(`was: { ${was.join(", ")} }`);
  return `field({ ${parts.join(", ")} })`;
}

function main(structs, dataVersions) {
  const byName = new Map();
  for (const s of structs) {
    const prior = byName.get(s.name);
    if (prior) prior.ids.push(...s.ids);
    else byName.set(s.name, { ...s, ids: [...s.ids] });
  }
  for (const [name, ids] of Object.entries(EXTRA_DISPATCH))
    byName.get(name)?.ids.push(...ids);

  const gateVersions = new Set();
  const resolved = new Map();

  /** A struct's own fields, with renamed pairs merged; parents stay a TS `extends`. */
  const own = (s) => {
    const fields = [];
    for (const e of s.entries) {
      // `[EquipmentSlot]: ItemStack` is a *map*, not a field - the whole struct is one
      // opaque compound, which is how anything referencing it is already typed.
      if (e.kind !== "field" || e.key.startsWith("[")) continue;
      const name = camel(e.key);
      const canon = CANONICAL.get(bare(e.type.replace(/#\[[^\]]*\]/g, " ").trim()));
      if (canon) e.type = canon;
      const { enc, ts, uuid } = OVERRIDES[name] ?? encoderFor(e.type, e.key);
      if (e.since) gateVersions.add(e.since);
      if (e.until) gateVersions.add(e.until);
      fields.push({ ...e, name, enc, ts, uuid });
    }
    // `FallDistance` (until 1.21.5) + `fall_distance` (since 1.21.5) are one concept, as
    // long as the author still states it the same way - a float becoming a double is a
    // rename, a compound becoming an int array is a different field wearing the same name.
    const scalar = (ts) => ["number", "boolean", "string"].includes(ts);
    const out = [];
    for (const f of fields) {
      const prior = out.find((o) => o.name === f.name);
      if (!prior) {
        out.push(f);
        continue;
      }
      if (
        prior.until &&
        f.since &&
        (prior.ts === f.ts || (scalar(prior.ts) && scalar(f.ts)))
      ) {
        prior.rename = f;
        prior.ts = f.ts;
      } else {
        // Keep the modern shape; the legacy one is unreachable through this field. Its gate
        // replaces the legacy one's, or the field would be gated on both ends.
        Object.assign(prior, f, { since: f.since, until: f.until, legacy: prior.key });
      }
    }
    return out;
  };

  const parents = (s) =>
    s.entries
      .filter((e) => e.kind === "spread" && byName.has(e.name))
      .map((e) => e.name);

  const tsName = (n) => ALIASES[n] ?? n;
  for (const s of byName.values()) resolved.set(s.name, own(s));

  // A field whose type is a curated struct of its own (a villager's `VillagerData`) stays
  // typed one level down instead of degrading to a raw blob.
  const nestTarget = (f) => {
    const t = f.type.replace(/#\[[^\]]*\]/g, " ").trim();
    const target = byName.get(bare(t));
    return target && /^[\w:]+$/.test(t) && resolved.get(target.name)?.length
      ? target.name
      : null;
  };
  for (const s of byName.values())
    for (const f of resolved.get(s.name)) {
      const target = f.rename ? null : nestTarget(f);
      if (target) f.nest = target;
    }

  // Topological order: a struct's schema spreads its parents' and nests its targets'. A
  // nesting that would close a cycle falls back to raw NBT - `const` has no forward refs.
  const order = [];
  const seen = new Set();
  const visit = (name, stack = new Set()) => {
    if (seen.has(name)) return;
    const s = byName.get(name);
    if (!s) return;
    stack.add(name);
    for (const p of parents(s)) visit(p, stack);
    for (const f of resolved.get(name)) {
      if (!f.nest) continue;
      if (stack.has(f.nest)) delete f.nest;
      else visit(f.nest, stack);
    }
    stack.delete(name);
    seen.add(name);
    order.push(s);
    for (const f of resolved.get(name)) {
      if (!f.nest) continue;
      f.ts = `${tsName(f.nest)}Fields`;
      f.enc = `nested(${structConst(tsName(f.nest))})`;
    }
  };
  for (const s of byName.keys()) visit(s);
  const chunks = [];
  const factories = [];
  const names = new Map();

  for (const s of order) {
    const name = tsName(s.name);
    const fields = resolved.get(s.name);
    // A child that restates an inherited field with a different type (the player's
    // `CustomName`) has to hide the parent's, or the interfaces don't line up.
    const inherited = (name, acc = new Map()) => {
      const p = byName.get(name);
      if (!p) return acc;
      for (const q of parents(p)) inherited(q, acc);
      for (const f of resolved.get(name) ?? []) acc.set(f.name, f.ts);
      return acc;
    };
    const ext = parents(s).map((p) => {
      const clash = fields.filter((f) => {
        const ts = inherited(p).get(f.name);
        return ts !== undefined && ts !== f.ts;
      });
      const iface = `${tsName(p)}Fields`;
      return clash.length
        ? `Omit<${iface}, ${clash.map((f) => JSON.stringify(f.name)).join(" | ")}>`
        : iface;
    });
    const doc = s.ids.length
      ? `/** \`${s.ids.map((i) => `minecraft:${i}`).join("`, `")}\` */`
      : "";

    const iface = [
      doc,
      `export interface ${name}Fields${ext.length ? ` extends ${ext.join(", ")}` : ""} {`,
      ...fields.flatMap((f) => [
        ...(f.docs?.length ? [`  /** ${f.docs.join(" ")} */`] : []),
        `  ${f.name}?: ${f.ts};`,
      ]),
      "}",
    ]
      .filter(Boolean)
      .join("\n");

    // A child gated `until V` over an inherited `since V` of the same key (the marker's
    // `data`, which moved up to every entity) is the same field throughout: drop the gate,
    // or the child's entry would hide the parent's from V on.
    const inheritedFields = (name, acc = new Map()) => {
      const p = byName.get(name);
      if (!p) return acc;
      for (const q of parents(p)) inheritedFields(q, acc);
      for (const f of resolved.get(name) ?? []) acc.set(f.name, f);
      return acc;
    };
    const parentFields = new Map(
      parents(s).flatMap((p) => [...inheritedFields(p)]),
    );
    const ungated = (f) => {
      const p = parentFields.get(f.name);
      if (!p || p.key !== f.key || p.ts !== f.ts || f.rename) return f;
      if (f.until && p.since === f.until) return { ...f, until: undefined };
      if (f.since && p.until === f.since) return { ...f, since: undefined };
      return f;
    };
    const schema = [
      `/** @internal */\nexport const ${structConst(name)}: EntityNbtSchema<${name}Fields> = {`,
      ...parents(s).map((p) => `  ...${structConst(tsName(p))},`),
      ...fields
        .map(ungated)
        .map(
          (f) =>
            `  ${f.name}: ${f.rename ? renameSource(f, f.rename) : fieldSource(f)},`,
        ),
      "};",
    ].join("\n");

    chunks.push(`${iface}\n\n${schema}`);

    for (const id of s.ids) {
      const full = `minecraft:${id}`;
      const fname = FACTORY_RENAMES[full] ?? pascal(id);
      names.set(full, fname);
      factories.push(
        `/** \`${full}\` */\nexport const ${fname} = defineEntityNbt<${name}Fields>(` +
          `${structConst(name)}, ${JSON.stringify(full)});`,
      );
    }
  }

  for (const b of BASE_FACTORIES)
    factories.push(
      `/** Id-less: the fields of \`${b}\` as a standalone compound - state the entity type explicitly. */\n` +
        `export const ${b} = defineEntityNbt<${b}Fields>(${structConst(b)});`,
    );

  const header = `// GENERATED by scripts/gen-entity-nbt.mjs from SpyglassMC/vanilla-mcdoc.
// Do not edit by hand - re-run \`npm run gen:entity-nbt\`.
import {
  asByte,
  asDoubles,
  asEquipment,
  asFloats,
  asList,
  asText,
  asBlockState,
  defineEntityNbt,
  field,
  nested,
  type EntityNbtSchema,
  type EquipmentInput,
} from "./entity-nbt";
import { Byte, Double, Float, IntArray, Long, Short, type NbtInput } from "./nbt";
import type { BlockValue } from "./block";
import { asItems, type SlottedItems } from "./block-entity-nbt/fields";
import type { TextComponent } from "./item/state";
${conceptImports()}`;

  // What the raw-NBT warning names when it knows the entity id.
  const map =
    `/** The factory curating each entity, for the raw-NBT warning.\n * @internal\n */\n` +
    `export const ENTITY_FACTORY_NAMES: Readonly<Record<string, string>> = {\n` +
    [...names]
      .map(([id, n]) => `  ${JSON.stringify(id)}: ${JSON.stringify(n)},`)
      .join("\n") +
    `\n};`;

  fs.writeFileSync(
    OUT,
    `${header}\n${chunks.join("\n\n")}\n\n${factories.join("\n\n")}\n\n${map}\n`,
  );

  updateGateTable(gateVersions, dataVersions);

  const ids = order.flatMap((s) => s.ids).length;
  console.log(`  wrote ${OUT} (${order.length} schemas, ${ids} entities)`);
}

const root = await ensureMcdoc();
const files = walk(path.join(root, "java", "world", "entity"));
const structs = files.flatMap((f) => parseFile(fs.readFileSync(f, "utf-8")));
main(structs, await fetchDataVersions());

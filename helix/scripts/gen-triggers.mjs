/**
 * Generate `src/core/values/advancement/triggers.generated.ts` - every vanilla advancement
 * trigger with typed conditions - from vanilla-mcdoc's `java/data/advancement/trigger.mcdoc`.
 *
 *   node scripts/gen-triggers.mjs
 *
 * The output is committed, so a normal build needs no network. An mcdoc field type with no
 * entry in `kindOf` throws, so a new shape is never silently left untyped.
 */
import fs from "node:fs";
import path from "node:path";
import {
  camel,
  ensureMcdoc,
  fetchDataVersions,
  gatesOf,
  matchBracket,
  mergeGates,
  parseBody,
  trim,
  updateGateTable,
} from "./mcdoc.mjs";
import { conceptFor, conceptImports } from "./nbt-concepts.mjs";

const OUT = path.join(
  "src",
  "core",
  "values",
  "advancement",
  "triggers.generated.ts",
);

// --- parse -------------------------------------------------------------------------

/** Top-level `|` arms of a parenthesized union body, each with its gates. */
function arms(inner) {
  const out = [];
  let i = 0;
  while (i < inner.length) {
    if (/[\s|]/.test(inner[i])) {
      i++;
      continue;
    }
    const attrs = [];
    while (inner.startsWith("#[", i)) {
      const end = matchBracket(inner, i + 1);
      attrs.push(inner.slice(i + 2, end));
      i = end + 1;
      while (/\s/.test(inner[i])) i++;
    }
    let j = i;
    for (let depth = 0; j < inner.length; j++) {
      const ch = inner[j];
      if ("{[(".includes(ch)) depth++;
      else if ("}])".includes(ch)) depth--;
      else if (ch === "|" && depth === 0) break;
    }
    const body = inner.slice(i, j).trim();
    i = j + 1;
    if (body)
      out.push({
        gates: gatesOf(attrs),
        deprecated: attrs.some((a) => a.startsWith("deprecated")),
        body,
      });
  }
  return out;
}

/** The arm still current on the newest version: no `until`, preferring a `since`. */
const currentArm = (inner) => {
  const live = arms(inner).filter((a) => !a.gates.until && !a.deprecated);
  return (live.find((a) => a.gates.since) ?? live[0]).body;
};

function parse(text) {
  const structs = new Map();
  for (const m of text.matchAll(/^struct\s+(\w+)\s*\{/gm)) {
    const open = m.index + m[0].length - 1;
    structs.set(
      m[1],
      parseBody(text.slice(open + 1, matchBracket(text, open))),
    );
  }
  // `type X = AllOptional<...>` / `ParitalRequired<...>` (sic): the trigger condition types.
  const types = new Map();
  for (const m of text.matchAll(
    /^type\s+(\w+)\s*=\s*(AllOptional|ParitalRequired)<\s*/gm,
  )) {
    const at = m.index + m[0].length;
    let body;
    if (text.startsWith("struct", at)) {
      const open = text.indexOf("{", at);
      body = text.slice(open + 1, matchBracket(text, open));
    } else if (text[at] === "(") {
      body = currentArm(text.slice(at + 1, matchBracket(text, at)));
    } else body = /^\w+/.exec(text.slice(at))[0];
    types.set(m[1], body);
  }
  // Dispatches, with the `#[...]` and `///` lines directly above each one.
  const dispatches = [];
  const lines = text.split("\n");
  lines.forEach((line, n) => {
    const m = /^dispatch minecraft:trigger\[([^\]]+)\] to (\w+)/.exec(line);
    if (!m) return;
    const attrs = [];
    const docs = [];
    for (let k = n - 1; k >= 0; k--) {
      const l = lines[k].trim();
      if (l.startsWith("#[")) attrs.push(l.slice(2, -1));
      else if (l.startsWith("///")) docs.unshift(l.slice(3).trim());
      else if (!l.startsWith("//")) break;
    }
    for (const id of m[1].split(",").map((s) => s.trim()))
      dispatches.push({ id, type: m[2], gates: gatesOf(attrs), docs });
  });
  return { structs, types, dispatches };
}

/** A condition type's body as field entries: an inline struct, or a named struct. */
function entriesOf(body, structs) {
  const t = body.trim();
  if (/^\w+$/.test(t)) return structs.get(t) ?? [];
  if (t.startsWith("struct")) {
    const open = t.indexOf("{");
    return parseBody(t.slice(open + 1, matchBracket(t, open)));
  }
  return parseBody(t);
}

/** Fields with spreads expanded, gates merged down from each spread. */
function flatten(entries, structs, outer = {}) {
  return entries.flatMap((e) => {
    const g = mergeGates(outer, e);
    if (e.kind === "spread")
      return flatten(structs.get(e.name) ?? [], structs, g);
    return [{ ...e, since: g.since, until: g.until }];
  });
}

// --- mcdoc type -> kind ------------------------------------------------------------

const LIST_REFS = {
  BlockListRef: "block",
  RecipeListRef: "recipe",
  LootTableListRef: "loot_table",
};

/** `{ kind, ts, list?, keys? }`: how the IR lowers the field, and its author-facing type. */
function kindOf(type, key) {
  const t = type.replace(/\s+/g, " ").trim();
  const plain = t
    .replace(/#\[[^\]]*\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const id = (registry, list) => {
    const c = conceptFor(`#[id="${registry}"] string`, "string", key)?.ts;
    const ts = c
      ? list
        ? `IdList<${c}>`
        : `string | ${c}`
      : list
        ? "IdList"
        : "string";
    return { kind: "id", ts, ...(list && { list: true }) };
  };
  if (plain === "AdvancementEntityPredicate")
    return { kind: "entity", ts: "EntityPredicateSpec | Predicate" };
  if (plain === "[AdvancementEntityPredicate]")
    return {
      kind: "entities",
      ts: "readonly (EntityPredicateSpec | Predicate)[]",
    };
  if (plain === "AdvancementLocationPredicate")
    return { kind: "location", ts: "LocationSpec | Predicate" };
  if (plain === "LocationPredicate")
    return { kind: "position", ts: "LocationSpec" };
  if (plain === "ItemPredicate") return { kind: "item", ts: "ItemLike" };
  if (/^\[ItemPredicate\]/.test(plain))
    return { kind: "items", ts: "readonly ItemLike[]" };
  if (/^MinMaxBounds<\w+>$/.test(plain)) return { kind: "bound", ts: "Bound" };
  if (plain === "DistancePredicate")
    return { kind: "distance", ts: "DistanceSpec" };
  if (plain === "EntityEffectsPredicate")
    return { kind: "effects", ts: "readonly EffectSpec[]" };
  if (plain === "DamagePredicate") return { kind: "damage", ts: "DamageSpec" };
  if (plain === "DamageSourcePredicate")
    return { kind: "damageSource", ts: "DamageSourceSpec" };
  if (/^int\b/.test(plain)) return { kind: "int", ts: "number" };
  if (/PotionsPredicate/.test(plain))
    return {
      kind: "potion",
      ts: `IdList<${conceptFor('#[id="potion"] string', "string", key).ts}>`,
    };
  if (LIST_REFS[plain]) return id(LIST_REFS[plain], true);
  const reg = /#\[id="([^"]+)"\]\s*string$/.exec(t);
  if (reg) return id(reg[1], false);
  // An inline struct of bounds, like `inventory_changed`'s `slots`.
  if (plain.startsWith("struct")) {
    const open = type.indexOf("{");
    const inner = parseBody(type.slice(open + 1, matchBracket(type, open)));
    if (
      inner.every(
        (f) => f.kind === "field" && /^MinMaxBounds</.test(f.type.trim()),
      )
    ) {
      const keys = inner.map((f) => f.key);
      const ts = inner
        .map(
          (f) => `${docBlock(f.docs, "      ")}      ${camel(f.key)}?: Bound;`,
        )
        .join("\n");
      return { kind: "bounds", ts: `{\n${ts}\n    }`, keys };
    }
  }
  throw new Error(
    `gen-triggers: no kind for \`${key}: ${t}\`; add one to kindOf`,
  );
}

// --- build -------------------------------------------------------------------------

/** One trigger's fields, with renames merged and the block + state pair folded into one. */
function fieldsOf(raw) {
  const fields = [];
  const states = raw.find(
    (f) => f.key === "state" && /block_states/.test(f.type),
  );
  for (const f of raw) {
    if (f === states) continue;
    const g = trim(f);
    if (!g) continue;
    const isBlock = /#\[id="block"\]\s*string$|^BlockListRef$/.test(
      f.type.trim(),
    );
    const k = isBlock
      ? { kind: "block", ts: "BlockValue" }
      : kindOf(f.type, f.key);
    if (isBlock && /ListRef/.test(f.type)) k.list = true;
    const field = {
      name: camel(f.key),
      key: f.key,
      required: !f.optional,
      docs: f.docs,
      ...k,
      ...g,
    };
    if (isBlock && states) {
      field.name = "block";
      const sg = trim(states);
      if (sg?.since) field.stateSince = sg.since;
    }
    // A key renamed at a version (`recipe_id` until 26.3, `recipes` since): one field.
    const prior = fields.find(
      (p) => p.until && p.until === g.since && p.kind === field.kind,
    );
    if (prior) {
      Object.assign(prior, {
        name: field.name,
        key: field.key,
        was: { key: prior.key, until: prior.until },
        ts: field.ts,
        list: field.list,
        docs: field.docs.length ? field.docs : prior.docs,
      });
      delete prior.until;
      continue;
    }
    fields.push(field);
  }
  return fields;
}

const docBlock = (docs, indent) =>
  docs.length
    ? `${indent}/** ${docs
        .join(" ")
        .replace(/\s*\\\s*/g, " ")
        .replace(/\*\//g, "* /")} */\n`
    : "";

function main({ structs, types, dispatches }, dataVersions) {
  const gateVersions = new Set();
  const note = (g) => {
    for (const v of [g.since, g.until, g.was?.until, g.stateSince])
      if (v) gateVersions.add(v);
  };
  const triggers = [];
  for (const d of dispatches) {
    const g = trim(d.gates);
    if (!g) continue;
    const body = types.get(d.type);
    if (body === undefined) throw new Error(`gen-triggers: no type ${d.type}`);
    const fields = fieldsOf(flatten(entriesOf(body, structs), structs));
    note(g);
    fields.forEach(note);
    triggers.push({ id: d.id, docs: d.docs, gate: g, fields });
  }
  triggers.sort((a, b) => a.id.localeCompare(b.id));

  const conds = triggers.map((t) => {
    const body = t.fields
      .map((f) => {
        const gate = [f.since && `${f.since}+`, f.until && `before ${f.until}`]
          .filter(Boolean)
          .join(", ");
        const docs = [...f.docs, ...(gate ? [`(${gate}.)`] : [])];
        return `${docBlock(docs, "    ")}    ${f.name}${f.required ? "" : "?"}: ${f.ts};`;
      })
      .join("\n");
    const gate = [
      t.gate.since && `${t.gate.since}+`,
      t.gate.until && `before ${t.gate.until}`,
    ]
      .filter(Boolean)
      .join(", ");
    const docs = [
      `\`minecraft:${t.id}\`${t.docs.length ? `: ${t.docs.join(" ")}` : "."}`,
      ...(gate ? [`(${gate}.)`] : []),
    ];
    return `${docBlock(docs, "  ")}  ${t.id}: {${body ? `\n${body}\n  ` : ""}};`;
  });

  const lit = (o) =>
    `{ ${Object.entries(o)
      .filter(([, x]) => x !== undefined && x !== false)
      .map(
        ([k, x]) =>
          `${k}: ${typeof x === "object" ? (Array.isArray(x) ? JSON.stringify(x) : lit(x)) : JSON.stringify(x)}`,
      )
      .join(", ")} }`;
  const schema = triggers.map((t) => {
    const fields = t.fields.map(
      (f) =>
        `      ${lit({ name: f.name, key: f.key, kind: f.kind, list: f.list, keys: f.keys, was: f.was, since: f.since, until: f.until, stateSince: f.stateSince })},`,
    );
    return `  ${t.id}: {${t.gate.since ? ` since: ${JSON.stringify(t.gate.since)},` : ""}${t.gate.until ? ` until: ${JSON.stringify(t.gate.until)},` : ""} fields: [${fields.length ? `\n${fields.join("\n")}\n    ` : ""}] },`;
  });

  const header =
    `// GENERATED by scripts/gen-triggers.mjs from vanilla-mcdoc's advancement/trigger.mcdoc. Do not edit.\n` +
    `import type { BlockValue } from "../block";\n` +
    `import type { ItemLike } from "../item/like";\n` +
    `import type { Predicate } from "../predicate/predicate";\n` +
    `import type { Bound, DamageSourceSpec, DamageSpec, DistanceSpec, EffectSpec, EntityPredicateSpec, IdList, LocationSpec } from "../predicate/types";\n` +
    conceptImports().replace(/from "\.\//g, 'from "../') +
    `import type { TriggerSchema } from "./schema";\n`;

  fs.writeFileSync(
    OUT,
    `${header}\n` +
      `/** Each vanilla advancement trigger's conditions, by trigger id. */\n` +
      `export interface TriggerConditions {\n${conds.join("\n")}\n}\n\n` +
      `/** How each trigger's conditions are written: JSON key, lowering kind and version gates. */\n` +
      `export const TRIGGERS: { readonly [K in keyof TriggerConditions]: TriggerSchema } = {\n${schema.join("\n")}\n};\n`,
  );
  console.log(`  wrote ${OUT} (${triggers.length} triggers)`);
  updateGateTable(gateVersions, dataVersions);
}

const root = await ensureMcdoc();
const text = fs.readFileSync(
  path.join(root, "java", "data", "advancement", "trigger.mcdoc"),
  "utf-8",
);
main(parse(text), await fetchDataVersions());

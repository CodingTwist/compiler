/**
 * Generate `src/core/values/schema/vanilla.generated.ts`: every vanilla loot function and loot
 * condition, typed, from vanilla-mcdoc (read through Spyglass).
 *
 *   node scripts/gen-schemas.mjs
 *
 * The output is committed, so a normal build needs no network. Where mcdoc reaches a type
 * helix already models (an item predicate, a text component, a condition), `DOMAINS` hands
 * it to that type instead of generating its own.
 */
import fs from "node:fs";
import path from "node:path";
import { fetchDataVersions, updateGateTable } from "./mcdoc.mjs";
import { loadSymbols } from "./mcdoc-symbols.mjs";
import { createCompiler, gatesOf } from "./mcdoc-ts.mjs";
import { conceptImports, conceptNames } from "./nbt-concepts.mjs";

const OUT = path.join(
  "src",
  "core",
  "values",
  "schema",
  "vanilla.generated.ts",
);

const D = (ts, k) => ({ ts, shape: { k } });
const P = "::java::data::advancement::predicate::";
/** mcdoc types helix already models, by path: the author type and the lowering kind. */
const DOMAINS = {
  "::java::util::text::Text": D("TextLike", "text"),
  [`${P}ItemPredicate`]: D("ItemLike", "itemPredicate"),
  [`${P}EntityPredicate`]: D("EntityPredicateSpec", "entity"),
  [`${P}LocationPredicate`]: D("LocationSpec", "location"),
  [`${P}DamageSourcePredicate`]: D("DamageSourceSpec", "damageSource"),
  [`${P}BlockPredicate`]: D("BlockValue", "block"),
  "::java::data::predicate::PredicateRef": D("Predicate", "condition"),
  "::java::data::loot::LootCondition": D("Predicate", "condition"),
  "::java::data::loot::condition::LootCondition": D("Predicate", "condition"),
  "::java::data::predicate::PredicateListRef": D(
    "readonly Predicate[]",
    "conditionList",
  ),
  "::java::data::item_modifier::ItemModifier": D(
    "LootFunction | readonly LootFunction[]",
    "modifier",
  ),
  "::java::data::loot::LootFunction": D("LootFunction", "function"),
  "::java::data::loot::function::LootFunction": D("LootFunction", "function"),
  "::java::data::loot::LootPoolEntry": D("LootEntry", "entry"),
  "::java::world::component::DataComponentPatch": D("ItemLike", "components"),
  "::java::world::component::CustomData": D("NbtInput", "snbt"),
  "::java::world::item::ItemStack": D("ItemLike", "stack"),
  // ponytail: dialog-only actions (dynamic/run_command, dynamic/custom, custom) are left out; add them with dialog inputs.
  "::java::data::dialog::action::ClickAction": D("ClickEvent", "click"),
  "::java::world::item::ItemStackTemplate": D("ItemLike", "stack"),
  // ponytail: entity and block-entity data go as SNBT strings; type them from entity-nbt.ts if wanted.
  "::java::world::entity::AnyEntity": D("NbtInput", "snbt"),
  "::java::world::block::BlockEntityData": D("NbtInput", "snbt"),
  "::java::world::component::item::BucketEntityData": D("NbtInput", "snbt"),
};

/** `...Conditions`: one `condition`, written as a `conditions` list before 26.3. */
const SPREADS = {
  "::java::data::loot::function::Conditions": [
    {
      name: "condition",
      key: "condition",
      o: true,
      s: { k: "conditions" },
      ts: "Predicate",
      docs: "Applies only when this passes.",
      was: { key: "conditions", until: "26.3" },
    },
  ],
};

/** Names helix's own imports take, so generated types never shadow them. */
const RESERVED = new Set([
  "ClickEvent",
  "TextLike",
  "ItemLike",
  "Predicate",
  "LootFunction",
  "LootEntry",
  "BlockValue",
  "NbtInput",
  "NbtPath",
  "Shape",
  "Field",
  "Schema",
]);

const ROOTS = [
  {
    registry: "minecraft:loot_function",
    args: "LootFunctionArgs",
    table: "LOOT_FUNCTIONS",
    what: "loot function",
  },
  {
    registry: "minecraft:loot_condition",
    args: "LootConditionArgs",
    table: "LOOT_CONDITIONS",
    what: "loot condition",
  },
  {
    registry: "minecraft:data_component",
    args: "ComponentValues",
    table: "COMPONENTS",
    what: "item component",
    value: true,
  },
  {
    registry: "minecraft:dialog",
    args: "DialogArgs",
    table: "DIALOGS",
    what: "dialog",
  },
];

/** Components only the game sets (mcdoc's `PersistentDataComponent` excludes them): no stack can hold one. */
function transientComponents(types) {
  const id = types[
    "::java::world::component::PersistentDataComponent"
  ]?.attributes?.find((a) => a.name === "id");
  return new Set(
    Object.values(id?.value?.values?.exclude?.values ?? {}).map(
      (x) => x.value.value,
    ),
  );
}

function main(symbols, dataVersions) {
  const c = createCompiler(symbols, {
    domains: DOMAINS,
    spreads: SPREADS,
    reserved: new Set([...RESERVED, ...conceptNames()]),
  });
  const lit = (x) => JSON.stringify(x);
  const sections = [];
  const transient = transientComponents(symbols.types);
  if (!transient.size)
    throw new Error(
      "gen-schemas: found no transient components; has PersistentDataComponent moved?",
    );
  for (const root of ROOTS) {
    const ifaces = [];
    const schemas = [];
    for (const [id, member] of Object.entries(
      symbols.dispatchers[root.registry],
    ).sort(([a], [b]) => a.localeCompare(b))) {
      if (id.startsWith("%") || (root.value && transient.has(id))) continue;
      const g = gatesOf(member);
      if (!g) continue;
      c.note(g);
      // A component's value can be any type; a function's or condition's arguments are a struct.
      const { ts, shape } = root.value
        ? c.compile(member, new Map())
        : c.compile(c.resolveStruct(member, new Map()).t, new Map());
      const gate = [g.since && `${g.since}+`, g.until && `before ${g.until}`]
        .filter(Boolean)
        .join(", ");
      ifaces.push(
        `  /** \`minecraft:${id}\`${gate ? ` (${gate}.)` : "."} */\n  ${JSON.stringify(id)}: ${ts};`,
      );
      schemas.push(`  ${JSON.stringify(id)}: ${lit({ ...g, s: shape })},`);
    }
    sections.push(
      `/** Each vanilla ${root.what}'s arguments, by id. */\n` +
        `export interface ${root.args} {\n${ifaces.join("\n")}\n}\n\n` +
        `/** How each ${root.what}'s arguments become JSON. */\n` +
        `export const ${root.table}: { readonly [K in keyof ${root.args}]: Schema } = {\n${schemas.join("\n")}\n};\n`,
    );
  }

  const named = [...c.named.values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const types = named
    .map((n) => `/** mcdoc \`${n.path}\`. */\nexport type ${n.name} = ${n.ts};`)
    .join("\n\n");
  const shapes = named.map((n) => `  ${n.name}: ${lit(n.shape)},`).join("\n");

  const header =
    `// GENERATED by scripts/gen-schemas.mjs from vanilla-mcdoc. Do not edit.\n` +
    `/* eslint-disable */\n` +
    `import type { ClickEvent } from "../../frontend/nodes/click";\n` +
    `import type { BlockValue } from "../block";\n` +
    `import type { ItemLike } from "../item/like";\n` +
    `import type { LootEntry } from "../loot-table";\n` +
    `import type { LootFunction } from "../loot-function";\n` +
    `import type { NbtInput, NbtPath } from "../nbt";\n` +
    `import type { Predicate } from "../predicate/predicate";\n` +
    `import type { DamageSourceSpec, EntityPredicateSpec, LocationSpec } from "../predicate/types";\n` +
    conceptImports().replace(/from "\.\//g, 'from "../') +
    `import type { Schema, Shape, TextLike } from "./shape";\n`;

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(
    OUT,
    `${header}\n${sections.join("\n")}\n${types}\n\n` +
      `/** The shape of each named type above, for the lowerer to follow references. */\n` +
      `export const SHAPES: { readonly [name: string]: Shape } = {\n${shapes}\n};\n`,
  );
  console.log(`  wrote ${OUT} (${named.length} named types)`);
  updateGateTable(c.gateVersions, dataVersions);
}

main(await loadSymbols(), await fetchDataVersions());

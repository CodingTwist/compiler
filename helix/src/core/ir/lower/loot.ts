// Lowers loot tables, loot functions and item modifiers to JSON for a version.
import type { VersionProfile } from "../../../versions/profile";
import type { ItemModifier } from "../../values/item-modifier";
import { LootFunction, type NumberProvider } from "../../values/loot-function";
import { LOOT_FUNCTIONS } from "../../values/schema/vanilla.generated";
import type {
  LootEntry,
  LootPool,
  LootTableDef,
} from "../../values/loot-table";
import {
  checkRegistryId,
  normalizeId,
  unsupported,
} from "../../../versions/registry";
import { itemComponents } from "./item/forms";
import { toSnbt } from "./nbt/snbt";
import { schemaJson } from "./schema";
import { CONDITION_TYPE_DATA_VERSION } from "./predicate/versions";
import { atLeast } from "./since";

/** The function JSON for `f` on `v`. */
export function lootFunctionJson(
  lootFunction: LootFunction,
  version: VersionProfile,
): Record<string, unknown> {
  const { function: id, ...rest } = functionJson(lootFunction, version);
  // ponytail: gated on the snapshot conditions moved to `type` in; the exact one for functions is unchecked.
  return version.dataVersion >= CONDITION_TYPE_DATA_VERSION
    ? { type: id, ...rest }
    : { function: id, ...rest };
}

function functionJson(
  lootFunction: LootFunction,
  version: VersionProfile,
): Record<string, unknown> {
  const spec = lootFunction.spec;
  const vanilla = (id: keyof typeof LOOT_FUNCTIONS, args: object) => {
    // The schema's own gate first: it knows the exact version, the registry only supported ones.
    const json = schemaJson(
      LOOT_FUNCTIONS[id],
      args,
      version,
      `loot function minecraft:${id}`,
    );
    checkRegistryId(
      version,
      "loot_function_type",
      `minecraft:${id}`,
      `Loot function minecraft:${id}`,
    );
    return { function: `minecraft:${id}`, ...json };
  };
  switch (spec.kind) {
    case "vanilla":
      return vanilla(spec.id, spec.args);
    case "raw":
      return spec.json;
    case "set_lore":
      // `mode` arrived in 1.20.5; before, replacing was the default.
      return vanilla("set_lore", {
        lore: spec.lines,
        entity: spec.entity,
        ...(atLeast(version, "1.20.5") && { mode: "replace_all" }),
      });
    case "enchant_with_levels": {
      // Treasure became an enchantment tag in 1.21.
      const treasure = spec.treasure
        ? atLeast(version, "1.21")
          ? { options: "#minecraft:on_random_loot" }
          : { treasure: true }
        : {};
      return vanilla("enchant_with_levels", { levels: spec.levels, ...treasure });
    }
  }
}

/** A table's, pool's or entry's functions: a `functions` list, or from 26.3 one `modifier`. */
function functionsField(
  fns: LootFunction[] | undefined,
  version: VersionProfile,
): Record<string, unknown> {
  if (!fns?.length) return {};
  const out = fns.map((lootFunction) => lootFunctionJson(lootFunction, version));
  if (!atLeast(version, "26.3")) return { functions: out };
  return {
    modifier:
      out.length === 1
        ? out[0]
        : lootFunctionJson(LootFunction.raw("sequence", { functions: out }), version),
  };
}

/** A pool's roll count; a range needs its `type` from 26.3. */
const rollsJson = (rolls: NumberProvider, version: VersionProfile) =>
  typeof rolls === "number" || !atLeast(version, "26.3")
    ? rolls
    : { type: "minecraft:uniform", ...rolls };

/** The JSON for one loot-pool entry on `v`. */
export function entryJson(
  entry: LootEntry,
  version: VersionProfile,
): Record<string, unknown> {
  switch (entry.kind) {
    case "item": {
      const fns: LootFunction[] = [];
      const count = entry.item.getCount();
      if (count !== undefined) fns.push(LootFunction.setCount(count));
      if (Object.keys(itemComponents(entry.item, version)).length)
        fns.push(LootFunction.setComponents(entry.item));
      fns.push(...(entry.opts.functions ?? []));
      return {
        type: "minecraft:item",
        name: entry.item.baseId(),
        ...(entry.opts.weight !== undefined ? { weight: entry.opts.weight } : {}),
        ...functionsField(fns, version),
      };
    }
    case "loot_table":
      return {
        type: "minecraft:loot_table",
        value: entry.id,
        ...(entry.opts.weight !== undefined ? { weight: entry.opts.weight } : {}),
        ...functionsField(entry.opts.functions, version),
      };
    case "empty":
      return { type: "minecraft:empty", weight: entry.weight };
  }
}

function poolJson(pool: LootPool, version: VersionProfile): Record<string, unknown> {
  return {
    rolls: rollsJson(pool.rollsValue, version),
    entries: pool.entriesList.map((entry) => entryJson(entry, version)),
    ...functionsField(pool.functionsList, version),
  };
}

/** The loot-table JSON for `t` on `v`. */
export function lootTableJson(
  table: LootTableDef,
  version: VersionProfile,
): Record<string, unknown> {
  return {
    ...(table.type !== undefined ? { type: normalizeId(table.type) } : {}),
    pools: table.pools.map((pool) => poolJson(pool, version)),
    ...functionsField(table.functionsList, version),
  };
}

/** The item-modifier JSON: a single function object, or an array of them. */
export function itemModifierJson(modifier: ItemModifier, version: VersionProfile): unknown {
  const out = modifier.functions.map((lootFunction) => lootFunctionJson(lootFunction, version));
  if (out.length === 1) return out[0];
  // 26.3 loads item modifiers as a registry, which needs each file to be an object.
  return version.dataVersion >= CONDITION_TYPE_DATA_VERSION
    ? lootFunctionJson(LootFunction.raw("sequence", { functions: out }), version)
    : out;
}

/** `m` as an inline `item modify` argument. Commands take inline modifiers from 1.20.5. */
export function inlineItemModifier(modifier: ItemModifier, version: VersionProfile): string {
  if (!atLeast(version, "1.20.5"))
    unsupported(
      "An inline item modifier",
      "1.20.5",
      version,
      "register this one with dp.itemModifier",
    );
  return toSnbt(itemModifierJson(modifier, version) as Parameters<typeof toSnbt>[0], version);
}

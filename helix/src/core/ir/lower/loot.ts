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
  f: LootFunction,
  v: VersionProfile,
): Record<string, unknown> {
  const { function: id, ...rest } = functionJson(f, v);
  // ponytail: gated on the snapshot conditions moved to `type` in; the exact one for functions is unchecked.
  return v.dataVersion >= CONDITION_TYPE_DATA_VERSION
    ? { type: id, ...rest }
    : { function: id, ...rest };
}

function functionJson(
  f: LootFunction,
  v: VersionProfile,
): Record<string, unknown> {
  const s = f.spec;
  const vanilla = (id: keyof typeof LOOT_FUNCTIONS, args: object) => {
    // The schema's own gate first: it knows the exact version, the registry only supported ones.
    const json = schemaJson(
      LOOT_FUNCTIONS[id],
      args,
      v,
      `loot function minecraft:${id}`,
    );
    checkRegistryId(
      v,
      "loot_function_type",
      `minecraft:${id}`,
      `Loot function minecraft:${id}`,
    );
    return { function: `minecraft:${id}`, ...json };
  };
  switch (s.kind) {
    case "vanilla":
      return vanilla(s.id, s.args);
    case "raw":
      return s.json;
    case "set_lore":
      // `mode` arrived in 1.20.5; before, replacing was the default.
      return vanilla("set_lore", {
        lore: s.lines,
        entity: s.entity,
        ...(atLeast(v, "1.20.5") && { mode: "replace_all" }),
      });
    case "enchant_with_levels": {
      // Treasure became an enchantment tag in 1.21.
      const treasure = s.treasure
        ? atLeast(v, "1.21")
          ? { options: "#minecraft:on_random_loot" }
          : { treasure: true }
        : {};
      return vanilla("enchant_with_levels", { levels: s.levels, ...treasure });
    }
  }
}

/** A table's, pool's or entry's functions: a `functions` list, or from 26.3 one `modifier`. */
function functionsField(
  fns: LootFunction[] | undefined,
  v: VersionProfile,
): Record<string, unknown> {
  if (!fns?.length) return {};
  const out = fns.map((f) => lootFunctionJson(f, v));
  if (!atLeast(v, "26.3")) return { functions: out };
  return {
    modifier:
      out.length === 1
        ? out[0]
        : lootFunctionJson(LootFunction.raw("sequence", { functions: out }), v),
  };
}

/** A pool's roll count; a range needs its `type` from 26.3. */
const rollsJson = (n: NumberProvider, v: VersionProfile) =>
  typeof n === "number" || !atLeast(v, "26.3")
    ? n
    : { type: "minecraft:uniform", ...n };

/** The JSON for one loot-pool entry on `v`. */
export function entryJson(
  e: LootEntry,
  v: VersionProfile,
): Record<string, unknown> {
  switch (e.kind) {
    case "item": {
      const fns: LootFunction[] = [];
      const count = e.item.getCount();
      if (count !== undefined) fns.push(LootFunction.setCount(count));
      if (Object.keys(itemComponents(e.item, v)).length)
        fns.push(LootFunction.setComponents(e.item));
      fns.push(...(e.opts.functions ?? []));
      return {
        type: "minecraft:item",
        name: e.item.baseId(),
        ...(e.opts.weight !== undefined ? { weight: e.opts.weight } : {}),
        ...functionsField(fns, v),
      };
    }
    case "loot_table":
      return {
        type: "minecraft:loot_table",
        value: e.id,
        ...(e.opts.weight !== undefined ? { weight: e.opts.weight } : {}),
        ...functionsField(e.opts.functions, v),
      };
    case "empty":
      return { type: "minecraft:empty", weight: e.weight };
  }
}

function poolJson(p: LootPool, v: VersionProfile): Record<string, unknown> {
  return {
    rolls: rollsJson(p.rollsValue, v),
    entries: p.entriesList.map((e) => entryJson(e, v)),
    ...functionsField(p.functionsList, v),
  };
}

/** The loot-table JSON for `t` on `v`. */
export function lootTableJson(
  t: LootTableDef,
  v: VersionProfile,
): Record<string, unknown> {
  return {
    ...(t.type !== undefined ? { type: normalizeId(t.type) } : {}),
    pools: t.pools.map((p) => poolJson(p, v)),
    ...functionsField(t.functionsList, v),
  };
}

/** The item-modifier JSON: a single function object, or an array of them. */
export function itemModifierJson(m: ItemModifier, v: VersionProfile): unknown {
  const out = m.functions.map((f) => lootFunctionJson(f, v));
  if (out.length === 1) return out[0];
  // 26.3 loads item modifiers as a registry, which needs each file to be an object.
  return v.dataVersion >= CONDITION_TYPE_DATA_VERSION
    ? lootFunctionJson(LootFunction.raw("sequence", { functions: out }), v)
    : out;
}

/** `m` as an inline `item modify` argument. Commands take inline modifiers from 1.20.5. */
export function inlineItemModifier(m: ItemModifier, v: VersionProfile): string {
  if (!atLeast(v, "1.20.5"))
    unsupported(
      "An inline item modifier",
      "1.20.5",
      v,
      "register this one with dp.itemModifier",
    );
  return toSnbt(itemModifierJson(m, v) as Parameters<typeof toSnbt>[0], v);
}

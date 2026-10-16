// Lowers loot tables, loot functions and item modifiers to JSON for a version.
import type { VersionProfile } from "../../../versions/profile";
import type { ItemModifier } from "../../values/item-modifier";
import { LootFunction, type LoreLine } from "../../values/loot-function";
import type {
  LootEntry,
  LootPool,
  LootTableDef,
} from "../../values/loot-table";
import { normalizeId } from "../../../versions/registry";
import { itemComponents } from "./item/forms";
import { toSnbt } from "./nbt/snbt";
import { CONDITION_TYPE_DATA_VERSION } from "./predicate/versions";
import { textJson } from "./text-json";
import { atLeast } from "./since";

/** The function JSON for `f` on `v`. */
export function lootFunctionJson(
  f: LootFunction,
  v: VersionProfile,
): Record<string, unknown> {
  const { function: id, ...rest } = functionJson(f, v);
  // ponytail: gated on the snapshot conditions moved to `type` in; the exact one for functions is unchecked.
  return v.dataVersion >= CONDITION_TYPE_DATA_VERSION ? { type: id, ...rest } : { function: id, ...rest };
}

function functionJson(f: LootFunction, v: VersionProfile): Record<string, unknown> {
  const s = f.spec;
  switch (s.kind) {
    case "json":
      return s.json;
    case "set_components":
      return {
        function: "minecraft:set_components",
        components: itemComponents(s.item, v),
      };
    case "set_custom_data":
      return { function: "minecraft:set_custom_data", tag: toSnbt(s.tag, v) };
    case "set_lore": {
      const ctx = { version: v };
      const line = (l: LoreLine) =>
        typeof l === "string" ? { text: l } : Array.isArray(l) ? { text: "", extra: l.map((p) => textJson(p, ctx)) } : textJson(l, ctx);
      return { function: "minecraft:set_lore", lore: s.lines.map(line), mode: "replace_all", entity: s.entity };
    }
  }
}

const functionsField = (fns: LootFunction[] | undefined, v: VersionProfile) =>
  fns?.length ? { functions: fns.map((f) => lootFunctionJson(f, v)) } : {};

function entryJson(e: LootEntry, v: VersionProfile): Record<string, unknown> {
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
    rolls: p.rollsValue,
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
  return v.dataVersion >= CONDITION_TYPE_DATA_VERSION ? lootFunctionJson(LootFunction.of("sequence", { functions: out }), v) : out;
}

/** `m` as an inline `item modify` argument. Commands take inline modifiers from 1.20.5. */
export function inlineItemModifier(m: ItemModifier, v: VersionProfile): string {
  if (!atLeast(v, "1.20.5"))
    throw new Error(`${v.id} has no inline item modifiers; register this one with dp.itemModifier`);
  return toSnbt(itemModifierJson(m, v) as Parameters<typeof toSnbt>[0], v);
}

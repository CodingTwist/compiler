// Lowers an item's settings to data components (1.20.5+), each in stack and predicate form.
import { normalizeId, unsupported } from "../../../../versions/registry";
import { VersionProfile } from "../../../../versions/profile";
import { ModelRef } from "../../../values/model";
import type { NbtInput } from "../../../values/nbt";
import { toSnbt } from "../nbt/snbt";
import { Float } from "../../../values/nbt";
import { consumableValue } from "./consumable";
import { COMPONENTS } from "../../../values/schema/vanilla.generated";
import { checkGate } from "../data-json";
import { shapeJson } from "../schema";
import { atLeast } from "../since";
import type { ArgInput } from "../../../values/value";
import { renderValue } from "../render";
import { componentsJson, toStackNbt } from "./forms";
import { baseId, type ItemState } from "../../../values/item/state";
import { pageNbt, textCompound, textJson } from "./text";
import {
  CUSTOM_MODEL_DATA_STRUCT_DATA_VERSION,
  ITEM_MODEL_DATA_VERSION,
} from "./versions";

/**
 * One item component in both forms: `stack` for give strings and `key`/`json` for item
 * predicates.
 * One definition means an item always matches its own predicate.
 */
export interface ComponentLowering {
  /** `[...]` fragment, e.g. `custom_name={"text":"x"}`. */
  stack: string;
  /** Namespaced component key for predicate `components`, or undefined to omit from predicates. */
  key?: string;
  /** Predicate `components` value matching `stack`. */
  json?: unknown;
}

export function renderEnchId(ench: ArgInput, version: VersionProfile): string {
  return typeof ench === "string"
    ? normalizeId(ench)
    : renderValue(ench, version);
}

/** The `<ns>:name` id a model handle points at (for the `item_model` component). */
function resolveModelId(handle: ModelRef | string): string {
  return handle instanceof ModelRef ? handle.render() : normalizeId(handle);
}

/** The legacy `custom_model_data` number for a model handle. Throws if it has none. */
export function legacyModelData(
  handle: ModelRef | string,
  version: VersionProfile,
): number {
  const n = handle instanceof ModelRef ? handle.legacyModelData : undefined;
  if (n === undefined) {
    unsupported(
      "Item.model() (the item_model component)",
      "1.21.4",
      version,
      "provide a legacy custom_model_data number (dp.model(name, def, legacyModelData)) or use .modelData(n) directly",
    );
  }
  return n;
}

/** Lower a `custom_model_data` integer to its version-aware component form. */
function customModelDataLowering(
  n: number,
  version: VersionProfile,
): ComponentLowering {
  const struct = version.dataVersion >= CUSTOM_MODEL_DATA_STRUCT_DATA_VERSION;
  return {
    // 1.21.4+ wraps the value in `{floats:[n]}`; older component versions keep
    // the bare integer.
    stack: struct
      ? `custom_model_data={floats:[${n}]}`
      : `custom_model_data=${n}`,
    key: "minecraft:custom_model_data",
    json: struct ? { floats: [n] } : n,
  };
}

/** Every component the item sets, in a fixed order so stack and predicate forms line up. */
export function modernComponents(
  s: ItemState,
  version: VersionProfile,
): ComponentLowering[] {
  const out: ComponentLowering[] = [];
  if (s.customName !== undefined) {
    out.push({
      stack: `custom_name=${textCompound(s.customName, version)}`,
      key: "minecraft:custom_name",
      json: textJson(s.customName),
    });
  }
  if (s.itemName !== undefined) {
    out.push({
      stack: `item_name=${textCompound(s.itemName, version)}`,
      key: "minecraft:item_name",
      json: textJson(s.itemName),
    });
  }
  if (s.customModelData !== undefined) {
    out.push(customModelDataLowering(s.customModelData, version));
  }
  if (s.itemModel !== undefined) {
    if (version.dataVersion >= ITEM_MODEL_DATA_VERSION) {
      const id = resolveModelId(s.itemModel);
      out.push({
        stack: `item_model="${id}"`,
        key: "minecraft:item_model",
        json: id,
      });
    } else {
      // 1.20.5..1.21.3 has components but no `item_model`, so use the legacy number.
      out.push(
        customModelDataLowering(legacyModelData(s.itemModel, version), version),
      );
    }
  }
  if (s.enchantments.length > 0) {
    const pairs = s.enchantments.map(
      ([e, l]) => [renderEnchId(e, version), l] as const,
    );
    out.push({
      stack: `enchantments={${pairs.map(([id, l]) => `"${id}":${l}`).join(",")}}`,
      key: "minecraft:enchantments",
      json: Object.fromEntries(pairs),
    });
  }
  if (s.lore.length > 0) {
    out.push({
      stack: `lore=[${s.lore.map((l) => textCompound(l, version)).join(",")}]`,
      key: "minecraft:lore",
      json: s.lore.map(textJson),
    });
  }
  if (s.canPlaceOn.length > 0) {
    // `can_place_on` is a block predicate or a list of them, with no `predicates:`
    // wrapper. A block list can't hold tags, so a tag gets a predicate of its own.
    const blocks = s.canPlaceOn;
    const json =
      blocks.length === 1
        ? { blocks: blocks[0] }
        : blocks.some((b) => b.startsWith("#"))
          ? blocks.map((b) => ({ blocks: b }))
          : { blocks };
    const snbt = (v: unknown): string =>
      Array.isArray(v)
        ? `[${v.map(snbt).join(",")}]`
        : typeof v === "object" && v !== null
          ? `{blocks:${snbt((v as { blocks: unknown }).blocks)}}`
          : `"${v}"`;
    out.push({
      stack: `can_place_on=${snbt(json)}`,
      key: "minecraft:can_place_on",
      json,
    });
  }
  if (s.hiddenTooltips.length > 0 || s.hideWholeTooltip) {
    if (!atLeast(version, "1.21.5"))
      unsupported("Item.hideTooltip()", "1.21.5", version);
    const json: Record<string, NbtInput> = s.hideWholeTooltip
      ? { hide_tooltip: true }
      : { hidden_components: s.hiddenTooltips };
    out.push({
      stack: `tooltip_display=${toSnbt(json, version)}`,
      key: "minecraft:tooltip_display",
      json,
    });
  }
  if (s.container !== undefined) {
    const slots = s.container.map(
      ([slot, item]) => `{slot:${slot},item:${toStackNbt(item.s, version)}}`,
    );
    const json = s.container.map(([slot, item]) => {
      const components = componentsJson(item.s, version);
      return {
        slot,
        item: {
          id: baseId(item.s),
          count: item.s.count ?? 1,
          ...(Object.keys(components).length ? { components } : {}),
        },
      };
    });
    out.push({
      stack: `container=[${slots.join(",")}]`,
      key: "minecraft:container",
      json,
    });
  }
  if (s.writtenBook !== undefined) {
    const { title, author, pages, generation } = s.writtenBook;
    const pagesNbt = pages.map((page) => pageNbt(page, version));
    const value: Record<string, NbtInput> = {
      title,
      author,
      resolved: true,
      pages: pagesNbt,
    };
    if (generation) value.generation = generation;
    out.push({ stack: `written_book_content=${toSnbt(value, version)}` });
  }
  if (s.consumable !== undefined) {
    out.push({
      stack: `consumable=${toSnbt(consumableValue(s.consumable, version, Float), version)}`,
      key: "minecraft:consumable",
      json: consumableValue(s.consumable, version, (n) => n),
    });
  }
  for (const c of s.extraComponents) {
    if (Array.isArray(c.value)) {
      // An item list is typed, so it can match in predicates too (e.g. an unloaded crossbow).
      out.push({
        stack: `${c.name}=[${c.value.map((i) => toStackNbt(i.s, version)).join(",")}]`,
        key: c.key ?? `minecraft:${c.name}`,
        json: c.json ?? c.value.map((i) => stackJson(i.s, version)),
      });
      continue;
    }
    const value =
      typeof c.value === "string" ? c.value : renderValue(c.value, version);
    // A json that is the stack value itself goes as the same SNBT text.
    out.push({
      stack: `${c.name}=${value}`,
      key: c.key,
      json: c.json === c.value ? value : c.json,
    });
  }
  for (const c of s.vanilla) {
    const id = c.id as keyof typeof COMPONENTS;
    const what = `component minecraft:${id}`;
    checkGate(COMPONENTS[id], what, version);
    const json = shapeJson(COMPONENTS[id].s, c.value, version, what);
    // Component SNBT reads like its JSON: the codecs take any number type.
    out.push({
      stack: `${id}=${toSnbt(json as NbtInput, version)}`,
      key: `minecraft:${id}`,
      json,
    });
  }
  for (const id of s.removed)
    out.push({ stack: `!${id}`, key: `!${id}`, json: {} });
  // A stack holds each component once; one set twice (a shortcut, then `.set`) keeps the last.
  return out.filter(
    (c, i) => !c.key || !out.slice(i + 1).some((d) => d.key === c.key),
  );
}

/** An item stack as JSON (`{ id, count, components? }`), as stack-list components store it. */
export function stackJson(
  s: ItemState,
  version: VersionProfile,
): Record<string, unknown> {
  const components = componentsJson(s, version);
  return {
    id: baseId(s),
    count: s.count ?? 1,
    ...(Object.keys(components).length ? { components } : {}),
  };
}

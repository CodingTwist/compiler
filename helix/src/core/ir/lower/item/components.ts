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
  const legacy = handle instanceof ModelRef ? handle.legacyModelData : undefined;
  if (legacy === undefined) {
    unsupported(
      "Item.model() (the item_model component)",
      "1.21.4",
      version,
      "provide a legacy custom_model_data number (dp.model(name, def, legacyModelData)) or use .modelData(n) directly",
    );
  }
  return legacy;
}

/** Lower a `custom_model_data` integer to its version-aware component form. */
function customModelDataLowering(
  modelData: number,
  version: VersionProfile,
): ComponentLowering {
  const struct = version.dataVersion >= CUSTOM_MODEL_DATA_STRUCT_DATA_VERSION;
  return {
    // 1.21.4+ wraps the value in `{floats:[n]}`; older component versions keep
    // the bare integer.
    stack: struct
      ? `custom_model_data={floats:[${modelData}]}`
      : `custom_model_data=${modelData}`,
    key: "minecraft:custom_model_data",
    json: struct ? { floats: [modelData] } : modelData,
  };
}

/** Every component the item sets, in a fixed order so stack and predicate forms line up. */
export function modernComponents(
  state: ItemState,
  version: VersionProfile,
): ComponentLowering[] {
  const out: ComponentLowering[] = [];
  if (state.customName !== undefined) {
    out.push({
      stack: `custom_name=${textCompound(state.customName, version)}`,
      key: "minecraft:custom_name",
      json: textJson(state.customName),
    });
  }
  if (state.itemName !== undefined) {
    out.push({
      stack: `item_name=${textCompound(state.itemName, version)}`,
      key: "minecraft:item_name",
      json: textJson(state.itemName),
    });
  }
  if (state.customModelData !== undefined) {
    out.push(customModelDataLowering(state.customModelData, version));
  }
  if (state.itemModel !== undefined) {
    if (version.dataVersion >= ITEM_MODEL_DATA_VERSION) {
      const id = resolveModelId(state.itemModel);
      out.push({
        stack: `item_model="${id}"`,
        key: "minecraft:item_model",
        json: id,
      });
    } else {
      // 1.20.5..1.21.3 has components but no `item_model`, so use the legacy number.
      out.push(
        customModelDataLowering(legacyModelData(state.itemModel, version), version),
      );
    }
  }
  if (state.enchantments.length > 0) {
    const pairs = state.enchantments.map(
      ([ench, level]) => [renderEnchId(ench, version), level] as const,
    );
    out.push({
      stack: `enchantments={${pairs.map(([id, level]) => `"${id}":${level}`).join(",")}}`,
      key: "minecraft:enchantments",
      json: Object.fromEntries(pairs),
    });
  }
  if (state.lore.length > 0) {
    out.push({
      stack: `lore=[${state.lore.map((line) => textCompound(line, version)).join(",")}]`,
      key: "minecraft:lore",
      json: state.lore.map(textJson),
    });
  }
  if (state.canPlaceOn.length > 0) {
    // `can_place_on` is a block predicate or a list of them, with no `predicates:`
    // wrapper. A block list can't hold tags, so a tag gets a predicate of its own.
    const blocks = state.canPlaceOn;
    const json =
      blocks.length === 1
        ? { blocks: blocks[0] }
        : blocks.some((block) => block.startsWith("#"))
          ? blocks.map((block) => ({ blocks: block }))
          : { blocks };
    const snbt = (value: unknown): string =>
      Array.isArray(value)
        ? `[${value.map(snbt).join(",")}]`
        : typeof value === "object" && value !== null
          ? `{blocks:${snbt((value as { blocks: unknown }).blocks)}}`
          : `"${value}"`;
    out.push({
      stack: `can_place_on=${snbt(json)}`,
      key: "minecraft:can_place_on",
      json,
    });
  }
  if (state.hiddenTooltips.length > 0 || state.hideWholeTooltip) {
    if (!atLeast(version, "1.21.5"))
      unsupported("Item.hideTooltip()", "1.21.5", version);
    const json: Record<string, NbtInput> = state.hideWholeTooltip
      ? { hide_tooltip: true }
      : { hidden_components: state.hiddenTooltips };
    out.push({
      stack: `tooltip_display=${toSnbt(json, version)}`,
      key: "minecraft:tooltip_display",
      json,
    });
  }
  if (state.container !== undefined) {
    const slots = state.container.map(
      ([slot, item]) => `{slot:${slot},item:${toStackNbt(item.state, version)}}`,
    );
    const json = state.container.map(([slot, item]) => {
      const components = componentsJson(item.state, version);
      return {
        slot,
        item: {
          id: baseId(item.state),
          count: item.state.count ?? 1,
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
  if (state.writtenBook !== undefined) {
    const { title, author, pages, generation } = state.writtenBook;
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
  if (state.consumable !== undefined) {
    out.push({
      stack: `consumable=${toSnbt(consumableValue(state.consumable, version, Float), version)}`,
      key: "minecraft:consumable",
      json: consumableValue(state.consumable, version, (value) => value),
    });
  }
  for (const component of state.extraComponents) {
    if (Array.isArray(component.value)) {
      // An item list is typed, so it can match in predicates too (e.g. an unloaded crossbow).
      out.push({
        stack: `${component.name}=[${component.value.map((i) => toStackNbt(i.state, version)).join(",")}]`,
        key: component.key ?? `minecraft:${component.name}`,
        json: component.json ?? component.value.map((i) => stackJson(i.state, version)),
      });
      continue;
    }
    const value =
      typeof component.value === "string" ? component.value : renderValue(component.value, version);
    // A json that is the stack value itself goes as the same SNBT text.
    out.push({
      stack: `${component.name}=${value}`,
      key: component.key,
      json: component.json === component.value ? value : component.json,
    });
  }
  for (const component of state.vanilla) {
    const id = component.id as keyof typeof COMPONENTS;
    const what = `component minecraft:${id}`;
    checkGate(COMPONENTS[id], what, version);
    const json = shapeJson(COMPONENTS[id].s, component.value, version, what);
    // Component SNBT reads like its JSON: the codecs take any number type.
    out.push({
      stack: `${id}=${toSnbt(json as NbtInput, version)}`,
      key: `minecraft:${id}`,
      json,
    });
  }
  for (const id of state.removed)
    out.push({ stack: `!${id}`, key: `!${id}`, json: {} });
  // A stack holds each component once; one set twice (a shortcut, then `.set`) keeps the last.
  return out.filter(
    (lowering, i) => !lowering.key || !out.slice(i + 1).some((later) => later.key === lowering.key),
  );
}

/** An item stack as JSON (`{ id, count, components? }`), as stack-list components store it. */
export function stackJson(
  state: ItemState,
  version: VersionProfile,
): Record<string, unknown> {
  const components = componentsJson(state, version);
  return {
    id: baseId(state),
    count: state.count ?? 1,
    ...(Object.keys(components).length ? { components } : {}),
  };
}

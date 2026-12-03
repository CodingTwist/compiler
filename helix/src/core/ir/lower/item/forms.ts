// Lowers an item for each use: give-stack data, item predicate, components map, stack NBT.
import { atLeast } from "../since";
import { normalizeId, unsupported } from "../../../../versions/registry";
import { VersionProfile } from "../../../../versions/profile";
import { modernComponents } from "./components";
import { legacyNbt } from "./legacy";
import {
  baseId,
  hasStructuredData,
  type ItemState,
} from "../../../values/item/state";
import type { ItemValue } from "../../../values/item";
import { COMPONENTS_DATA_VERSION } from "./versions";
import { toSnbt } from "../nbt/snbt";
import { Nbt, NbtValue, type NbtInput } from "../../../values/nbt";

/** The full item-stack string (`id` + data) for `item`. */
export function itemStack(item: ItemValue, version: VersionProfile): string {
  return baseId(item.state) + renderData(item.state, version);
}

/**
 * `item` as a command `item_predicate` argument (`execute if items`): the stack form plus
 * each sub-predicate as `type~snbt`.
 */
export function itemPredicateArg(
  item: ItemValue,
  version: VersionProfile,
): string {
  const state = predicateState(item.state);
  if (!state.subPredicates.length && !state.present.length)
    return itemStack(item, version);
  if (version.dataVersion < COMPONENTS_DATA_VERSION) {
    unsupported("An item sub-predicate", "1.20.5", version);
  }
  const data = renderData(state, version);
  const parts = data ? [data.slice(1, -1)] : [];
  for (const type of state.present) parts.push(type.replace(/^minecraft:/, ""));
  for (const sub of state.subPredicates) {
    parts.push(
      `${sub.type.replace(/^minecraft:/, "")}~${toSnbt(sub.json as NbtInput, version)}`,
    );
  }
  return `${baseId(state)}[${parts.join(",")}]`;
}

/** `item` as `item_predicate` JSON. */
export const itemPredicate = (item: ItemValue, version: VersionProfile) =>
  toPredicate(item.state, version);

/**
 * `state` as predicates should see it: for a `matchByData` item, only its id, count, `present`
 * and sub-predicates, with its `custom_data` as one partial match.
 */
function predicateState(state: ItemState): ItemState {
  if (!state.matchByData) return state;
  const CUSTOM = "minecraft:custom_data";
  const own = state.extraComponents.find((component) => component.name === "custom_data")?.value;
  const asked = state.subPredicates
    .filter((sub) => sub.type === CUSTOM)
    .map((sub) => sub.json);
  const parts =
    own instanceof NbtValue ? [own.keys() ? own.value : own, ...asked] : asked;
  const compound = (x: unknown): x is Record<string, NbtInput> =>
    typeof x === "object" &&
    x !== null &&
    !Array.isArray(x) &&
    !(x instanceof NbtValue) &&
    Object.getPrototypeOf(x) === Object.prototype;
  // Plain compounds fold into one test; anything else (raw SNBT) stays a test of its own.
  const merged = Object.assign({}, ...parts.filter(compound)) as Record<
    string,
    NbtInput
  >;
  const custom = [
    ...(Object.keys(merged).length ? [Nbt(merged)] : []),
    ...parts.filter((x) => !compound(x)),
  ];
  return {
    id: state.id,
    count: state.count,
    enchantments: [],
    lore: [],
    canPlaceOn: [],
    hiddenTooltips: [],
    extraComponents: [],
    subPredicates: [
      ...state.subPredicates.filter((sub) => sub.type !== CUSTOM),
      ...custom.map((json) => ({ type: CUSTOM, json })),
    ],
    present: state.present,
    vanilla: [],
    removed: [],
  };
}

/** `item`'s components as a `{ "minecraft:custom_name": ... }` map. */
export const itemComponents = (item: ItemValue, version: VersionProfile) =>
  componentsJson(item.state, version);

/** Just the data fragment appended to the id in stack form (`[...]`/`{...}`/`""`). */
export function renderData(state: ItemState, version: VersionProfile): string {
  if (hasStructuredData(state)) {
    if (version.dataVersion >= COMPONENTS_DATA_VERSION) {
      const comps = modernComponents(state, version).map((lowering) => lowering.stack);
      return comps.length ? `[${comps.join(",")}]` : "";
    }
    const nbt = legacyNbt(state, version);
    return nbt ? `{${nbt}}` : "";
  }
  return "";
}

/**
 * This item as `item_predicate` JSON, from the same definitions as `render`.
 */
export function toPredicate(
  state: ItemState,
  version: VersionProfile,
): Record<string, unknown> {
  const predicate = predicateState(state);
  if (state.removed.length)
    throw new Error(
      `An item predicate can't test that a component is missing (${state.removed.join(", ")})`,
    );
  if (predicate.present.length)
    throw new Error(
      `An item predicate in JSON can't test that a component is present (${predicate.present.join(", ")}); use it in a command`,
    );
  const id = baseId(predicate);
  // Before 1.20.5 `items` is a list and a tag goes in `tag`, without the `#`. Any item (`*`)
  // has no `items` at all.
  const out: Record<string, unknown> =
    id === "*"
      ? {}
      : atLeast(version, "1.20.5")
        ? { items: id }
        : id.startsWith("#")
          ? { tag: id.slice(1) }
          : { items: [id] };
  if (predicate.count !== undefined) {
    out.count = { min: predicate.count, max: predicate.count };
  }
  if (hasStructuredData(predicate) && version.dataVersion >= COMPONENTS_DATA_VERSION) {
    const components: Record<string, unknown> = {};
    for (const lowering of modernComponents(predicate, version)) {
      if (lowering.key !== undefined) components[lowering.key] = lowering.json;
    }
    if (Object.keys(components).length) out.components = components;
  } else if (hasStructuredData(predicate)) {
    const nbt = legacyNbt(predicate, version);
    if (nbt) out.nbt = `{${nbt}}`;
  }
  if (predicate.subPredicates.length) {
    if (version.dataVersion < COMPONENTS_DATA_VERSION) {
      unsupported("An item sub-predicate", "1.20.5", version);
    }
    const predicates: Record<string, unknown> = {};
    for (const sub of predicate.subPredicates)
      predicates[sub.type] =
        sub.json instanceof NbtValue ? toSnbt(sub.json, version) : sub.json;
    out.predicates = predicates;
  }
  return out;
}

/**
 * The item's components as a `{ "minecraft:custom_name": ... }` map, for loot
 * `set_components` and similar.
 * Same definitions as `render`. Empty before components.
 */
export function componentsJson(
  state: ItemState,
  version: VersionProfile,
): Record<string, unknown> {
  if (!hasStructuredData(state) || version.dataVersion < COMPONENTS_DATA_VERSION) {
    return {};
  }
  const out: Record<string, unknown> = {};
  for (const lowering of modernComponents(state, version)) {
    if (lowering.key !== undefined && lowering.json !== undefined) out[lowering.key] = lowering.json;
  }
  return out;
}

/**
 * This item as an item-stack NBT compound, as stored in item frames, containers and
 * dropped items.
 *
 * Same definitions as `render` and `toPredicate`. `count`/`components` on 1.20.5+,
 * `Count`/`tag` before.
 */
export function toStackNbt(
  state: ItemState,
  version: VersionProfile,
  match = false,
): string {
  const modern = version.dataVersion >= COMPONENTS_DATA_VERSION;
  if (match && state.matchByData) state = matchState(state);
  const count = state.count ?? 1;
  const parts = [`id:"${baseId(state)}"`];
  if (!match || state.count !== undefined)
    parts.push(modern ? `count:${count}` : `Count:${count}b`);

  if (hasStructuredData(state)) {
    if (modern) {
      // The compound uses the component's full id, which `key` holds.
      const entries = modernComponents(state, version).map((lowering) => {
        if (lowering.key?.startsWith("!")) return `"${lowering.key}":{}`;
        const eq = lowering.stack.indexOf("=");
        return `"${lowering.key ?? normalizeId(lowering.stack.slice(0, eq))}":${lowering.stack.slice(eq + 1)}`;
      });
      if (entries.length) parts.push(`components:{${entries.join(",")}}`);
    } else {
      const nbt = legacyNbt(state, version);
      if (nbt) parts.push(`tag:{${nbt}}`);
    }
  }

  return `{${parts.join(",")}}`;
}

/** `s` with only its id, an explicit count and `custom_data`: what a `matchByData` stack is tested by. */
function matchState(state: ItemState): ItemState {
  return {
    id: state.id,
    count: state.count,
    enchantments: [],
    lore: [],
    canPlaceOn: [],
    hiddenTooltips: [],
    extraComponents: state.extraComponents.filter((component) => component.name === "custom_data"),
    subPredicates: [],
    present: [],
    vanilla: [],
    removed: [],
  };
}

/** `item` as an item-stack NBT compound. */
export const itemStackNbt = (item: ItemValue, version: VersionProfile) =>
  toStackNbt(item.state, version);

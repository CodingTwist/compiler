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
  return baseId(item.s) + renderData(item.s, version);
}

/**
 * `item` as a command `item_predicate` argument (`execute if items`): the stack form plus
 * each sub-predicate as `type~snbt`.
 */
export function itemPredicateArg(
  item: ItemValue,
  version: VersionProfile,
): string {
  const s = predicateState(item.s);
  if (!s.subPredicates.length && !s.present.length)
    return itemStack(item, version);
  if (version.dataVersion < COMPONENTS_DATA_VERSION) {
    unsupported("An item sub-predicate", "1.20.5", version);
  }
  const data = renderData(s, version);
  const parts = data ? [data.slice(1, -1)] : [];
  for (const type of s.present) parts.push(type.replace(/^minecraft:/, ""));
  for (const p of s.subPredicates) {
    parts.push(
      `${p.type.replace(/^minecraft:/, "")}~${toSnbt(p.json as NbtInput, version)}`,
    );
  }
  return `${baseId(s)}[${parts.join(",")}]`;
}

/** `item` as `item_predicate` JSON. */
export const itemPredicate = (item: ItemValue, version: VersionProfile) =>
  toPredicate(item.s, version);

/**
 * `s` as predicates should see it: for a `matchByData` item, only its id, count, `present`
 * and sub-predicates, with its `custom_data` as one partial match.
 */
function predicateState(s: ItemState): ItemState {
  if (!s.matchByData) return s;
  const CUSTOM = "minecraft:custom_data";
  const own = s.extraComponents.find((c) => c.name === "custom_data")?.value;
  const asked = s.subPredicates
    .filter((p) => p.type === CUSTOM)
    .map((p) => p.json);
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
    id: s.id,
    count: s.count,
    enchantments: [],
    lore: [],
    canPlaceOn: [],
    hiddenTooltips: [],
    extraComponents: [],
    subPredicates: [
      ...s.subPredicates.filter((p) => p.type !== CUSTOM),
      ...custom.map((json) => ({ type: CUSTOM, json })),
    ],
    present: s.present,
    vanilla: [],
    removed: [],
  };
}

/** `item`'s components as a `{ "minecraft:custom_name": ... }` map. */
export const itemComponents = (item: ItemValue, version: VersionProfile) =>
  componentsJson(item.s, version);

/** Just the data fragment appended to the id in stack form (`[...]`/`{...}`/`""`). */
export function renderData(s: ItemState, version: VersionProfile): string {
  if (hasStructuredData(s)) {
    if (version.dataVersion >= COMPONENTS_DATA_VERSION) {
      const comps = modernComponents(s, version).map((c) => c.stack);
      return comps.length ? `[${comps.join(",")}]` : "";
    }
    const nbt = legacyNbt(s, version);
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
  const s = predicateState(state);
  if (state.removed.length)
    throw new Error(
      `An item predicate can't test that a component is missing (${state.removed.join(", ")})`,
    );
  if (s.present.length)
    throw new Error(
      `An item predicate in JSON can't test that a component is present (${s.present.join(", ")}); use it in a command`,
    );
  const id = baseId(s);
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
  if (s.count !== undefined) {
    out.count = { min: s.count, max: s.count };
  }
  if (hasStructuredData(s) && version.dataVersion >= COMPONENTS_DATA_VERSION) {
    const components: Record<string, unknown> = {};
    for (const c of modernComponents(s, version)) {
      if (c.key !== undefined) components[c.key] = c.json;
    }
    if (Object.keys(components).length) out.components = components;
  } else if (hasStructuredData(s)) {
    const nbt = legacyNbt(s, version);
    if (nbt) out.nbt = `{${nbt}}`;
  }
  if (s.subPredicates.length) {
    if (version.dataVersion < COMPONENTS_DATA_VERSION) {
      unsupported("An item sub-predicate", "1.20.5", version);
    }
    const predicates: Record<string, unknown> = {};
    for (const p of s.subPredicates)
      predicates[p.type] =
        p.json instanceof NbtValue ? toSnbt(p.json, version) : p.json;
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
  s: ItemState,
  version: VersionProfile,
): Record<string, unknown> {
  if (!hasStructuredData(s) || version.dataVersion < COMPONENTS_DATA_VERSION) {
    return {};
  }
  const out: Record<string, unknown> = {};
  for (const c of modernComponents(s, version)) {
    if (c.key !== undefined && c.json !== undefined) out[c.key] = c.json;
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
  s: ItemState,
  version: VersionProfile,
  match = false,
): string {
  const modern = version.dataVersion >= COMPONENTS_DATA_VERSION;
  if (match && s.matchByData) s = matchState(s);
  const count = s.count ?? 1;
  const parts = [`id:"${baseId(s)}"`];
  if (!match || s.count !== undefined)
    parts.push(modern ? `count:${count}` : `Count:${count}b`);

  if (hasStructuredData(s)) {
    if (modern) {
      // The compound uses the component's full id, which `key` holds.
      const entries = modernComponents(s, version).map((c) => {
        if (c.key?.startsWith("!")) return `"${c.key}":{}`;
        const eq = c.stack.indexOf("=");
        return `"${c.key ?? normalizeId(c.stack.slice(0, eq))}":${c.stack.slice(eq + 1)}`;
      });
      if (entries.length) parts.push(`components:{${entries.join(",")}}`);
    } else {
      const nbt = legacyNbt(s, version);
      if (nbt) parts.push(`tag:{${nbt}}`);
    }
  }

  return `{${parts.join(",")}}`;
}

/** `s` with only its id, an explicit count and `custom_data`: what a `matchByData` stack is tested by. */
function matchState(s: ItemState): ItemState {
  return {
    id: s.id,
    count: s.count,
    enchantments: [],
    lore: [],
    canPlaceOn: [],
    hiddenTooltips: [],
    extraComponents: s.extraComponents.filter((c) => c.name === "custom_data"),
    subPredicates: [],
    present: [],
    vanilla: [],
    removed: [],
  };
}

/** `item` as an item-stack NBT compound. */
export const itemStackNbt = (item: ItemValue, version: VersionProfile) =>
  toStackNbt(item.s, version);

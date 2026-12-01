// Lowers the shape kinds helix already models (items, text, conditions...) with their own lowerers.
import type { VersionProfile } from "../../../../versions/profile";
import type { TellrawPart } from "../../../frontend/nodes/tellraw_part";
import type { BlockValue } from "../../../values/block";
import { asItem, type ItemLike } from "../../../values/item/like";
import type { LootFunction } from "../../../values/loot-function";
import type { LootEntry } from "../../../values/loot-table";
import type { NbtInput } from "../../../values/nbt";
import type { Predicate } from "../../../values/predicate/predicate";
import type {
  DamageSourceSpec,
  EntityPredicateSpec,
  LocationSpec,
} from "../../../values/predicate/types";
import type { Shape, TextLike } from "../../../values/schema/shape";
import { blockPredicate } from "../block";
import { stackJson } from "../item/components";
import { itemComponents, itemPredicate } from "../item/forms";
import { entryJson, lootFunctionJson } from "../loot";
import { toSnbt } from "../nbt/snbt";
import { predicateJson } from "../predicate";
import { renderDamageSource } from "../predicate/damage";
import { renderEntitySpec } from "../predicate/entity";
import { renderLocation } from "../predicate/location";
import { dialogActionJson, textJson } from "../text-json";
import type { ClickEvent } from "../../../frontend/nodes/click";
import { atLeast } from "../since";

/** Text as a component: a string, one span, or spans run together. */
export function textLikeJson(t: TextLike, v: VersionProfile): unknown {
  const ctx = { version: v };
  if (typeof t === "string") return { text: t };
  if (Array.isArray(t))
    return {
      text: "",
      extra: (t as readonly TellrawPart[]).map((p) => textJson(p, ctx)),
    };
  return textJson(t as TellrawPart, ctx);
}

/** `x` as JSON for a domain kind; `undefined` when `s` isn't one. */
export function domainJson(
  s: Shape,
  x: unknown,
  v: VersionProfile,
): { json: unknown } | undefined {
  switch (s.k) {
    case "text":
      return { json: textLikeJson(x as TextLike, v) };
    case "textString":
      return { json: JSON.stringify(textLikeJson(x as TextLike, v)) };
    case "click":
      return { json: dialogActionJson(x as ClickEvent) };
    case "stack":
      return { json: stackJson(asItem(x as ItemLike).s, v) };
    case "itemPredicate":
      return { json: itemPredicate(asItem(x as ItemLike), v) };
    case "components":
      return { json: itemComponents(asItem(x as ItemLike), v) };
    case "entity":
      return { json: renderEntitySpec(x as EntityPredicateSpec, v) };
    case "location":
      return { json: renderLocation(x as LocationSpec, v) };
    case "damageSource":
      return { json: renderDamageSource(x as DamageSourceSpec, v) };
    case "block":
      return { json: blockPredicate(x as BlockValue, v) };
    case "condition":
      return { json: predicateJson(x as Predicate, v) };
    case "conditionList":
      return { json: (x as Predicate[]).map((p) => predicateJson(p, v)) };
    case "conditions":
      // One condition from 26.3; a list of them before.
      return {
        json: atLeast(v, "26.3")
          ? predicateJson(x as Predicate, v)
          : [predicateJson(x as Predicate, v)],
      };
    case "function":
      return { json: lootFunctionJson(x as LootFunction, v) };
    case "modifier":
      return {
        json: Array.isArray(x)
          ? (x as LootFunction[]).map((f) => lootFunctionJson(f, v))
          : lootFunctionJson(x as LootFunction, v),
      };
    case "entry":
      return { json: entryJson(x as LootEntry, v) };
    case "snbt":
      return { json: typeof x === "string" ? x : toSnbt(x as NbtInput, v) };
    default:
      return undefined;
  }
}

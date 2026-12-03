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
export function textLikeJson(textLike: TextLike, version: VersionProfile): unknown {
  const lowering = { version: version };
  if (typeof textLike === "string") return { text: textLike };
  if (Array.isArray(textLike))
    return {
      text: "",
      extra: (textLike as readonly TellrawPart[]).map((part) => textJson(part, lowering)),
    };
  return textJson(textLike as TellrawPart, lowering);
}

/** `x` as JSON for a domain kind; `undefined` when `s` isn't one. */
export function domainJson(
  shape: Shape,
  x: unknown,
  version: VersionProfile,
): { json: unknown } | undefined {
  switch (shape.k) {
    case "text":
      return { json: textLikeJson(x as TextLike, version) };
    case "textString":
      return { json: JSON.stringify(textLikeJson(x as TextLike, version)) };
    case "click":
      return { json: dialogActionJson(x as ClickEvent) };
    case "stack":
      return { json: stackJson(asItem(x as ItemLike).state, version) };
    case "itemPredicate":
      return { json: itemPredicate(asItem(x as ItemLike), version) };
    case "components":
      return { json: itemComponents(asItem(x as ItemLike), version) };
    case "entity":
      return { json: renderEntitySpec(x as EntityPredicateSpec, version) };
    case "location":
      return { json: renderLocation(x as LocationSpec, version) };
    case "damageSource":
      return { json: renderDamageSource(x as DamageSourceSpec, version) };
    case "block":
      return { json: blockPredicate(x as BlockValue, version) };
    case "condition":
      return { json: predicateJson(x as Predicate, version) };
    case "conditionList":
      return { json: (x as Predicate[]).map((predicate) => predicateJson(predicate, version)) };
    case "conditions":
      // One condition from 26.3; a list of them before.
      return {
        json: atLeast(version, "26.3")
          ? predicateJson(x as Predicate, version)
          : [predicateJson(x as Predicate, version)],
      };
    case "function":
      return { json: lootFunctionJson(x as LootFunction, version) };
    case "modifier":
      return {
        json: Array.isArray(x)
          ? (x as LootFunction[]).map((lootFunction) => lootFunctionJson(lootFunction, version))
          : lootFunctionJson(x as LootFunction, version),
      };
    case "entry":
      return { json: entryJson(x as LootEntry, version) };
    case "snbt":
      return { json: typeof x === "string" ? x : toSnbt(x as NbtInput, version) };
    default:
      return undefined;
  }
}

// Condition JSON builders for world, block, item and score checks. `Predicate` wraps them.
import { renderValue } from "../render";
import type { VersionProfile } from "../../../../versions/profile";
import type { BlockValue } from "../../../values/block";
import type { Id } from "../../../values/id";
import type { ItemValue } from "../../../values/item";
import { PredicateRef } from "../../../values/predicate/ref";
import type {
  Bound,
  LocationSpec,
  PredicateJson,
  ScoreBound,
} from "../../../values/predicate/types";
import {
  CONDITION_TYPE_DATA_VERSION,
  INT_VALUE_CHECK_DATA_VERSION,
} from "./versions";
import { atLeast, bound, conditionKey, idStr, since } from "./common";
import { renderLocation } from "./location";
import { itemPredicate } from "../item/forms";

export const scoreValue = (
  name: string,
  objective: string,
  range: ScoreBound,
  v: VersionProfile,
): PredicateJson => {
  const modern = v.dataVersion >= INT_VALUE_CHECK_DATA_VERSION;
  return {
    ...conditionKey(v, modern ? "int_value_check" : "value_check"),
    value: {
      type: "minecraft:score",
      target: { type: "minecraft:fixed", name },
      score: objective,
    },
    [modern ? "test" : "range"]: range,
  };
};

export const blockState = (
  block: string | BlockValue,
  properties: Record<string, string> | undefined,
  v: VersionProfile,
): PredicateJson => {
  const id = typeof block === "string" ? idStr(block) : renderValue(block, v);
  const hasProps = properties && Object.keys(properties).length;
  if (v.dataVersion >= CONDITION_TYPE_DATA_VERSION) {
    return {
      ...conditionKey(v, "match_block"),
      blocks: id,
      ...(hasProps ? { state: properties } : {}),
    };
  }
  return {
    ...conditionKey(v, "block_state_property"),
    block: id,
    ...(hasProps ? { properties } : {}),
  };
};

export const location = (
  spec: LocationSpec,
  offset: [number, number, number] | undefined,
  v: VersionProfile,
): PredicateJson => ({
  ...conditionKey(v, "location_check"),
  ...(offset
    ? { offsetX: offset[0], offsetY: offset[1], offsetZ: offset[2] }
    : {}),
  predicate: renderLocation(spec, v),
});

export const matchTool = (
  item: ItemValue,
  v: VersionProfile,
): PredicateJson => ({
  ...conditionKey(v, "match_tool"),
  predicate: itemPredicate(item, v),
});

export const weather = (
  spec: { raining?: boolean; thundering?: boolean },
  v: VersionProfile,
): PredicateJson => ({ ...conditionKey(v, "weather_check"), ...spec });

export const randomChance = (
  chance: number,
  v: VersionProfile,
): PredicateJson => ({ ...conditionKey(v, "random_chance"), chance });

export const timeCheck = (
  spec: { value: Bound; period?: number; clock?: string | Id },
  v: VersionProfile,
): PredicateJson => {
  const out: PredicateJson = { ...conditionKey(v, "time_check") };
  if (atLeast(v, "26.1")) {
    if (spec.clock === undefined) {
      throw new Error(
        `Predicate timeCheck needs a clock on 26.1+ (the pack targets ${v.id})`,
      );
    }
    out.clock = idStr(spec.clock);
  } else if (spec.clock !== undefined) {
    since(v, "26.1", "timeCheck clock");
  }
  out.value = bound(spec.value);
  if (spec.period !== undefined) out.period = spec.period;
  return out;
};

export const environmentAttribute = (
  attribute: string | Id,
  value: unknown,
  v: VersionProfile,
): PredicateJson => {
  since(v, "26.1", "environmentAttribute");
  return {
    ...conditionKey(v, "environment_attribute_check"),
    attribute: idStr(attribute),
    value,
  };
};

export const reference = (
  ref: PredicateRef | Id | string,
  v: VersionProfile,
): PredicateJson => {
  const name = ref instanceof PredicateRef ? ref.id : idStr(ref);
  // 26.3 dropped `reference`; an id string is a valid term instead.
  return v.dataVersion >= CONDITION_TYPE_DATA_VERSION
    ? { ...conditionKey(v, "all_of"), terms: [name] }
    : { ...conditionKey(v, "reference"), name };
};

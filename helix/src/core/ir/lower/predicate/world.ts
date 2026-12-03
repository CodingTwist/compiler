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
  version: VersionProfile,
): PredicateJson => {
  const modern = version.dataVersion >= INT_VALUE_CHECK_DATA_VERSION;
  return {
    ...conditionKey(version, modern ? "int_value_check" : "value_check"),
    value: {
      type: "minecraft:score",
      target: { type: "minecraft:fixed", name },
      score: objective,
    },
    [modern ? "test" : "range"]: range,
  };
};

export const blockState = (
  block: BlockValue,
  properties: Record<string, string> | undefined,
  version: VersionProfile,
): PredicateJson => {
  const id = renderValue(block, version);
  const hasProps = properties && Object.keys(properties).length;
  if (version.dataVersion >= CONDITION_TYPE_DATA_VERSION) {
    return {
      ...conditionKey(version, "match_block"),
      blocks: id,
      ...(hasProps ? { state: properties } : {}),
    };
  }
  return {
    ...conditionKey(version, "block_state_property"),
    block: id,
    ...(hasProps ? { properties } : {}),
  };
};

export const location = (
  spec: LocationSpec,
  offset: [number, number, number] | undefined,
  version: VersionProfile,
): PredicateJson => ({
  ...conditionKey(version, "location_check"),
  ...(offset
    ? { offsetX: offset[0], offsetY: offset[1], offsetZ: offset[2] }
    : {}),
  predicate: renderLocation(spec, version),
});

export const matchTool = (
  item: ItemValue,
  version: VersionProfile,
): PredicateJson => ({
  ...conditionKey(version, "match_tool"),
  predicate: itemPredicate(item, version),
});

export const weather = (
  spec: { raining?: boolean; thundering?: boolean },
  version: VersionProfile,
): PredicateJson => ({ ...conditionKey(version, "weather_check"), ...spec });

export const randomChance = (
  chance: number,
  version: VersionProfile,
): PredicateJson => ({ ...conditionKey(version, "random_chance"), chance });

export const timeCheck = (
  spec: { value: Bound; period?: number; clock?: string | Id },
  version: VersionProfile,
): PredicateJson => {
  const out: PredicateJson = { ...conditionKey(version, "time_check") };
  if (atLeast(version, "26.1")) {
    if (spec.clock === undefined) {
      throw new Error(
        `Predicate timeCheck needs a clock on 26.1+ (the pack targets ${version.id})`,
      );
    }
    out.clock = idStr(spec.clock);
  } else if (spec.clock !== undefined) {
    since(version, "26.1", "timeCheck clock");
  }
  out.value = bound(spec.value);
  if (spec.period !== undefined) out.period = spec.period;
  return out;
};

export const environmentAttribute = (
  attribute: string | Id,
  value: unknown,
  version: VersionProfile,
): PredicateJson => {
  since(version, "26.1", "environmentAttribute");
  return {
    ...conditionKey(version, "environment_attribute_check"),
    attribute: idStr(attribute),
    value,
  };
};

export const reference = (
  ref: PredicateRef | Id | string,
  version: VersionProfile,
): PredicateJson => {
  const name = ref instanceof PredicateRef ? ref.id : idStr(ref);
  // 26.3 dropped `reference`; an id string is a valid term instead.
  return version.dataVersion >= CONDITION_TYPE_DATA_VERSION
    ? { ...conditionKey(version, "all_of"), terms: [name] }
    : { ...conditionKey(version, "reference"), name };
};

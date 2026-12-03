// Lowers a vanilla trigger's typed conditions to JSON, one field at a time from the generated schema.
import type { VersionProfile } from "../../../../versions/profile";
import type { BlockValue } from "../../../values/block";
import type { ItemValue } from "../../../values/item";
import { Predicate } from "../../../values/predicate";
import type {
  Bound,
  DamageSourceSpec,
  DamageSpec,
  DistanceSpec,
  EffectSpec,
  EntityPredicateSpec,
  IdList,
  LocationSpec,
} from "../../../values/predicate/types";
import type { TriggerField } from "../../../values/advancement/schema";
import {
  TRIGGERS,
  type TriggerConditions,
} from "../../../values/advancement/triggers.generated";
import { checkGate } from "../data-json";
import { itemPredicate } from "../item/forms";
import { bound, idList, idStr } from "../predicate/common";
import { renderDamage, renderDamageSource } from "../predicate/damage";
import { renderDistance, renderEffects } from "../predicate/entity";
import { renderLocation } from "../predicate/location";
import { atLeast } from "../since";
import { conditionField, entityField } from "./fields";

const camel = (key: string) =>
  key.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase());

const entity = (x: EntityPredicateSpec | Predicate, version: VersionProfile) =>
  x instanceof Predicate ? conditionField(x, version) : entityField(x, version);

/** One field as JSON under `key`; a block writes its `state` beside it. */
function fieldJson(
  field: TriggerField,
  x: unknown,
  key: string,
  single: boolean,
  version: VersionProfile,
): Record<string, unknown> {
  switch (field.kind) {
    case "entity":
      return { [key]: entity(x as EntityPredicateSpec | Predicate, version) };
    case "entities":
      return {
        [key]: (x as (EntityPredicateSpec | Predicate)[]).map((element) =>
          entity(element, version),
        ),
      };
    case "location": {
      const predicate =
        x instanceof Predicate ? x : Predicate.location(x as LocationSpec);
      return { [key]: conditionField(predicate, version) };
    }
    case "position":
      return { [key]: renderLocation(x as LocationSpec, version) };
    case "item":
      return { [key]: itemPredicate(x as ItemValue, version) };
    case "items":
      return { [key]: (x as ItemValue[]).map((i) => itemPredicate(i, version)) };
    case "bound":
      return { [key]: bound(x as Bound) };
    case "bounds": {
      const bounds = x as Record<string, Bound | undefined>;
      const out: Record<string, unknown> = {};
      for (const boundKey of field.keys ?? [])
        if (bounds[camel(boundKey)] !== undefined) out[boundKey] = bound(bounds[camel(boundKey)]!);
      return { [key]: out };
    }
    case "distance":
      return { [key]: renderDistance(x as DistanceSpec) };
    case "effects":
      return { [key]: renderEffects(x as EffectSpec[]) };
    case "damage":
      return { [key]: renderDamage(x as DamageSpec, version) };
    case "damageSource":
      return { [key]: renderDamageSource(x as DamageSourceSpec, version) };
    case "int":
      return { [key]: x };
    case "id":
      return { [key]: idsJson(x as IdList, key, single, version) };
    case "potion":
      // A bare potion id before 26.3; a potions predicate since.
      return atLeast(version, "26.3")
        ? { [key]: { potions: idList(x as IdList, version, key) } }
        : { [key]: idsJson(x as IdList, key, true, version) };
    case "block": {
      const block = x as BlockValue;
      const states = Object.entries(block.states);
      if (states.length && field.stateSince)
        checkGate({ since: field.stateSince }, `${key} states`, version);
      return {
        [key]: block.baseId(),
        ...(states.length
          ? {
              state: Object.fromEntries(states.map(([prop, value]) => [prop, String(value)])),
            }
          : {}),
      };
    }
  }
}

/** One id, or (where the key takes them) a list or tag. */
function idsJson(
  x: IdList,
  key: string,
  single: boolean,
  version: VersionProfile,
): string | string[] {
  if (!single) return idList(x, version, key);
  if (Array.isArray(x))
    throw new Error(`${key} takes one id on ${version.id}, not a list`);
  return idStr(x);
}

/** `id`'s conditions as JSON for `v`, keys renamed and gates checked per version. */
export function conditionsJson(
  id: keyof TriggerConditions,
  conditions: Record<string, unknown>,
  version: VersionProfile,
): Record<string, unknown> {
  const schema = TRIGGERS[id];
  checkGate(schema, `trigger minecraft:${id}`, version);
  const out: Record<string, unknown> = {};
  for (const field of schema.fields) {
    const x = conditions[field.name];
    if (x === undefined) continue;
    checkGate(field, `minecraft:${id} condition ${field.name}`, version);
    const old = field.was !== undefined && !atLeast(version, field.was.until);
    Object.assign(
      out,
      fieldJson(field, x, old ? field.was!.key : field.key, old || !field.list, version),
    );
  }
  return out;
}

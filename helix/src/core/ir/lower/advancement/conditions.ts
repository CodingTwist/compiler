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

const camel = (k: string) =>
  k.replace(/_(\w)/g, (_, c: string) => c.toUpperCase());

const entity = (x: EntityPredicateSpec | Predicate, v: VersionProfile) =>
  x instanceof Predicate ? conditionField(x, v) : entityField(x, v);

/** One field as JSON under `key`; a block writes its `state` beside it. */
function fieldJson(
  f: TriggerField,
  x: unknown,
  key: string,
  single: boolean,
  v: VersionProfile,
): Record<string, unknown> {
  switch (f.kind) {
    case "entity":
      return { [key]: entity(x as EntityPredicateSpec | Predicate, v) };
    case "entities":
      return {
        [key]: (x as (EntityPredicateSpec | Predicate)[]).map((e) =>
          entity(e, v),
        ),
      };
    case "location": {
      const p =
        x instanceof Predicate ? x : Predicate.location(x as LocationSpec);
      return { [key]: conditionField(p, v) };
    }
    case "position":
      return { [key]: renderLocation(x as LocationSpec, v) };
    case "item":
      return { [key]: itemPredicate(x as ItemValue, v) };
    case "items":
      return { [key]: (x as ItemValue[]).map((i) => itemPredicate(i, v)) };
    case "bound":
      return { [key]: bound(x as Bound) };
    case "bounds": {
      const b = x as Record<string, Bound | undefined>;
      const out: Record<string, unknown> = {};
      for (const k of f.keys ?? [])
        if (b[camel(k)] !== undefined) out[k] = bound(b[camel(k)]!);
      return { [key]: out };
    }
    case "distance":
      return { [key]: renderDistance(x as DistanceSpec) };
    case "effects":
      return { [key]: renderEffects(x as EffectSpec[]) };
    case "damage":
      return { [key]: renderDamage(x as DamageSpec, v) };
    case "damageSource":
      return { [key]: renderDamageSource(x as DamageSourceSpec, v) };
    case "int":
      return { [key]: x };
    case "id":
      return { [key]: idsJson(x as IdList, key, single, v) };
    case "potion":
      // A bare potion id before 26.3; a potions predicate since.
      return atLeast(v, "26.3")
        ? { [key]: { potions: idList(x as IdList, v, key) } }
        : { [key]: idsJson(x as IdList, key, true, v) };
    case "block": {
      const block = x as BlockValue;
      const states = Object.entries(block.states);
      if (states.length && f.stateSince)
        checkGate({ since: f.stateSince }, `${key} states`, v);
      return {
        [key]: block.baseId(),
        ...(states.length
          ? {
              state: Object.fromEntries(states.map(([k, s]) => [k, String(s)])),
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
  v: VersionProfile,
): string | string[] {
  if (!single) return idList(x, v, key);
  if (Array.isArray(x))
    throw new Error(`${key} takes one id on ${v.id}, not a list`);
  return idStr(x);
}

/** `id`'s conditions as JSON for `v`, keys renamed and gates checked per version. */
export function conditionsJson(
  id: keyof TriggerConditions,
  conditions: Record<string, unknown>,
  v: VersionProfile,
): Record<string, unknown> {
  const schema = TRIGGERS[id];
  checkGate(schema, `trigger minecraft:${id}`, v);
  const out: Record<string, unknown> = {};
  for (const f of schema.fields) {
    const x = conditions[f.name];
    if (x === undefined) continue;
    checkGate(f, `minecraft:${id} condition ${f.name}`, v);
    const old = f.was !== undefined && !atLeast(v, f.was.until);
    Object.assign(
      out,
      fieldJson(f, x, old ? f.was!.key : f.key, old || !f.list, v),
    );
  }
  return out;
}

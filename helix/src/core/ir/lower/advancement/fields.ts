// Advancement entity and condition-list fields, whose shape changed in 26.3.
import type { VersionProfile } from "../../../../versions/profile";
import { EntityPredicateSpec, Predicate } from "../../../values/predicate";
import { predicateJson } from "../predicate";
import { PREDICATE_FIELDS_DATA_VERSION } from "./versions";

/** Whether `version` has the 26.3 single-condition advancement fields. */
export const singleCondition = (version: VersionProfile): boolean =>
  version.dataVersion >= PREDICATE_FIELDS_DATA_VERSION;

/**
 * An advancement entity field (`player`, `entity`) matching `spec`.
 * Before 26.3 it takes the bare entity predicate; since, one condition.
 */
export function entityField(
  spec: EntityPredicateSpec,
  version: VersionProfile,
): Record<string, unknown> {
  const json = predicateJson(Predicate.entity(spec, "this"), version);
  return singleCondition(version)
    ? json
    : (json.predicate as Record<string, unknown>);
}

/** An advancement condition-list field: a list before 26.3, one condition since. */
export function conditionField(predicate: Predicate, version: VersionProfile): unknown {
  const json = predicateJson(predicate, version);
  return singleCondition(version) ? json : [json];
}

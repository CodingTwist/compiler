// The shape of `TRIGGERS` in triggers.generated.ts: how each trigger's conditions become JSON.
import type { McVersion } from "../entity-nbt/fields";

/** How a condition field is lowered; one lowerer per kind in `ir/lower/advancement/`. */
export type TriggerFieldKind =
  | "entity"
  | "entities"
  | "location"
  | "position"
  | "item"
  | "items"
  | "bound"
  | "bounds"
  | "distance"
  | "effects"
  | "damage"
  | "damageSource"
  | "block"
  | "id"
  | "potion"
  | "int";

/** One condition field of a trigger. */
export interface TriggerField {
  /** Author-facing camelCase name. */
  readonly name: string;
  /** JSON key. */
  readonly key: string;
  readonly kind: TriggerFieldKind;
  /** The key accepts a list (or tag) of ids. */
  readonly list?: boolean;
  /** Bound keys, for `bounds`. */
  readonly keys?: readonly string[];
  /** The key's old name, used before `until`. */
  readonly was?: { readonly key: string; readonly until: McVersion };
  readonly since?: McVersion;
  readonly until?: McVersion;
  /** A `block` field's `state` key only exists from here. */
  readonly stateSince?: McVersion;
}

/** One trigger: the versions it exists on and its condition fields. */
export interface TriggerSchema {
  readonly since?: McVersion;
  readonly until?: McVersion;
  readonly fields: readonly TriggerField[];
}

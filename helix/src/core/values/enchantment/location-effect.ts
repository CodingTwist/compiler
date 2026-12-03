import type { Attribute } from "../resource.generated";
import type { Id } from "../id";
import type { ModifierOperation } from "../attribute-modifier";
import { jsonKind, type JsonValue } from "../json-value";
import type { EntityEffect } from "./entity-effect";
import type { LevelBased } from "./level-based";

/** An attribute modifier an enchantment adds while it applies; `id` gets the slot name added. */
export interface AttributeEffect {
  readonly attribute: Attribute;
  readonly id: Id;
  readonly amount: LevelBased;
  readonly operation: ModifierOperation;
}

/**
 * Acts where an entity is, for `locationChanged`: any {@link EntityEffect}, or an attribute
 * modifier that's taken off again when the location stops matching.
 */
export type LocationEffect = EntityEffect | JsonValue<"location_effect">;

const make = jsonKind<"location_effect">();

export const LocationEffect = {
  /** Runs each in order. */
  allOf: (effects: readonly LocationEffect[]) => make("all_of", { effects }),
  attribute: (effect: AttributeEffect) => make("attribute", { ...effect }),
};

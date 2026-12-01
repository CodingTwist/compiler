import type { Id } from "./id";
import { round6 } from "./transform-math";

/** How a modifier combines with the attribute's value. */
export type ModifierOperation =
  | "add_value"
  | "add_multiplied_base"
  | "add_multiplied_total";

/**
 * A named change to an attribute: `id`, `amount` and how it combines.
 *
 * Build one with `AttributeModifier.add/multiplyBase/multiplyTotal/scale`, then pass it to
 * `target.attribute(attr).apply(...)`.
 */
export class AttributeModifierValue {
  constructor(
    public readonly id: Id,
    public readonly amount: number,
    public readonly operation: ModifierOperation,
  ) {}
}

export type AttributeModifier = AttributeModifierValue;

export const AttributeModifier = {
  /** Adds `amount` to the value (`add_value`). */
  add: (id: Id, amount: number) =>
    new AttributeModifierValue(id, amount, "add_value"),
  /** Adds `amount x base` (`add_multiplied_base`). */
  multiplyBase: (id: Id, amount: number) =>
    new AttributeModifierValue(id, amount, "add_multiplied_base"),
  /** Multiplies the total by `1 + amount` (`add_multiplied_total`). */
  multiplyTotal: (id: Id, amount: number) =>
    new AttributeModifierValue(id, amount, "add_multiplied_total"),
  /** Makes the base count `factor` times, e.g. `0.85` for 15% slower. */
  scale: (id: Id, factor: number) =>
    new AttributeModifierValue(id, round6(factor - 1), "add_multiplied_base"),
};

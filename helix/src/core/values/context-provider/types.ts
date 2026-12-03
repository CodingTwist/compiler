// The `/compute` provider value types: a tree of fields the IR turns into JSON.
import type { Score } from "../../frontend/nodes/score";
import { LoweredValue } from "../value";

/** One field of a provider's JSON object. */
export type ProviderField =
  | { kind: "json"; value: unknown }
  | { kind: "operand"; value: number | ProviderBase }
  | { kind: "operands"; value: (number | ProviderBase)[] }
  | { kind: "holder"; score: Score };

/** A provider's JSON: its fields in order, or raw JSON. */
export type ProviderNode =
  | { kind: "fields"; fields: Record<string, ProviderField> }
  | { kind: "raw"; json: unknown };

export abstract class ProviderBase extends LoweredValue {
  constructor(readonly node: ProviderNode) {
    super();
  }
}

/** An integer-valued `/compute` expression (`minecraft:context_int_provider`). */
export class ContextIntProvider extends ProviderBase {
  // Brand so int and float providers can't be swapped by accident.
  declare private readonly __int: void;
}

/** A float-valued `/compute` expression (`minecraft:context_float_provider`). */
export class ContextFloatProvider extends ProviderBase {
  declare private readonly __float: void;
}

/** Anywhere an int operand is accepted: a bare number is a constant. */
export type IntRef = number | ContextIntProvider;
/** Anywhere a float operand is accepted: a bare number is a constant. */
export type FloatRef = number | ContextFloatProvider;

/** A literal field value. */
export const lit = (value: unknown): ProviderField => ({ kind: "json", value });
/** An operand field. */
export const op = (value: number | ProviderBase): ProviderField => ({
  kind: "operand",
  value,
});

/** A provider node from its fields; `undefined` fields are left out. */
export function fields(
  given: Record<string, ProviderField | undefined>,
): ProviderNode {
  const out: Record<string, ProviderField> = {};
  for (const [key, value] of Object.entries(given)) if (value !== undefined) out[key] = value;
  return { kind: "fields", fields: out };
}

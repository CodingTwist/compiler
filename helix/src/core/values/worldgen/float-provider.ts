import { jsonKind, type JsonValue } from "../json-value";

/** A float the game picks each time: a number is constant. Flat form, so 1.20.5+. */
export type FloatProvider = number | JsonValue<"float_provider">;

const make = jsonKind<"float_provider">();
const flat = { since: "1.20.5" } as const;

export const FloatProvider = {
  constant: (value: number) => make("constant", { value }, flat),
  /** From `minInclusive` up to, not including, `maxExclusive`. */
  uniform: (minInclusive: number, maxExclusive: number) =>
    make("uniform", { minInclusive, maxExclusive }, flat),
  /** A normal distribution, clamped to `min..max`. */
  clampedNormal: (fields: {
    mean: number;
    deviation: number;
    min: number;
    max: number;
  }) => make("clamped_normal", fields, flat),
  /** Even odds across the middle `plateau`, falling off to `min` and `max`. */
  trapezoid: (fields: { min: number; max: number; plateau: number }) =>
    make("trapezoid", fields, flat),
};

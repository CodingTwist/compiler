import { jsonKind, type JsonValue } from "../json-value";

/** A number that can grow with the enchantment's level: a plain number is the same at every level. */
export type LevelBased = number | JsonValue<"level_based">;

const make = jsonKind<"level_based">();

export const LevelBased = {
  /** `base` at level 1, plus `perLevelAboveFirst` for each level above. */
  linear: (base: number, perLevelAboveFirst: number) =>
    make("linear", { base, perLevelAboveFirst }),
  clamped: (value: LevelBased, min: number, max: number) =>
    make("clamped", { value, min, max }),
  /** `base` to the power `power`. */
  exponent: (base: LevelBased, power: LevelBased) =>
    make("exponent", { base, power }, { since: "1.21.11" }),
  fraction: (numerator: LevelBased, denominator: LevelBased) =>
    make("fraction", { numerator, denominator }),
  /** The level squared, plus `added`. */
  levelsSquared: (added: number) => make("levels_squared", { added }),
  /** `values[level - 1]`, or `fallback` past the end. */
  lookup: (values: readonly LevelBased[], fallback: LevelBased) =>
    make("lookup", { values, fallback }),
};

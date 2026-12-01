import { jsonKind, type JsonValue } from "../json-value";
import type { LevelBased } from "./level-based";

/** Changes a number the game asks for, such as damage or arrows used. */
export type ValueEffect = JsonValue<"value_effect">;

const make = jsonKind<"value_effect">();

export const ValueEffect = {
  add: (value: LevelBased) => make("add", { value }),
  set: (value: LevelBased) => make("set", { value }),
  multiply: (factor: LevelBased) => make("multiply", { factor }),
  /** Takes 1 off for each of the value's units that passes a `chance` roll. */
  removeBinomial: (chance: LevelBased) => make("remove_binomial", { chance }),
  /** Runs each in order. */
  allOf: (effects: readonly ValueEffect[]) => make("all_of", { effects }),
  /** `base` to the power `exponent`. */
  exponential: (base: LevelBased, exponent: LevelBased) =>
    make("exponential", { base, exponent }, { since: "1.21.11" }),
};

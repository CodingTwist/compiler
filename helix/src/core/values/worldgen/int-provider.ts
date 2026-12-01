import { jsonKind, type JsonValue } from "../json-value";

/** An integer the game picks each time: a number is constant. Flat form, so 1.20.5+. */
export type IntProvider = number | JsonValue<"int_provider">;

const make = jsonKind<"int_provider">();
const flat = { since: "1.20.5" } as const;

export const IntProvider = {
  constant: (value: number) => make("constant", { value }, flat),
  uniform: (minInclusive: number, maxInclusive: number) =>
    make("uniform", { minInclusive, maxInclusive }, flat),
  /** Weighted towards `minInclusive`. */
  biasedToBottom: (minInclusive: number, maxInclusive: number) =>
    make("biased_to_bottom", { minInclusive, maxInclusive }, flat),
  /** Weighted further towards `minInclusive`. */
  veryBiasedToBottom: (minInclusive: number, maxInclusive: number) =>
    make(
      "very_biased_to_bottom",
      { minInclusive, maxInclusive },
      { since: "26.3" },
    ),
  /** `source`, clamped to `minInclusive..maxInclusive`. */
  clamped: (f: {
    source: IntProvider;
    minInclusive: number;
    maxInclusive: number;
  }) => make("clamped", f, flat),
  /** A normal distribution, clamped to `minInclusive..maxInclusive`. */
  clampedNormal: (f: {
    mean: number;
    deviation: number;
    minInclusive: number;
    maxInclusive: number;
  }) => make("clamped_normal", f, flat),
  /** Picks one of `distribution` by weight. */
  weightedList: (
    distribution: readonly { weight: number; data: IntProvider }[],
  ) => make("weighted_list", { distribution }, flat),
  /** Even odds across the middle `plateau`, falling off to `min` and `max`. */
  trapezoid: (f: { min: number; max: number; plateau: number }) =>
    make("trapezoid", f, { since: "26.1" }),
};

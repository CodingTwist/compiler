import { JsonValue } from "../json-value";

/** Noise settings for a noise block-state provider. The format changed in 26.3. */
export type Noise = JsonValue<"noise">;

export const Noise = {
  /** 26.3+. Amplitudes default to 1, octaves to 1, and it normalizes unless told not to. */
  of: (fields: {
    baseOctave: number;
    baseAmplitude?: number;
    octaveCount?: number;
    normalize?: boolean;
    amplitudeModifiers?: readonly number[];
  }): Noise => new JsonValue<"noise">(undefined, fields, { since: "26.3" }),
  /** Before 26.3: one amplitude per octave, from `firstOctave` up. */
  legacy: (firstOctave: number, amplitudes: readonly number[]): Noise =>
    new JsonValue<"noise">(
      undefined,
      { firstOctave, amplitudes },
      { until: "26.3" },
      { verbatim: true },
    ),
};

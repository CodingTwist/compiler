// Common score scales for `score.scaled(k)`.

/** Stored units per real unit, for `score.scaled(Unit.MM)`. */
export const Unit = {
  /** Decimetres: 10 per block. */
  DM: 10,
  /** Centimetres: 100 per block. */
  CM: 100,
  /** Millimetres: 1000 per block. */
  MM: 1000,
  /** Milliseconds: 1000 per second. */
  MS: 1000,
  /** Thousandths, for values with no unit. */
  THOUSANDTHS: 1000,
  /** Ten-thousandths, for values with no unit. */
  TEN_THOUSANDTHS: 10000,
  /** Hundred-thousandths, for values with no unit. */
  HUNDRED_THOUSANDTHS: 100000,
} as const;

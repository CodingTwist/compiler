/** A typed value that renders to one command token the same way on every version. */
export interface CommandValue {
  render(): string;
  /**
   * What the value points at: only the executing entity, or something every entity shares.
   * Values that point at neither leave it out.
   */
  reach?(): "self" | "world";
}

/** A value that is input only; the IR (`ir/lower/`) renders it for each version. */
export abstract class LoweredValue {
  /** Tells lowered values apart from plain objects (e.g. NBT compounds). */
  protected readonly lowered = true;
}

/** A builder argument: a typed value, or a raw primitive passed through as-is. */
export type ArgInput = CommandValue | LoweredValue | string | number | boolean;

/** @internal */
export function isCommandValue(x: unknown): x is CommandValue {
  return (
    typeof x === "object" &&
    x !== null &&
    typeof (x as CommandValue).render === "function"
  );
}

/**
 * Whether the IR renders `x`. Checks the marker rather than the class, so a value that
 * must extend something else (e.g. a particle id with options) can opt in.
 * @internal
 */
export const isLowered = (x: unknown): boolean =>
  typeof x === "object" && x !== null && "lowered" in x;

// Typed SNBT numbers (`1.0f`, `64b`...) and int arrays.

/**
 * A number with an SNBT type suffix (`0.0f`, `64b`...). Use {@link Float}, {@link Double} and
 * friends.
 */
export class NbtNum {
  constructor(
    readonly value: number,
    readonly suffix: "" | "b" | "s" | "l" | "f" | "d",
    /** Force a decimal point even on whole numbers (`0` -> `0.0f`). */
    private readonly decimal = false,
  ) {}

  render(): string {
    let text = String(this.value);
    if (this.decimal && Number.isInteger(this.value)) text = `${text}.0`;
    return text + this.suffix;
  }
}

/** `1.0f` - a 32-bit float (decimal point always emitted). */
export const Float = (value: number): NbtNum => new NbtNum(value, "f", true);
/** `1.0d` - a 64-bit double (decimal point always emitted). */
export const Double = (value: number): NbtNum => new NbtNum(value, "d", true);
/** `1b` - a byte (also how booleans are commonly written). */
export const Byte = (value: number): NbtNum => new NbtNum(value, "b");
/** `1s` - a short. */
export const Short = (value: number): NbtNum => new NbtNum(value, "s");
/** `1l` - a long. */
export const Long = (value: number): NbtNum => new NbtNum(value, "l");

/** A typed NBT array: `[B;...]` bytes, `[I;...]` ints (UUIDs, block positions), `[L;...]` longs. */
export class NbtArray {
  constructor(
    readonly type: "B" | "I" | "L",
    private readonly values: readonly number[],
  ) {}
  render(): string {
    return `[${this.type};${this.values.join(",")}]`;
  }
  /** JSON has no typed arrays, so JSON files get a plain list. */
  toJSON(): readonly number[] {
    return this.values;
  }
}

/** `[I;1,2,3]`: an int array, used for UUIDs and block positions. */
export const IntArray = (values: readonly number[]): NbtArray =>
  new NbtArray("I", values);

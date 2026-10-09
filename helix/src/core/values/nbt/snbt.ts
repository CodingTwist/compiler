// The `Nbt` value: a JS value the IR serializes to SNBT for each version.
import { CommandValue, isCommandValue, LoweredValue } from "../value";
import { NbtIntArray, NbtNum } from "./numbers";

/**
 * Values the SNBT serializer accepts: primitives, arrays, objects, typed numbers, or any
 * `CommandValue`.
 */
export type NbtInput =
  | string
  | number
  | boolean
  | NbtNum
  | NbtIntArray
  | CommandValue
  | LoweredValue
  | NbtInput[]
  | { [key: string]: NbtInput };

/**
 * SNBT, serialized from a JS value at codegen:
 *
 *   Nbt({ NoAI: Byte(1) })           -> "{NoAI:1b}"
 *   Nbt({ Pos: [Float(0.5), ...] })  -> "{Pos:[0.5f,...]}"
 */
export class NbtValue extends LoweredValue {
  constructor(readonly value: NbtInput) {
    super();
  }

  /** The top-level keys of a compound, or `undefined` for raw SNBT or anything else. */
  keys(): string[] | undefined {
    const v = this.value;
    if (
      typeof v !== "object" ||
      v === null ||
      Array.isArray(v) ||
      v instanceof NbtNum ||
      v instanceof NbtIntArray ||
      v instanceof LoweredValue ||
      isCommandValue(v)
    ) {
      return undefined;
    }
    return Object.entries(v).flatMap(([k, x]) => (x === undefined ? [] : [k]));
  }
}

export type Nbt = NbtValue;
/** An NBT compound or value, e.g. `Nbt({ Health: Float(20) })`; it renders for the target version. */
export const Nbt = (value: NbtInput): NbtValue => new NbtValue(value);

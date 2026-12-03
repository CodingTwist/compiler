// NBT paths (`Inventory[0].id`).
import { CommandValue } from "../value";
import { NbtNum } from "./numbers";

/** A value in a path filter or item-model match: primitives, typed numbers, lists and compounds. */
export type PlainNbt =
  | string
  | number
  | boolean
  | NbtNum
  | PlainNbt[]
  | { [key: string]: PlainNbt | undefined };

const BARE = /^[A-Za-z0-9_+-]+$/;
const key = (field: string) => (BARE.test(field) ? field : JSON.stringify(field));

/**
 * SNBT for a value that's the same on every version.
 * @internal
 */
export function plainSnbt(nbt: PlainNbt): string {
  if (nbt instanceof NbtNum) return nbt.render();
  if (typeof nbt === "string") return JSON.stringify(nbt);
  if (typeof nbt !== "object") return String(nbt);
  if (Array.isArray(nbt)) return `[${nbt.map(plainSnbt).join(",")}]`;
  const fields = Object.entries(nbt).filter(([, x]) => x !== undefined);
  return `{${fields.map(([field, x]) => `${key(field)}:${plainSnbt(x!)}`).join(",")}}`;
}

/**
 * An NBT path (`nbt_path`), rendered verbatim:
 *
 *   NbtPath("Inventory[0].id")  -> "Inventory[0].id"
 */
export class NbtPathValue implements CommandValue {
  constructor(private readonly path: string) {}
  render(): string {
    return this.path;
  }

  /** Indexes into a list: `Path.Entity.Pos.index(1)` -> `Pos[1]`. Returns a new path. */
  index(i: number): NbtPathValue {
    return new NbtPathValue(`${this.path}[${i}]`);
  }

  /** Descend into a compound tag: `Path.Player.abilities.child("mayfly")`. Quotes keys like `minecraft:custom_data`. */
  child(name: string): NbtPathValue {
    return new NbtPathValue(
      this.path ? `${this.path}.${key(name)}` : key(name),
    );
  }

  /** The list elements that match `filter`: `NbtPath("Items").where({ Slot: Byte(3) })` -> `Items[{Slot:3b}]`. */
  where(filter: { [key: string]: PlainNbt }): NbtPathValue {
    return new NbtPathValue(`${this.path}[${plainSnbt(filter)}]`);
  }

  /** Every element of the list: `Items[]`. */
  all(): NbtPathValue {
    return new NbtPathValue(`${this.path}[]`);
  }

  /** Whether this path is `other` or inside it: `Pos[1]` is within `Pos`. */
  within(other: NbtPathValue): boolean {
    const rest = this.path.slice(other.path.length);
    return (
      this.path.startsWith(other.path) && (rest === "" || /^[.[{]/.test(rest))
    );
  }
}

export type NbtPath = NbtPathValue;
/** An NBT path, e.g. `NbtPath("Inventory[0].id")`. `Path.Entity.*` has typed ones. */
export const NbtPath = (path: string): NbtPathValue => new NbtPathValue(path);

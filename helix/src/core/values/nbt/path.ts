// NBT paths (`Inventory[0].id`).
import { CommandValue } from "../value";
import { NbtNum } from "./numbers";
import type { FieldSpec } from "../entity-nbt/fields";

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
 * One piece of a path: literal text (with its own `.`/`[...]`), or a schema field whose key
 * the IR picks per version.
 * @internal
 */
export type PathPart = string | FieldSpec<never>;

/**
 * An NBT path (`nbt_path`), such as `Inventory[0].id`.
 *
 * Authors get one from a typed view (`sel.data.as(Entity).pos`), never from a string.
 */
export class NbtPathValue implements CommandValue {
  /** @internal */
  readonly parts: readonly PathPart[];
  /** @internal */
  constructor(path: string | readonly PathPart[]) {
    this.parts = typeof path === "string" ? (path ? [path] : []) : path;
  }

  /** The path with each field's modern key. Commands render it per version instead. */
  render(): string {
    return renderParts(this.parts, (spec) => spec.key);
  }

  private with(part: PathPart): NbtPathValue {
    return new NbtPathValue([...this.parts, part]);
  }

  /** Indexes into a list: `Pos` -> `Pos[1]`. Returns a new path. */
  index(i: number): NbtPathValue {
    return this.with(`[${i}]`);
  }

  /** Descend into a compound tag: `Path.Player.abilities.child("mayfly")`. Quotes keys like `minecraft:custom_data`. */
  child(name: string): NbtPathValue {
    return this.with(this.parts.length ? `.${key(name)}` : key(name));
  }

  /**
   * Descend into a schema field, whose key can differ by version.
   * @internal
   */
  childField(spec: FieldSpec<never>): NbtPathValue {
    return this.with(spec);
  }

  /** The list elements that match `filter`: `Items` with `{ Slot: Byte(3) }` -> `Items[{Slot:3b}]`. */
  where(filter: { [key: string]: PlainNbt }): NbtPathValue {
    return this.with(`[${plainSnbt(filter)}]`);
  }

  /** Every element of the list: `Items[]`. */
  all(): NbtPathValue {
    return this.with("[]");
  }

  /** Whether this path is `other` or inside it: `Pos[1]` is within `Pos`. */
  within(other: NbtPathValue): boolean {
    const path = this.render();
    const prefix = other.render();
    const rest = path.slice(prefix.length);
    return path.startsWith(prefix) && (rest === "" || /^[.[{]/.test(rest));
  }
}

/**
 * Joins path parts, asking `keyOf` for each field's key.
 * @internal
 */
export function renderParts(
  parts: readonly PathPart[],
  keyOf: (spec: FieldSpec<never>) => string,
): string {
  let out = "";
  for (const part of parts) {
    if (typeof part === "string") out += part;
    else out += (out ? "." : "") + key(keyOf(part));
  }
  return out;
}

/** An NBT path, such as `Inventory[0].id`; authors reach one through a typed view. */
export type NbtPath = NbtPathValue;
/** An NBT path from a string; exported only through `helix/internal`. */
export const NbtPath = (path: string): NbtPathValue => new NbtPathValue(path);

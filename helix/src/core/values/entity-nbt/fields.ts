// Field specs: how one camelCase field maps to SNBT keys, and on which versions.
import { Byte, Double, Float } from "../nbt";
import type { NbtInput } from "../nbt";
import type { ItemValue } from "../item";
import type { BlockValue } from "../block";
import type { TextComponent } from "../item/state";
import { LoweredValue } from "../value";
import type { EntityNbtSchema } from "./define";
// The versions the schemas mention. Generated with them.
import type { DV } from "../entity-versions.generated";

export type McVersion = keyof typeof DV;

/**
 * One field's SNBT key, the versions it exists on, and how its value is encoded. The IR
 * picks the key and drops absent fields for each version.
 */
export interface FieldSpec<T> {
  /** The modern vanilla key. */
  key: string;
  /** JS value -> NBT value. Defaults to passing the value straight through. */
  encode?: (value: T) => NbtInput;
  /** The older spelling (and encoding), used on versions before `until`. */
  was?: { key: string; until: McVersion; encode?: (value: T) => NbtInput };
  /** The field does not exist before this version, and is dropped rather than emitted. */
  since?: McVersion;
  /** The field was removed at this version, and is dropped from it on. */
  until?: McVersion;
}

/** The ordinary field: one key, optionally renamed at or introduced at a version. */
export function field<T>(spec: FieldSpec<T>): FieldSpec<T> {
  return spec;
}

export const asByte = (v: boolean): NbtInput => Byte(v ? 1 : 0);
export const asDoubles = (v: readonly number[]): NbtInput => v.map(Double);
export const asFloats = (v: readonly number[]): NbtInput => v.map(Float);
export const asList = (v: readonly NbtInput[]): NbtInput => [...v];

/** Slot -> item, for the 1.21.5+ `equipment` compound. An {@link Item} goes in whole. */
export type EquipmentInput = Partial<
  Record<
    | "mainhand"
    | "offhand"
    | "head"
    | "chest"
    | "legs"
    | "feet"
    | "body"
    | "saddle",
    ItemValue | NbtInput
  >
>;

export const asEquipment = (v: EquipmentInput): NbtInput =>
  Object.fromEntries(
    Object.entries(v).map(([slot, item]) => [
      slot,
      // Duck-typed so this file doesn't import the whole item graph.
      typeof (item as ItemValue)?.stackNbt === "function"
        ? (item as ItemValue).stackNbt()
        : (item as NbtInput),
    ]),
  );

/** A text field (name, sign line, display text): a JSON string before 1.21.5, a text compound after. */
export class NbtText extends LoweredValue {
  constructor(readonly text: TextComponent) {
    super();
  }
}

export const asText = (v: TextComponent): NbtInput => new NbtText(v);

/** A field that is itself a typed compound, e.g. `VillagerData`. */
export class NestedNbt extends LoweredValue {
  constructor(
    readonly schema: Record<string, FieldSpec<never>>,
    readonly fields: Record<string, unknown>,
  ) {
    super();
  }
}

export const nested =
  <F extends object>(schema: EntityNbtSchema<F>) =>
  (value: F): NbtInput =>
    new NestedNbt(
      schema as unknown as Record<string, FieldSpec<never>>,
      value as Record<string, unknown>,
    );

/** A block as a `block_state` compound: `{Name, Properties}`, or `{id, properties}` from 26.3. */
export class BlockStateNbt extends LoweredValue {
  constructor(readonly block: BlockValue) {
    super();
  }
}

export const asBlockState = (b: BlockValue): NbtInput => new BlockStateNbt(b);

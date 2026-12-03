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

/** A schema field: its NBT key, an optional encoder, and the versions it exists in. */
export function field<T>(spec: FieldSpec<T>): FieldSpec<T> {
  return spec;
}

/** @internal */
export const asByte = (value: boolean): NbtInput => Byte(value ? 1 : 0);
/** @internal */
export const asDoubles = (values: readonly number[]): NbtInput => values.map(Double);
/** @internal */
export const asFloats = (values: readonly number[]): NbtInput => values.map(Float);
/** @internal */
export const asList = (values: readonly NbtInput[]): NbtInput => [...values];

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

/** @internal */
export const asEquipment = (equipment: EquipmentInput): NbtInput =>
  Object.fromEntries(
    Object.entries(equipment).map(([slot, item]) => [
      slot,
      // Duck-typed so this file doesn't import the whole item graph.
      typeof (item as ItemValue)?.stackNbt === "function"
        ? (item as ItemValue).stackNbt()
        : (item as NbtInput),
    ]),
  );

/**
 * A text field (name, sign line, display text): a JSON string before 1.21.5, a text compound after.
 * @internal
 */
export class NbtText extends LoweredValue {
  constructor(readonly text: TextComponent) {
    super();
  }
}

/** @internal */
export const asText = (text: TextComponent): NbtInput => new NbtText(text);

/**
 * A field that is itself a typed compound, e.g. `VillagerData`.
 * @internal
 */
export class NestedNbt extends LoweredValue {
  constructor(
    readonly schema: Record<string, FieldSpec<never>>,
    readonly fields: Record<string, unknown>,
  ) {
    super();
  }
}

/** @internal */
export const nested =
  <F extends object>(schema: EntityNbtSchema<F>) =>
  (value: F): NbtInput =>
    new NestedNbt(
      schema as unknown as Record<string, FieldSpec<never>>,
      value as Record<string, unknown>,
    );

/**
 * A block as a `block_state` compound: `{Name, Properties}`, or `{id, properties}` from 26.3.
 * @internal
 */
export class BlockStateNbt extends LoweredValue {
  constructor(readonly block: BlockValue) {
    super();
  }
}

/** @internal */
export const asBlockState = (block: BlockValue): NbtInput => new BlockStateNbt(block);

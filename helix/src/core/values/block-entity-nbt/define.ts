// `defineBlockEntityNbt`: a typed block-entity NBT factory from a field schema.
import { BlockEntityNbtValue } from "./value";
import type { FieldSpec } from "./fields";
import type { NbtFactory } from "../entity-nbt/define";

/** One {@link FieldSpec} per author-facing field of `F`. */
export type BlockEntityNbtSchema<F> = {
  readonly [K in keyof F]-?: FieldSpec<NonNullable<F[K]>>;
};

/** A {@link BlockEntityNbtValue} whose schema named its block_entity_type. */
export interface IdentifiedBlockEntityNbt extends BlockEntityNbtValue {
  readonly blockEntityType: string;
}

/**
 * Builds a typed block-entity NBT factory from a field schema, for block entities helix
 * doesn't cover:
 *
 *   const Crate = defineBlockEntityNbt<{ lock?: string }>({
 *     lock: field({ key: "Lock" }),
 *   }, "mymod:crate");
 *
 * Every vanilla block entity already has a factory (`Chest`, `Sign`, ...).
 */
export function defineBlockEntityNbt<F extends object>(
  schema: BlockEntityNbtSchema<F>,
  blockEntityType: string,
): NbtFactory<F, IdentifiedBlockEntityNbt>;
export function defineBlockEntityNbt<F extends object>(
  schema: BlockEntityNbtSchema<F>,
): NbtFactory<F, BlockEntityNbtValue>;
export function defineBlockEntityNbt<F extends object>(
  schema: BlockEntityNbtSchema<F>,
  blockEntityType?: string,
): NbtFactory<F, BlockEntityNbtValue> {
  const build = (fields: F) =>
    new BlockEntityNbtValue(
      schema as unknown as Record<string, FieldSpec<never>>,
      fields as Record<string, unknown>,
      blockEntityType,
    );
  return Object.assign(build, { schema });
}

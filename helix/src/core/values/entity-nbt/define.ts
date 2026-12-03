// `defineEntityNbt`: a typed entity NBT factory from a field schema.
import { EntityNbtValue } from "./value";
import type { FieldSpec } from "./fields";

/** One {@link FieldSpec} per author-facing field of `F`. */
export type EntityNbtSchema<F> = {
  readonly [K in keyof F]-?: FieldSpec<NonNullable<F[K]>>;
};

/** A typed NBT factory that also carries its schema, so `holder.as(factory)` can name its fields. */
export type NbtFactory<F, R> = ((fields: F) => R) & {
  readonly schema: EntityNbtSchema<F>;
};

/** An {@link EntityNbtValue} whose schema named its entity, so `summon` can infer the type. */
export interface IdentifiedEntityNbt extends EntityNbtValue {
  readonly entity: string;
}

/**
 * Builds a typed entity NBT factory from a field schema, for entities helix doesn't cover:
 *
 *   const Blob = defineEntityNbt<{ size?: number }>({
 *     size: field({ key: "Size", encode: Short }),
 *   }, "mymod:blob");
 *
 * Name the entity so `ctx.summon(Blob({ size: 3 }), pos)` knows its type.
 */
export function defineEntityNbt<F extends object>(
  schema: EntityNbtSchema<F>,
  entity: string,
): NbtFactory<F, IdentifiedEntityNbt>;
export function defineEntityNbt<F extends object>(
  schema: EntityNbtSchema<F>,
): NbtFactory<F, EntityNbtValue>;
export function defineEntityNbt<F extends object>(
  schema: EntityNbtSchema<F>,
  entity?: string,
): NbtFactory<F, EntityNbtValue> {
  const build = (fields: F) =>
    new EntityNbtValue(
      schema as unknown as Record<string, FieldSpec<never>>,
      fields as Record<string, unknown>,
      entity,
    );
  return Object.assign(build, { schema });
}

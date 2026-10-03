// `EntityNbtValue`: an entity's NBT as a schema plus fields; the IR renders it per version.
import { NbtValue } from "../nbt";
import type { FieldSpec } from "./fields";

/** An entity's NBT, assembled from its schema at codegen against the target version. */
export class EntityNbtValue extends NbtValue {
  // Extends `NbtValue` so it works anywhere SNBT does.
  constructor(
    readonly schema: Record<string, FieldSpec<never>>,
    readonly fields: Record<string, unknown>,
    /** The entity this schema curates, when it names one - `summon` infers the type from it. */
    readonly entity?: string,
    /** Whether to write the entity's own `id` key - see {@link asPassenger}. */
    readonly withId = false,
  ) {
    super("");
  }

  /** A copy that also writes its own `id`, for nested entities like `Passengers`. */
  asPassenger<T extends EntityNbtValue>(this: T): T {
    return new EntityNbtValue(this.schema, this.fields, this.entity, true) as T;
  }

  /** A copy with extra `Tags` appended, so a caller can find what it summoned. */
  tagged<T extends EntityNbtValue>(this: T, ...names: string[]): T {
    if (!this.schema.tags) {
      throw new Error(
        `${this.entity ?? "This"} entity NBT schema has no \`tags\` field`,
      );
    }
    const tags = [
      ...((this.fields.tags as readonly string[] | undefined) ?? []),
      ...names,
    ];
    return new EntityNbtValue(
      this.schema,
      { ...this.fields, tags },
      this.entity,
      this.withId,
    ) as T;
  }
}

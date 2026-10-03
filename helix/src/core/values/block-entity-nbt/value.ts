// `BlockEntityNbtValue`: a block entity's NBT as a schema plus fields; the IR renders it per
// version. Mirrors `EntityNbtValue`, minus the entity-only `asPassenger`/`tagged` concepts.
import { NbtValue } from "../nbt";
import type { FieldSpec } from "./fields";

/** A block entity's NBT, assembled from its schema at codegen against the target version. */
export class BlockEntityNbtValue extends NbtValue {
  // Extends `NbtValue` so it works anywhere SNBT does (e.g. `BlockValue.data(...)`).
  constructor(
    readonly schema: Record<string, FieldSpec<never>>,
    readonly fields: Record<string, unknown>,
    /** The block_entity_type this schema curates, when it names one. */
    readonly blockEntityType?: string,
  ) {
    super("");
  }
}

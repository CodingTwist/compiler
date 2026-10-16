// `JsonValue`: data-resource JSON made by a helper, such as `EntityEffect.ignite(5)`.
import type { McVersion } from "./entity-nbt";

/** The versions a value exists on: from `since`, and before `until`. */
export interface Gate {
  readonly since?: McVersion;
  readonly until?: McVersion;
}

/**
 * A piece of data-resource JSON made by a helper such as `EntityEffect.ignite(5)`: vanilla's
 * `type` (if it has one), its fields in camelCase, and the versions it exists on. The IR writes
 * it as `{ type: "minecraft:<type>", ...snake_case fields }`, so helpers never build JSON.
 *
 * `K` is its kind, so an entity effect can't go where a value effect is wanted.
 */
export class JsonValue<K extends string> {
  // Protected, not private: a declaration file drops private members' types, and the brand with them.
  declare protected readonly __kind: K;

  constructor(
    /** Vanilla's type id without `minecraft:`, e.g. `"summon_entity"`. */
    readonly type: string | undefined,
    readonly fields: object,
    readonly gate: Gate = {},
    readonly options: {
      /** Field names are vanilla's already, not camelCase. */
      readonly verbatim?: boolean;
      /** Its new `type` from a version on, where vanilla renamed it. */
      readonly renamed?: { readonly since: McVersion; readonly type: string };
      /** Fields for a version, where the format changed between versions. */
      readonly byVersion?: (atLeast: (at: McVersion) => boolean) => object;
    } = {},
  ) {}
}

/** Makes one kind's helpers: `make(type, fields, gate)`. */
export const jsonKind =
  <K extends string>() =>
  (type: string | undefined, fields: object, gate?: Gate): JsonValue<K> =>
    new JsonValue<K>(type, fields, gate);

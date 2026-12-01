// Renders schema-backed NBT (entity and block-entity fields) for a version.
import type { VersionProfile } from "../../../../versions/profile";
import type { FieldSpec } from "../../../values/entity-nbt";
import { NestedNbt } from "../../../values/entity-nbt";
import type { NbtInput } from "../../../values/nbt";
import { atLeast } from "../since";

const isCompound = (x: unknown): x is Record<string, NbtInput> =>
  typeof x === "object" && x !== null && (x as object).constructor === Object;

/** Merge `from` into `into`, descending into compounds so sibling fields can share one. */
function merge(
  into: Record<string, NbtInput>,
  from: Record<string, NbtInput>,
): Record<string, NbtInput> {
  for (const [key, value] of Object.entries(from)) {
    const current = into[key];
    if (isCompound(current) && isCompound(value)) merge(current, value);
    else into[key] = value;
  }
  return into;
}

/** One field's keys on `version`: none if it doesn't exist there. */
function fieldNbt(
  spec: FieldSpec<never>,
  value: unknown,
  version: VersionProfile,
): Record<string, NbtInput> {
  if (spec.since !== undefined && !atLeast(version, spec.since)) return {};
  if (spec.until !== undefined && atLeast(version, spec.until)) return {};
  const old = spec.was !== undefined && !atLeast(version, spec.was.until);
  const key = old ? spec.was!.key : spec.key;
  const encode = old ? (spec.was!.encode ?? spec.encode) : spec.encode;
  const out = encode ? encode(value as never) : (value as NbtInput);
  // A nested compound is resolved here so sibling fields can merge into it.
  return {
    [key]:
      out instanceof NestedNbt
        ? renderFields(out.schema, out.fields, version)
        : out,
  };
}

/** A schema's fields as an NBT compound, in the order the author wrote them. */
export function renderFields(
  schema: Record<string, FieldSpec<never>>,
  fields: Record<string, unknown>,
  version: VersionProfile,
): Record<string, NbtInput> {
  const out: Record<string, NbtInput> = {};
  for (const [name, value] of Object.entries(fields)) {
    const spec = schema[name];
    if (value === undefined || spec === undefined) continue;
    merge(out, fieldNbt(spec, value, version));
  }
  return out;
}

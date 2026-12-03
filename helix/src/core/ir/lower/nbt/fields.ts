// Renders schema-backed NBT (entity and block-entity fields) for a version.
import type { VersionProfile } from "../../../../versions/profile";
import type { FieldSpec } from "../../../values/entity-nbt";
import { NestedNbt } from "../../../values/entity-nbt";
import type { NbtInput, NbtPathValue } from "../../../values/nbt";
import { renderParts } from "../../../values/nbt/path";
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

/** A field's NBT key on `version`, or undefined when the field doesn't exist there. */
export function keyFor(
  spec: FieldSpec<never>,
  version: VersionProfile,
): string | undefined {
  if (spec.since !== undefined && !atLeast(version, spec.since)) return undefined;
  if (spec.until !== undefined && atLeast(version, spec.until)) return undefined;
  const old = spec.was !== undefined && !atLeast(version, spec.was.until);
  return old ? spec.was!.key : spec.key;
}

/** One field's keys on `version`: none if it doesn't exist there. */
function fieldNbt(
  spec: FieldSpec<never>,
  value: unknown,
  version: VersionProfile,
): Record<string, NbtInput> {
  const key = keyFor(spec, version);
  if (key === undefined) return {};
  const old = spec.was !== undefined && !atLeast(version, spec.was.until);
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

/** `path` on `version`, with each schema field's key for that version. */
export function renderPath(path: NbtPathValue, version: VersionProfile): string {
  return renderParts(path.parts, (spec) => {
    const key = keyFor(spec, version);
    if (key === undefined)
      throw new Error(
        `NBT field "${spec.key}" doesn't exist on ${version.id}` +
          (spec.since ? ` (added in ${spec.since})` : ` (removed in ${spec.until})`),
      );
    return key;
  });
}

// Lowers a value against a generated schema shape (vanilla.generated.ts) to JSON for a version.
import type { VersionProfile } from "../../../../versions/profile";
import type { Field, Rest, Schema, Shape } from "../../../values/schema/shape";
import { checkGate } from "../data-json";
import { idStr } from "../predicate/common";
import { atLeast } from "../since";
import { accepts, active, isPlain, resolve } from "./accepts";
import { dropsSound } from "../sound";
import { domainJson } from "./domain";
import { NbtArray } from "../../../values/nbt/numbers";

export { textLikeJson } from "./domain";

/** `args` as JSON for `schema` on `v`; `what` names it in errors. */
export function schemaJson(
  schema: Schema,
  args: object,
  version: VersionProfile,
  what: string,
): Record<string, unknown> {
  checkGate(schema, what, version);
  return shapeJson(schema.s, args, version, what) as Record<string, unknown>;
}

const show = (x: unknown) =>
  typeof x === "object" && x !== null && !Array.isArray(x) && !isPlain(x)
    ? x.constructor.name
    : JSON.stringify(x);

/** `x` as JSON for shape `s` on `v`; `at` is its path, for errors. */
export function shapeJson(
  shape: Shape,
  x: unknown,
  version: VersionProfile,
  at: string,
): unknown {
  if (dropsSound(x, version)) throw new Error(`${at} can't be left out on ${version.id}`);
  const domain = domainJson(shape, x, version);
  if (domain) return domain.json;
  switch (shape.k) {
    case "num":
    case "bool":
    case "str":
    case "any":
    case "lit":
      return x;
    case "id":
      return typeof x === "string"
        ? x
        : idStr(x as Parameters<typeof idStr>[0]);
    case "path":
      return typeof x === "string" ? x : (x as { render(): string }).render();
    case "list":
      return (x as unknown[]).map((element, i) =>
        shapeJson(shape.of, element, version, `${at}[${i}]`),
      );
    case "arr":
      return new NbtArray(shape.t, x as number[]);
    case "ref":
      return shapeJson(resolve(shape), x, version, at);
    case "struct":
      return fieldsJson(shape.f, shape.rest, x as Record<string, unknown>, version, at);
    case "dispatch": {
      const fields = x as Record<string, unknown>;
      const id = fields[shape.key];
      // An optional key left out (set_lore's `mode` before 1.20.5) means the plain fields.
      if (id === undefined && shape.f.some((field) => field.n === shape.key && field.o))
        return fieldsJson(shape.f, shape.rest, fields, version, at);
      const name =
        typeof id === "string" ? id.replace(/^minecraft:/, "") : "%none";
      const variant = shape.c[name];
      if (!variant)
        throw new Error(
          `${at}: ${shape.key} ${id === undefined ? "is required" : `${show(id)} isn't one of ${Object.keys(shape.c).join(", ")}`}`,
        );
      checkGate(variant, `${at} ${shape.key} ${name}`, version);
      return fieldsJson([...shape.f, ...variant.f], shape.rest, fields, version, at);
    }
    case "union": {
      const arm = shape.a.find((candidate) => active(candidate, version) && accepts(candidate.s, x, version));
      if (!arm)
        throw new Error(`${at}: ${show(x)} isn't a form ${version.id} takes here`);
      return shapeJson(arm.s, x, version, at);
    }
    default:
      throw new Error(`${at}: no lowering for ${shape.k}`);
  }
}

/** A struct's fields as JSON: gates checked, renamed keys picked per version, unknown keys refused. */
function fieldsJson(
  fields: readonly Field[],
  rest: Rest | undefined,
  x: Record<string, unknown>,
  version: VersionProfile,
  at: string,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of fields) {
    const value = x[field.n];
    if (value === undefined) {
      if (!field.o && active(field, version))
        throw new Error(`${at} needs ${field.n} on ${version.id}`);
      continue;
    }
    checkGate(field, `${at}.${field.n}`, version);
    if (field.o && dropsSound(value, version)) continue;
    const key = field.was && !atLeast(version, field.was.until) ? field.was.key : field.k;
    out[key] = shapeJson(field.s, value, version, `${at}.${field.n}`);
  }
  for (const [key, value] of Object.entries(x)) {
    if (value === undefined || fields.some((field) => field.n === key)) continue;
    if (!rest)
      throw new Error(
        `${at} has no ${key}; it takes ${fields.map((field) => field.n).join(", ") || "nothing"}`,
      );
    out[key] = shapeJson(rest.of, value, version, `${at}.${key}`);
  }
  return out;
}

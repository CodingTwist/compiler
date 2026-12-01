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
  v: VersionProfile,
  what: string,
): Record<string, unknown> {
  checkGate(schema, what, v);
  return shapeJson(schema.s, args, v, what) as Record<string, unknown>;
}

const show = (x: unknown) =>
  typeof x === "object" && x !== null && !Array.isArray(x) && !isPlain(x)
    ? x.constructor.name
    : JSON.stringify(x);

/** `x` as JSON for shape `s` on `v`; `at` is its path, for errors. */
export function shapeJson(
  s: Shape,
  x: unknown,
  v: VersionProfile,
  at: string,
): unknown {
  if (dropsSound(x, v)) throw new Error(`${at} can't be left out on ${v.id}`);
  const domain = domainJson(s, x, v);
  if (domain) return domain.json;
  switch (s.k) {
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
      return (x as unknown[]).map((e, i) =>
        shapeJson(s.of, e, v, `${at}[${i}]`),
      );
    case "arr":
      return new NbtArray(s.t, x as number[]);
    case "ref":
      return shapeJson(resolve(s), x, v, at);
    case "struct":
      return fieldsJson(s.f, s.rest, x as Record<string, unknown>, v, at);
    case "dispatch": {
      const o = x as Record<string, unknown>;
      const id = o[s.key];
      // An optional key left out (set_lore's `mode` before 1.20.5) means the plain fields.
      if (id === undefined && s.f.some((f) => f.n === s.key && f.o))
        return fieldsJson(s.f, s.rest, o, v, at);
      const name =
        typeof id === "string" ? id.replace(/^minecraft:/, "") : "%none";
      const c = s.c[name];
      if (!c)
        throw new Error(
          `${at}: ${s.key} ${id === undefined ? "is required" : `${show(id)} isn't one of ${Object.keys(s.c).join(", ")}`}`,
        );
      checkGate(c, `${at} ${s.key} ${name}`, v);
      return fieldsJson([...s.f, ...c.f], s.rest, o, v, at);
    }
    case "union": {
      const arm = s.a.find((a) => active(a, v) && accepts(a.s, x, v));
      if (!arm)
        throw new Error(`${at}: ${show(x)} isn't a form ${v.id} takes here`);
      return shapeJson(arm.s, x, v, at);
    }
    default:
      throw new Error(`${at}: no lowering for ${s.k}`);
  }
}

/** A struct's fields as JSON: gates checked, renamed keys picked per version, unknown keys refused. */
function fieldsJson(
  fields: readonly Field[],
  rest: Rest | undefined,
  x: Record<string, unknown>,
  v: VersionProfile,
  at: string,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const value = x[f.n];
    if (value === undefined) {
      if (!f.o && active(f, v))
        throw new Error(`${at} needs ${f.n} on ${v.id}`);
      continue;
    }
    checkGate(f, `${at}.${f.n}`, v);
    if (f.o && dropsSound(value, v)) continue;
    const key = f.was && !atLeast(v, f.was.until) ? f.was.key : f.k;
    out[key] = shapeJson(f.s, value, v, `${at}.${f.n}`);
  }
  for (const [k, value] of Object.entries(x)) {
    if (value === undefined || fields.some((f) => f.n === k)) continue;
    if (!rest)
      throw new Error(
        `${at} has no ${k}; it takes ${fields.map((f) => f.n).join(", ") || "nothing"}`,
      );
    out[k] = shapeJson(rest.of, value, v, `${at}.${k}`);
  }
  return out;
}

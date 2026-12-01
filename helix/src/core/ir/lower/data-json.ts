// Lowers the values data-resource helpers build (`JsonValue`s, blocks, particles, ids) to JSON.
import { unsupported } from "../../../versions/registry";
import type { VersionProfile } from "../../../versions/profile";
import { BlockValue } from "../../values/block";
import { JsonValue, type Gate } from "../../values/json-value";
import { ParticleOptionsValue } from "../../values/particle";
import { Predicate } from "../../values/predicate/predicate";
import { ResourceId } from "../../values/resource";
import { blockStateJson } from "./block";
import { particleJson } from "./particle";
import { predicateJson } from "./predicate";
import { atLeast } from "./since";

const snake = (key: string) =>
  key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/** Throws if `what` doesn't exist on `v`. */
export function checkGate(gate: Gate, what: string, v: VersionProfile): void {
  if (gate.since && !atLeast(v, gate.since)) unsupported(what, gate.since, v);
  if (gate.until && atLeast(v, gate.until))
    throw new Error(
      `${what} is gone from ${gate.until}, so ${v.id} doesn't have it`,
    );
}

/** An object's fields as JSON, camelCase keys made snake_case unless `verbatim`; undefined ones left out. */
export function fieldsJson(
  fields: object,
  v: VersionProfile,
  verbatim = false,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(fields))
    if (x !== undefined) out[verbatim ? k : snake(k)] = dataJson(x, v);
  return out;
}

/**
 * `x` as data-resource JSON for `v`. A block is its block state, a particle its `{type, ...}`
 * object, a predicate its condition, and any id its string.
 */
export function dataJson(x: unknown, v: VersionProfile): unknown {
  if (x === null || typeof x !== "object") return x;
  if (Array.isArray(x)) return x.map((e) => dataJson(e, v));
  if (x instanceof JsonValue) {
    const what = x.type ? `minecraft:${x.type}` : JSON.stringify(x.fields);
    checkGate(x.gate, what, v);
    const { byVersion, renamed, verbatim } = x.options;
    const fields = byVersion ? byVersion((at) => atLeast(v, at)) : x.fields;
    const type = renamed && atLeast(v, renamed.since) ? renamed.type : x.type;
    return {
      ...(type && { type: `minecraft:${type}` }),
      ...fieldsJson(fields, v, verbatim),
    };
  }
  if (x instanceof BlockValue) return blockStateJson(x, v);
  if (x instanceof Predicate) return predicateJson(x, v);
  if (
    x instanceof ParticleOptionsValue ||
    (x instanceof ResourceId && x.registry === "minecraft:particle_type")
  )
    return particleJson(x, v);
  // Ids and function refs.
  if ("render" in x && typeof x.render === "function") return x.render();
  return fieldsJson(x as Record<string, unknown>, v);
}

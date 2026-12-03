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
  key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

/** Throws if `what` doesn't exist on `v`. */
export function checkGate(gate: Gate, what: string, version: VersionProfile): void {
  if (gate.since && !atLeast(version, gate.since)) unsupported(what, gate.since, version);
  if (gate.until && atLeast(version, gate.until))
    throw new Error(
      `${what} is gone from ${gate.until}, so ${version.id} doesn't have it`,
    );
}

/** An object's fields as JSON, camelCase keys made snake_case unless `verbatim`; undefined ones left out. */
export function fieldsJson(
  fields: object,
  version: VersionProfile,
  verbatim = false,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, x] of Object.entries(fields))
    if (x !== undefined) out[verbatim ? key : snake(key)] = dataJson(x, version);
  return out;
}

/**
 * `x` as data-resource JSON for `version`. A block is its block state, a particle its `{type, ...}`
 * object, a predicate its condition, and any id its string.
 */
export function dataJson(x: unknown, version: VersionProfile): unknown {
  if (x === null || typeof x !== "object") return x;
  if (Array.isArray(x)) return x.map((element) => dataJson(element, version));
  if (x instanceof JsonValue) {
    const what = x.type ? `minecraft:${x.type}` : JSON.stringify(x.fields);
    checkGate(x.gate, what, version);
    const { byVersion, renamed, verbatim } = x.options;
    const fields = byVersion ? byVersion((at) => atLeast(version, at)) : x.fields;
    const type = renamed && atLeast(version, renamed.since) ? renamed.type : x.type;
    return {
      ...(type && { type: `minecraft:${type}` }),
      ...fieldsJson(fields, version, verbatim),
    };
  }
  if (x instanceof BlockValue) return blockStateJson(x, version);
  if (x instanceof Predicate) return predicateJson(x, version);
  if (
    x instanceof ParticleOptionsValue ||
    (x instanceof ResourceId && x.registry === "minecraft:particle_type")
  )
    return particleJson(x, version);
  // Ids and function refs.
  if ("render" in x && typeof x.render === "function") return x.render();
  return fieldsJson(x as Record<string, unknown>, version);
}

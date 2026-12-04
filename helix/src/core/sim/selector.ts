// Target selectors, UUIDs and player names resolved against the simulator's entities.
import { parseRange, splitList } from "./tokens";
import type { SimEntity, SimSource, V3 } from "./types";

/** Canonical lowercase UUID text, so `7262-0-0-0-1` and its padded form compare equal. */
export function canonicalUuid(text: string): string | undefined {
  const parts = text.split("-");
  if (
    parts.length !== 5 ||
    !parts.every((part) => /^[0-9a-f]{1,16}$/i.test(part))
  )
    return undefined;
  const widths = [8, 4, 4, 4, 12];
  return parts
    .map((part, i) => BigInt(`0x${part}`).toString(16).padStart(widths[i], "0"))
    .join("-");
}

/** The UUID text for an NBT `[I; a, b, c, d]` array. */
export function uuidFromInts(ints: number[]): string {
  const hex = ints
    .map((int) => (int >>> 0).toString(16).padStart(8, "0"))
    .join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

const distance = (entity: SimEntity, at: V3) => {
  const pos = entity.nbt.Pos as number[];
  return Math.hypot(pos[0] - at[0], pos[1] - at[1], pos[2] - at[2]);
};

/** Entities a selector, UUID or name picks, in the order the game would list them. */
export function select(
  entities: readonly SimEntity[],
  sel: string,
  src: SimSource,
): SimEntity[] {
  if (sel === "@s") return src.self ? [src.self] : [];
  if (!sel.startsWith("@")) {
    const uuid = canonicalUuid(sel);
    return uuid ? entities.filter((entity) => entity.uuid === uuid) : [];
  }
  const base = sel[1];
  // `@s[...]` filters only the executor, never the other entities.
  let found =
    base === "s"
      ? src.self
        ? [src.self]
        : []
      : entities.filter((entity) =>
          base === "a" || base === "p" || base === "r"
            ? entity.type === "minecraft:player"
            : true,
        );
  let limit = base === "e" || base === "a" ? Infinity : 1;
  let sort = base === "p" || base === "n" ? "nearest" : "arbitrary";

  const args = sel.length > 2 ? splitList(sel.slice(3, -1)) : [];
  // `x`/`y`/`z` move the origin `distance` and `sort` measure from, wherever they're written.
  const at: V3 = [...src.at];
  for (const arg of args) {
    const axis = ["x", "y", "z"].indexOf(arg.slice(0, arg.indexOf("=")));
    if (axis >= 0) at[axis] = +arg.slice(arg.indexOf("=") + 1);
  }
  for (const arg of args) {
    const eq = arg.indexOf("=");
    const [key, raw] = [arg.slice(0, eq), arg.slice(eq + 1)];
    const not = raw.startsWith("!");
    const value = not ? raw.slice(1) : raw;
    const keep = (test: (entity: SimEntity) => boolean) =>
      (found = found.filter((entity) => test(entity) !== not));
    switch (key) {
      case "tag":
        keep((entity) =>
          value === "" ? entity.tags.size > 0 : entity.tags.has(value),
        );
        break;
      case "type":
        keep(
          (entity) =>
            entity.type ===
            (value.includes(":") ? value : `minecraft:${value}`),
        );
        break;
      case "distance": {
        const inRange = parseRange(value);
        keep((entity) => inRange(distance(entity, at)));
        break;
      }
      case "x":
      case "y":
      case "z":
        break;
      case "scores":
        for (const pair of splitList(value.slice(1, -1))) {
          const [objective, range] = pair.split("=");
          const inRange = parseRange(range);
          keep((entity) => {
            const score = src.sim.score(entity.uuid, objective);
            return score !== undefined && inRange(score);
          });
        }
        break;
      case "limit":
        limit = +value;
        break;
      case "sort":
        sort = value;
        break;
      default:
        throw new Error(`unsupported selector argument ${key} in ${sel}`);
    }
  }
  if (sort === "nearest")
    found.sort((entity, other) => distance(entity, at) - distance(other, at));
  if (sort === "furthest")
    found.sort((entity, other) => distance(other, at) - distance(entity, at));
  return found.slice(0, limit);
}

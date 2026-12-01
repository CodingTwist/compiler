// Whether a value fits a shape: how a union picks its arm.
import type { VersionProfile } from "../../../../versions/profile";
import { TellrawPart } from "../../../frontend/nodes/tellraw_part";
import { ClickEvent } from "../../../frontend/nodes/click";
import { BlockValue } from "../../../values/block";
import { ItemValue } from "../../../values/item";
import { LootFunction } from "../../../values/loot-function";
import { Predicate } from "../../../values/predicate/predicate";
import type { Gate, Shape } from "../../../values/schema/shape";
import { SHAPES } from "../../../values/schema/vanilla.generated";
import { atLeast } from "../since";

/** A plain `{...}` object, not a class instance or array. */
export const isPlain = (x: unknown): x is Record<string, unknown> =>
  x !== null &&
  typeof x === "object" &&
  Object.getPrototypeOf(x) === Object.prototype;

/** Whether `g` covers `v`. */
export const active = (g: Gate, v: VersionProfile): boolean =>
  (!g.since || atLeast(v, g.since)) && (!g.until || !atLeast(v, g.until));

const bare = (id: string) => id.replace(/^minecraft:/, "");
const rendered = (x: unknown) =>
  typeof x === "object" &&
  x !== null &&
  "render" in x &&
  !(x instanceof Predicate);

/** The shape a `ref` names. */
export const resolve = (s: Shape): Shape =>
  s.k === "ref" ? resolve(SHAPES[s.n]!) : s;

/** Whether `x` fits `s` on `v`. Structs only fit when every key is one of theirs. */
export function accepts(s: Shape, x: unknown, v: VersionProfile): boolean {
  switch (s.k) {
    case "num":
      return typeof x === "number";
    case "bool":
      return typeof x === "boolean";
    case "str":
      return typeof x === "string";
    case "any":
    case "snbt":
      return true;
    case "lit":
      return typeof x === "string" && s.v.includes(bare(x));
    case "id":
    case "path":
      return typeof x === "string" || rendered(x);
    case "list":
    case "conditionList":
      return Array.isArray(x);
    case "arr":
      return Array.isArray(x) && x.every((e) => typeof e === "number");
    case "ref":
      return accepts(resolve(s), x, v);
    case "struct":
      return (
        isPlain(x) &&
        (!!s.rest || Object.keys(x).every((k) => s.f.some((f) => f.n === k)))
      );
    case "dispatch": {
      if (!isPlain(x)) return false;
      const id = x[s.key];
      const c = typeof id === "string" ? s.c[bare(id)] : s.c["%none"];
      if (!c) return false;
      return (
        !!s.rest ||
        Object.keys(x).every(
          (k) => s.f.some((f) => f.n === k) || c.f.some((f) => f.n === k),
        )
      );
    }
    case "union":
      return s.a.some((a) => active(a, v) && accepts(a.s, x, v));
    case "text":
    case "textString":
      return (
        typeof x === "string" || x instanceof TellrawPart || Array.isArray(x)
      );
    case "click":
      return x instanceof ClickEvent;
    case "itemPredicate":
    case "components":
    case "stack":
      return x instanceof ItemValue || typeof x === "function";
    case "entity":
    case "location":
    case "damageSource":
      return isPlain(x);
    case "block":
      return x instanceof BlockValue;
    case "condition":
    case "conditions":
      return x instanceof Predicate;
    case "function":
      return x instanceof LootFunction;
    case "modifier":
      return x instanceof LootFunction || Array.isArray(x);
    case "entry":
      return isPlain(x) && "kind" in x;
  }
}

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
export const active = (gate: Gate, version: VersionProfile): boolean =>
  (!gate.since || atLeast(version, gate.since)) && (!gate.until || !atLeast(version, gate.until));

const bare = (id: string) => id.replace(/^minecraft:/, "");
const rendered = (x: unknown) =>
  typeof x === "object" &&
  x !== null &&
  "render" in x &&
  !(x instanceof Predicate);

/** The shape a `ref` names. */
export const resolve = (shape: Shape): Shape =>
  shape.k === "ref" ? resolve(SHAPES[shape.n]!) : shape;

/** Whether `x` fits `s` on `v`. Structs only fit when every key is one of theirs. */
export function accepts(shape: Shape, x: unknown, version: VersionProfile): boolean {
  switch (shape.k) {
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
      return typeof x === "string" && shape.v.includes(bare(x));
    case "id":
    case "path":
      return typeof x === "string" || rendered(x);
    case "list":
    case "conditionList":
      return Array.isArray(x);
    case "arr":
      return Array.isArray(x) && x.every((element) => typeof element === "number");
    case "ref":
      return accepts(resolve(shape), x, version);
    case "struct":
      return (
        isPlain(x) &&
        (!!shape.rest || Object.keys(x).every((key) => shape.f.some((field) => field.n === key)))
      );
    case "dispatch": {
      if (!isPlain(x)) return false;
      const id = x[shape.key];
      const variant = typeof id === "string" ? shape.c[bare(id)] : shape.c["%none"];
      if (!variant) return false;
      return (
        !!shape.rest ||
        Object.keys(x).every(
          (key) => shape.f.some((field) => field.n === key) || variant.f.some((field) => field.n === key),
        )
      );
    }
    case "union":
      return shape.a.some((arm) => active(arm, version) && accepts(arm.s, x, version));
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

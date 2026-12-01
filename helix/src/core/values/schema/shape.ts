// The shapes in vanilla.generated.ts: how a generated schema's values become JSON per version.
import type { TellrawPart } from "../../frontend/nodes/tellraw_part";
import type { McVersion } from "../entity-nbt/fields";

/** Text: plain, one span, or spans run together. */
export type TextLike = string | TellrawPart | readonly TellrawPart[];

/** A version range something exists in. */
export interface Gate {
  readonly since?: McVersion;
  readonly until?: McVersion;
}

/** One field of a struct: author name `n`, JSON key `k`. */
export interface Field extends Gate {
  readonly n: string;
  readonly k: string;
  readonly s: Shape;
  /** Optional. */
  readonly o?: true;
  /** The key's old name, used before `until`. */
  readonly was?: { readonly key: string; readonly until: McVersion };
}

/** A struct's extra keys: each key is `key`, each value `of`. */
export interface Rest {
  readonly key: Shape;
  readonly of: Shape;
}

/**
 * How a value is lowered. Plain kinds (`num`, `str`, `lit`, ...) pass through; `struct`,
 * `dispatch`, `list` and `union` recurse; the rest hand off to helix's own lowerers.
 */
export type Shape =
  | { readonly k: "num" | "bool" | "str" | "any" | "path" | "snbt" }
  /** An id; `r` is its registry, when mcdoc names one. */
  | { readonly k: "id"; readonly r?: string }
  | { readonly k: "lit"; readonly v: readonly string[] }
  | { readonly k: "list"; readonly of: Shape }
  /** A typed NBT array; a plain list in JSON. */
  | { readonly k: "arr"; readonly t: "B" | "I" | "L" }
  | { readonly k: "ref"; readonly n: string }
  | { readonly k: "struct"; readonly f: readonly Field[]; readonly rest?: Rest }
  | {
      readonly k: "dispatch";
      /** The key that picks the case, e.g. `type`. */
      readonly key: string;
      readonly f: readonly Field[];
      readonly c: {
        readonly [id: string]: Gate & { readonly f: readonly Field[] };
      };
      readonly rest?: Rest;
    }
  | {
      readonly k: "union";
      readonly a: readonly (Gate & { readonly s: Shape })[];
    }
  | {
      readonly k:
        | "text"
        | "textString"
        | "click"
        | "stack"
        | "itemPredicate"
        | "entity"
        | "location"
        | "damageSource"
        | "block"
        | "condition"
        | "conditionList"
        | "conditions"
        | "modifier"
        | "function"
        | "entry"
        | "components";
    };

/** One generated resource kind (a loot function, a condition...): its versions and its arguments' shape. */
export interface Schema extends Gate {
  readonly s: Shape;
}

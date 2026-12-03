// The `/compute` ops the int and float languages share.
import { Storage } from "../storage";
import { PredicateRef } from "../predicate";
import { Id } from "../id";
import type { NbtView } from "../../frontend/nodes/data-view/view";
import type { Score } from "../../frontend/nodes/score";
import { fields, lit, op, type ProviderBase, type ProviderNode } from "./types";

/** The ops both languages share, built once and specialised by `wrap`. */
export function sharedOps<P extends ProviderBase, R extends number | P>(
  wrap: (node: ProviderNode) => P,
) {
  const agg =
    (type: string) =>
    (...inputs: R[]): P =>
      wrap(
        fields({
          type: lit(type),
          inputs: { kind: "operands", value: inputs },
        }),
      );
  const bin =
    (type: string) =>
    (left: R, right: R): P =>
      wrap(fields({ type: lit(type), left: op(left), right: op(right) }));
  const un =
    (type: string) =>
    (input: R): P =>
      wrap(fields({ type: lit(type), input: op(input) }));

  return {
    agg,
    bin,
    un,

    /** `a + b + ...` */
    add: agg("add"),
    /** `a * b * ...` */
    mul: agg("mul"),
    /** Arithmetic mean. */
    avg: agg("avg"),
    max: agg("max"),
    min: agg("min"),

    /** `left - right` */
    sub: bin("sub"),
    /** `left / right` */
    div: bin("div"),
    /** `left % right` (truncated division; see {@link ContextInt.floorMod}). */
    mod: bin("mod"),

    abs: un("abs"),
    negate: un("negate"),

    /** `base ** exponent`. */
    pow: (base: R, exponent: R): P =>
      wrap(
        fields({ type: lit("pow"), base: op(base), exponent: op(exponent) }),
      ),

    /** A uniform random draw in `[min, max]` - a real roll, evaluated by the game. */
    uniform: (min: R, max: R): P =>
      wrap(fields({ type: lit("uniform"), min: op(min), max: op(max) })),

    /** Pick `onTrue` or `onFalse` (default `0`) by a predicate. */
    conditional: (
      condition: PredicateRef | Id | string,
      onTrue: R,
      onFalse?: R,
    ): P =>
      wrap(
        fields({
          type: lit("conditional"),
          condition: lit(predicateId(condition)),
          on_true: op(onTrue),
          on_false: onFalse === undefined ? undefined : op(onFalse),
        }),
      ),

    /**
     * Reads a score into the expression. The holder must be a fake player or `@s`.
     * A `fixed` name is taken literally, so `@s` has to go through `context` and other
     * selectors can't be read at all.
     */
    score: (score: Score, fallback?: R): P =>
      wrap(
        fields({
          type: lit("score"),
          target: { kind: "holder", score },
          score: lit(score.objective.getName()),
          fallback: fallback === undefined ? undefined : op(fallback),
        }),
      ),

    /** Read a number out of command storage: `storage(StorageData<T>(id).speed)`. */
    storage: (view: NbtView, fallback?: R): P => {
      const { kind, locator } = view.target;
      if (kind !== "storage")
        throw new Error("A storage provider reads command storage only");
      return wrap(
        fields({
          type: lit("storage"),
          storage: lit((locator as Storage).render()),
          path: lit(view.path.render()),
          fallback: fallback === undefined ? undefined : op(fallback),
        }),
      );
    },

    /** Escape hatch for providers not modelled yet, or one referenced by id. */
    raw: (json: unknown): P => wrap({ kind: "raw", json }),
  };
}

const predicateId = (predicate: PredicateRef | Id | string): string =>
  typeof predicate === "string"
    ? Id(predicate).render()
    : predicate instanceof PredicateRef
      ? predicate.id
      : predicate.render();

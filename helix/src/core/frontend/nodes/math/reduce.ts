// `math.sum` / `math.max` / `math.min` / `math.dot`: one formula over a list of any length.
import type { ExprOp } from "../expr";
import { MathExpr } from "./math";
import type { Operand } from "./types";
import { nary, operand, zip } from "./vals";

/** One n-ary `op` node over `terms`; a single term is returned as it is. */
function reduce(name: string, op: ExprOp, terms: readonly Operand[]): MathExpr {
  if (!terms.length) throw new Error(`math.${name}: needs at least one term`);
  const vals = terms.map((term) => operand(term, `math.${name}`));
  return new MathExpr(vals.length === 1 ? vals[0] : nary(op, vals));
}

/** The sum of `terms` as one flat formula, e.g. `math.sum(xs).into(total)`. */
export const sum = (terms: readonly Operand[]): MathExpr =>
  reduce("sum", "add", terms);

/** The largest of `terms` as one flat formula. */
export const max = (terms: readonly Operand[]): MathExpr =>
  reduce("max", "max", terms);

/** The smallest of `terms` as one flat formula. */
export const min = (terms: readonly Operand[]): MathExpr =>
  reduce("min", "min", terms);

/**
 * The dot product `Σ a[i] * b[i]` as one flat formula.
 *
 * `b` may be plain numbers (e.g. a `Float32Array` of weights), which become literals.
 */
export function dot(
  a: readonly Operand[],
  b: readonly Operand[] | ArrayLike<number>,
): MathExpr {
  if (a.length !== b.length)
    throw new Error(
      `math.dot: the lists differ in length (${a.length} and ${b.length})`,
    );
  const src = "math.dot";
  return reduce(
    "dot",
    "add",
    a.map(
      (term, i) =>
        new MathExpr(
          zip("mul", operand(term, src), operand(b[i], src), src, src),
        ),
    ),
  );
}

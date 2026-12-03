// Scalar/vector helpers: broadcasting ops per axis, dot products, and turning a hole into a value.
import { Score } from "../score";
import { ScoreVec3 } from "../score_vec3";
import { ExprNode, ExprOp, litE, opE, providerE, scoreE } from "../expr";
import {
  ContextFloatProvider,
  ContextIntProvider,
} from "../../../values/context-provider";
import { fail } from "./errors";
import { MathExpr } from "./math";
import type { Operand, Val } from "./types";

export const scalar = (expr: ExprNode): Val => ({ vec: false, e: expr });

export const map = (value: Val, transform: (expr: ExprNode) => ExprNode): Val =>
  value.vec
    ? { vec: true, e: value.e.map(transform) as [ExprNode, ExprNode, ExprNode] }
    : scalar(transform(value.e));

/** A variadic op over any mix of scalars and vectors, broadcasting per axis. */
export function nary(op: ExprOp, args: Val[]): Val {
  if (!args.some((value) => value.vec))
    return scalar(opE(op, ...args.map((value) => value.e as ExprNode)));
  return {
    vec: true,
    e: axes((idx) =>
      opE(op, ...args.map((value) => (value.vec ? value.e[idx] : (value.e as ExprNode)))),
    ),
  };
}

/** Per-axis when either side is a vector; vector-by-vector arithmetic is an error. */
export function zip(
  op: ExprOp,
  value: Val,
  right: Val,
  src: string,
  text: string,
): Val {
  if (!value.vec && !right.vec) return scalar(opE(op, value.e, right.e));
  if (value.vec && right.vec && op !== "add" && op !== "sub")
    fail(
      `\`${text}\` combines two vectors with \`${op}\` - use \`·\`/\`dot()\` for a dot product, or reduce one side to a scalar`,
      src,
    );
  const at = (val: Val, i: number) => (val.vec ? val.e[i] : val.e);
  return { vec: true, e: axes((i) => opE(op, at(value, i), at(right, i))) };
}

export function dot(value: Val, right: Val, src: string): Val {
  if (!value.vec || !right.vec) fail("`·`/`dot()` needs a vector on both sides", src);
  return scalar(opE("add", ...axes((i) => opE("mul", value.e[i], right.e[i]))));
}

export function cross(value: Val, right: Val, src: string): Val {
  if (!value.vec || !right.vec) fail("`cross()` needs a vector on both sides", src);
  const term = (first: number, second: number) =>
    opE("sub", opE("mul", value.e[first], right.e[second]), opE("mul", value.e[second], right.e[first]));
  return { vec: true, e: [term(1, 2), term(2, 0), term(0, 1)] };
}

export const axes = (
  component: (i: number) => ExprNode,
): [ExprNode, ExprNode, ExprNode] => [component(0), component(1), component(2)];

export function operand(input: Operand | undefined, src: string): Val {
  if (typeof input === "number") return scalar(litE(input));
  if (input instanceof Score) return scalar(scoreE(input));
  if (input instanceof ScoreVec3)
    return { vec: true, e: axes((i) => scoreE(input.components[i])) };
  if (input instanceof MathExpr) return input.val;
  if (input instanceof ContextIntProvider || input instanceof ContextFloatProvider)
    return scalar(providerE(input));
  fail(
    `a \${} hole must be a number, Score, ScoreVec3, a /compute provider or another math\`\` expression (got ${typeof input})`,
    src,
  );
}

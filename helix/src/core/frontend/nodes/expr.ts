import type { Score } from "./score";
import type {
  ContextFloatProvider,
  ContextIntProvider,
} from "../../values/context-provider";

/**
 * The score expression tree.
 *
 * Portable ops (`+ - * / %`, negate, `min`, `max`, `abs`) work on every version.
 * Compute-only ops
 * (`sqrt`, trig, rounding, `pow`, `avg`, `len`), providers and fractional literals throw at
 * codegen
 * below 26.3.
 *
 * Values are ints unless a float op, float provider or fractional literal makes them float.
 * Float-ness propagates up and truncates once at the destination.
 *
 * Integer `div` and `mod` floor like the scoreboard does. Built by the {@link math} tag,
 * not by hand.
 */
export type ExprOp =
  | "add"
  | "sub"
  | "mul"
  | "div"
  | "mod"
  | "min"
  | "max"
  | "abs"
  | "neg"
  | ComputeOnlyOp;

/** Ops with no `scoreboard players operation` lowering: 26.3+ only. */
export const COMPUTE_ONLY_OPS = [
  "sqrt",
  "sin",
  "cos",
  "len",
  "round",
  "floor",
  "ceil",
  "pow",
  "avg",
] as const;
export type ComputeOnlyOp = (typeof COMPUTE_ONLY_OPS)[number];

/** Ops evaluated on `/compute`'s float side, whatever their operands are. */
export const FLOAT_OPS = [
  "sqrt",
  "sin",
  "cos",
  "len",
  "round",
  "floor",
  "ceil",
] as const;
export type FloatOp = (typeof FLOAT_OPS)[number];

const computeOnly: ReadonlySet<string> = new Set(COMPUTE_ONLY_OPS);
const floatOnly: ReadonlySet<string> = new Set(FLOAT_OPS);

/** @internal */
export const isComputeOnly = (op: ExprOp): op is ComputeOnlyOp =>
  computeOnly.has(op);
/** @internal */
export const isFloatOp = (op: ExprOp): op is FloatOp => floatOnly.has(op);

export type ExprNode =
  | { kind: "lit"; value: number }
  | { kind: "score"; score: Score }
  /** A raw `/compute` provider spliced in as a leaf - the escape hatch for `uniform`, `storage`, `conditional`. */
  | { kind: "provider"; provider: ContextIntProvider | ContextFloatProvider }
  | { kind: "op"; op: ExprOp; args: ExprNode[] };

/** @internal */
export const litE = (value: number): ExprNode => ({ kind: "lit", value });
/** @internal */
export const scoreE = (score: Score): ExprNode => ({ kind: "score", score });
/** @internal */
export const providerE = (
  provider: ContextIntProvider | ContextFloatProvider,
): ExprNode => ({ kind: "provider", provider });
/**
 * An op node, with `x + 0`, `x - 0` and `x * 1` dropped since each would emit a no-op command.
 *
 * A left-nested `(a + b) + c` becomes one `add` of `[a, b, c]`: the game sums inputs in order,
 * so floats round the same, and a long sum no longer nests deep enough to overflow the game's
 * parser.
 * @internal
 */
export const opE = (op: ExprOp, ...args: ExprNode[]): ExprNode => {
  const isLit = (expr: ExprNode, value: number) => expr.kind === "lit" && expr.value === value;
  if (args.length === 2) {
    const [expr, other] = args;
    if ((op === "add" || op === "sub") && isLit(other, 0)) return expr;
    if (op === "add" && isLit(expr, 0)) return other;
    if (op === "mul" && isLit(other, 1)) return expr;
    if (op === "mul" && isLit(expr, 1)) return other;
  }
  const [first, ...rest] = args;
  if ((op === "add" || op === "mul") && first?.kind === "op" && first.op === op)
    return { kind: "op", op, args: [...first.args, ...rest] };
  return { kind: "op", op, args };
};

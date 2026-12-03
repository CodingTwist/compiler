// 26.3+ lowering of a score expression to one `context_int_provider` (or float provider).
import {
  ExprNode,
  ExprOp,
  FloatOp,
  isFloatOp,
} from "../../frontend/nodes/expr";
import {
  ContextFloat as f,
  ContextFloatProvider,
  ContextInt as i,
  ContextIntProvider,
  FloatRef,
  IntRef,
} from "../../values/context-provider";

/** 26.3+ lowering: the whole tree as one `context_int_provider`. */
export function toProvider(expr: ExprNode): ContextIntProvider {
  const intRef = asInt(ref(expr));
  return typeof intRef === "number" ? i.raw(intRef) : intRef;
}

/** The same tree, left on the float side - for a non-integer destination. */
export function toFloatProvider(expr: ExprNode): ContextFloatProvider {
  const floatRef = asFloat(ref(expr));
  return typeof floatRef === "number" ? f.raw(floatRef) : floatRef;
}

/**
 * A subexpression and whether it's float. Integer literals are valid on both sides, so
 * they're untagged.
 */
type Ref = { float: boolean; v: IntRef | FloatRef };

/** Widen to float: free for a literal, one `from_int` otherwise. */
const asFloat = (input: Ref): FloatRef =>
  input.float || typeof input.v === "number"
    ? (input.v as FloatRef)
    : f.fromInt(input.v as ContextIntProvider);

/** Truncate to int (toward 0, which is floor for a non-negative value). */
const asInt = (input: Ref): IntRef =>
  !input.float
    ? (input.v as IntRef)
    : typeof input.v === "number"
      ? Math.trunc(input.v)
      : i.fromFloat(input.v as ContextFloatProvider);

const ref = (expr: ExprNode): Ref => {
  switch (expr.kind) {
    case "lit":
      // A fractional literal makes its expression float, e.g. `${a} / 2.0`.
      return { float: !Number.isInteger(expr.value), v: expr.value };
    case "score":
      return { float: false, v: i.score(expr.score) };
    case "provider":
      return {
        float: expr.provider instanceof ContextFloatProvider,
        v: expr.provider,
      };
    case "op": {
      const args = expr.args.map(ref);
      // Float ops are float; other ops follow their operands, so int formulas lower as
      // before.
      if (isFloatOp(expr.op)) return { float: true, v: floatOnlyOp(expr.op, args) };
      const float = args.some((arg) => arg.float);
      if (float) {
        const floats = args.map(asFloat);
        return { float: true, v: floatOp(expr.op, floats) };
      }
      return { float: false, v: intOp(expr.op, args.map(asInt)) };
    }
  }
};

/** The ops that only exist on the float side - operands widened on the way in. */
const floatOnlyOp = (op: FloatOp, args: Ref[]): FloatRef => {
  const floats = args.map(asFloat);
  switch (op) {
    // `length` IS `sqrt(sum x_i^2)`, so a vector length is one node, not four.
    case "len":
      return f.length(...floats);
    case "sqrt":
      return f.sqrt(floats[0]);
    case "sin":
      return f.sin(floats[0]);
    case "cos":
      return f.cos(floats[0]);
    case "round":
      return f.round(floats[0]);
    case "floor":
      return f.floor(floats[0]);
    case "ceil":
      return f.ceil(floats[0]);
  }
};

/** The shared ops, in whichever namespace the operands settled on. */
const intOp = (op: Exclude<ExprOp, FloatOp>, ints: IntRef[]): IntRef => {
  switch (op) {
    case "add":
      return i.add(...ints);
    case "mul":
      return i.mul(...ints);
    case "min":
      return i.min(...ints);
    case "max":
      return i.max(...ints);
    case "avg":
      return i.avg(...ints);
    case "sub":
      return i.sub(ints[0], ints[1]);
    // Scoreboard semantics, which is the side that can't be changed.
    case "div":
      return i.floorDiv(ints[0], ints[1]);
    case "mod":
      return i.floorMod(ints[0], ints[1]);
    case "pow":
      return i.pow(ints[0], ints[1]);
    case "abs":
      return i.abs(ints[0]);
    case "neg":
      return i.negate(ints[0]);
  }
};

const floatOp = (op: Exclude<ExprOp, FloatOp>, floats: FloatRef[]): FloatRef => {
  switch (op) {
    case "add":
      return f.add(...floats);
    case "mul":
      return f.mul(...floats);
    case "min":
      return f.min(...floats);
    case "max":
      return f.max(...floats);
    case "avg":
      return f.avg(...floats);
    case "sub":
      return f.sub(floats[0], floats[1]);
    // No scoreboard to match once we're in floats: real division, not floored.
    case "div":
      return f.div(floats[0], floats[1]);
    case "mod":
      return f.mod(floats[0], floats[1]);
    case "pow":
      return f.pow(floats[0], floats[1]);
    case "abs":
      return f.abs(floats[0]);
    case "neg":
      return f.negate(floats[0]);
  }
};

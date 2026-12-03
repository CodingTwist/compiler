// Rewrites a score expression over scaled slots (`score.scaled(1000)`) into stored integers.
import { Score } from "../../frontend/nodes/score";
import {
  ExprNode,
  litE,
  opE,
  providerE,
  scoreE,
} from "../../frontend/nodes/expr";
import {
  ContextFloat as f,
  ContextInt as i,
} from "../../values/context-provider";

/** `n` as an integer when it is one, allowing for float error like `0.049 * 1000`. */
const whole = (value: number): number | undefined => {
  const rounded = Math.round(value);
  return Math.abs(value - rounded) < 1e-9 ? rounded : undefined;
};

/** Ops where every operand shares the result's unit, so a common scale passes straight through. */
const LINEAR = new Set(["add", "sub", "min", "max", "neg", "abs"]);

const hasScaled = (expr: ExprNode): boolean =>
  (expr.kind === "score" && expr.score.scale !== 1) ||
  (expr.kind === "op" && expr.args.some(hasScaled));

/** `e` at scale `k`, staying integer, or undefined when that needs real arithmetic. */
function exact(expr: ExprNode, factor: number): ExprNode | undefined {
  switch (expr.kind) {
    case "lit": {
      const scaled = whole(expr.value * factor);
      return scaled === undefined ? undefined : litE(scaled);
    }
    case "score": {
      const ratio = whole(factor / expr.score.scale);
      return ratio === undefined
        ? undefined
        : opE("mul", scoreE(expr.score.unscaled()), litE(ratio));
    }
    case "provider":
      return undefined;
    case "op": {
      if (expr.op === "mul") {
        // Unitless integer factors, like `v * 2 * 3`, around at most one scaled value.
        const isInt = (x: ExprNode) =>
          x.kind === "lit" && Number.isInteger(x.value);
        const factors = expr.args.filter(isInt);
        const rest = expr.args.filter((x) => !isInt(x));
        if (!factors.length || rest.length > 1) return undefined;
        const scaled = exact(rest[0] ?? factors.shift()!, factor);
        return scaled && opE("mul", scaled, ...factors);
      }
      if (!LINEAR.has(expr.op)) return undefined;
      const args = expr.args.map((x) => exact(x, factor));
      return args.every((x) => x)
        ? opE(expr.op, ...(args as ExprNode[]))
        : undefined;
    }
  }
}

/** An expression and the scale its value is in, so matching scales cancel. */
type AtScale = { e: ExprNode; scale: number };

/** Ops whose result is in their operands' shared unit. */
const SAME_UNIT = new Set([...LINEAR, "mod", "avg", "len"]);

/** `r` rescaled to `k`, folded into a trailing literal factor when there is one. */
function to({ e, scale }: AtScale, factor: number): ExprNode {
  const by = factor / scale;
  if (by === 1) return e;
  if (e.kind === "lit") return litE(e.value * by);
  if (e.kind === "op" && e.op === "mul") {
    const last = e.args.at(-1);
    if (last?.kind === "lit")
      return opE("mul", ...e.args.slice(0, -1), litE(last.value * by));
  }
  return opE("mul", e, litE(by));
}

/** `e` in float arithmetic with its scale tracked; slots are widened so `/` divides for real. */
function atScale(expr: ExprNode): AtScale {
  if (expr.kind === "score") {
    const read = providerE(f.fromInt(i.score(expr.score.unscaled())));
    return { e: read, scale: expr.score.scale };
  }
  if (expr.kind !== "op") return { e: expr, scale: 1 };
  const args = expr.args.map(atScale);
  const exprs = args.map((scaled) => scaled.e);
  if (expr.op === "mul")
    return {
      e: opE("mul", ...exprs),
      scale: args.reduce((product, scaled) => product * scaled.scale, 1),
    };
  if (expr.op === "div")
    return { e: opE("div", ...exprs), scale: args[0].scale / args[1].scale };
  // Same-unit ops meet at the finest scale, so literals move rather than slots; the rest need real units.
  const factor = SAME_UNIT.has(expr.op) ? Math.max(...args.map((scaled) => scaled.scale)) : 1;
  return { e: opE(expr.op, ...args.map((scaled) => to(scaled, factor))), scale: factor };
}

/**
 * The expression that stores `expr`'s real value into `dest` at its scale. Unchanged when nothing
 * is scaled. Rounds rather than truncates, so float noise like 999.99994 doesn't lose a unit.
 */
export function toStoredUnits(dest: Score, expr: ExprNode): ExprNode {
  const factor = dest.scale;
  if (factor === 1 && !hasScaled(expr)) return expr;
  const stored = exact(expr, factor);
  if (stored) return stored;
  const real = to(atScale(expr), factor);
  return factor === 1 ? real : opE("round", real);
}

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
const whole = (n: number): number | undefined => {
  const r = Math.round(n);
  return Math.abs(n - r) < 1e-9 ? r : undefined;
};

/** Ops where every operand shares the result's unit, so a common scale passes straight through. */
const LINEAR = new Set(["add", "sub", "min", "max", "neg", "abs"]);

const hasScaled = (e: ExprNode): boolean =>
  (e.kind === "score" && e.score.scale !== 1) ||
  (e.kind === "op" && e.args.some(hasScaled));

/** `e` at scale `k`, staying integer, or undefined when that needs real arithmetic. */
function exact(e: ExprNode, k: number): ExprNode | undefined {
  switch (e.kind) {
    case "lit": {
      const v = whole(e.value * k);
      return v === undefined ? undefined : litE(v);
    }
    case "score": {
      const ratio = whole(k / e.score.scale);
      return ratio === undefined
        ? undefined
        : opE("mul", scoreE(e.score.unscaled()), litE(ratio));
    }
    case "provider":
      return undefined;
    case "op": {
      if (e.op === "mul") {
        // Unitless integer factors, like `v * 2 * 3`, around at most one scaled value.
        const isInt = (x: ExprNode) =>
          x.kind === "lit" && Number.isInteger(x.value);
        const factors = e.args.filter(isInt);
        const rest = e.args.filter((x) => !isInt(x));
        if (!factors.length || rest.length > 1) return undefined;
        const scaled = exact(rest[0] ?? factors.shift()!, k);
        return scaled && opE("mul", scaled, ...factors);
      }
      if (!LINEAR.has(e.op)) return undefined;
      const args = e.args.map((x) => exact(x, k));
      return args.every((x) => x)
        ? opE(e.op, ...(args as ExprNode[]))
        : undefined;
    }
  }
}

/** An expression and the scale its value is in, so matching scales cancel. */
type AtScale = { e: ExprNode; scale: number };

/** Ops whose result is in their operands' shared unit. */
const SAME_UNIT = new Set([...LINEAR, "mod", "avg", "len"]);

/** `r` rescaled to `k`, folded into a trailing literal factor when there is one. */
function to({ e, scale }: AtScale, k: number): ExprNode {
  const by = k / scale;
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
function atScale(e: ExprNode): AtScale {
  if (e.kind === "score") {
    const read = providerE(f.fromInt(i.score(e.score.unscaled())));
    return { e: read, scale: e.score.scale };
  }
  if (e.kind !== "op") return { e, scale: 1 };
  const args = e.args.map(atScale);
  const exprs = args.map((a) => a.e);
  if (e.op === "mul")
    return {
      e: opE("mul", ...exprs),
      scale: args.reduce((s, a) => s * a.scale, 1),
    };
  if (e.op === "div")
    return { e: opE("div", ...exprs), scale: args[0].scale / args[1].scale };
  // Same-unit ops meet at the finest scale, so literals move rather than slots; the rest need real units.
  const k = SAME_UNIT.has(e.op) ? Math.max(...args.map((a) => a.scale)) : 1;
  return { e: opE(e.op, ...args.map((a) => to(a, k))), scale: k };
}

/**
 * The expression that stores `e`'s real value into `dest` at its scale. Unchanged when nothing
 * is scaled. Rounds rather than truncates, so float noise like 999.99994 doesn't lose a unit.
 */
export function toStoredUnits(dest: Score, e: ExprNode): ExprNode {
  const k = dest.scale;
  if (k === 1 && !hasScaled(e)) return e;
  const stored = exact(e, k);
  if (stored) return stored;
  const real = to(atScale(e), k);
  return k === 1 ? real : opE("round", real);
}

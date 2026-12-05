// The `math` tag and `MathExpr`, the parsed formula waiting for a destination.
import jsep from "jsep";
import { Score } from "../score";
import { ScoreVec3 } from "../score_vec3";
import { ExprNode } from "../expr";
import {
  ContextFloatProvider,
  ContextIntProvider,
} from "../../../values/context-provider";
import {
  emitScoreExpr,
  toFloatProvider,
  toProvider,
} from "../../../commands/score-expr";
import type { FunctionContext } from "../../context";
import { emitInto } from "../item-slot";
import { NbtView } from "../data-view/view";
import type { StoreNumType } from "../../../commands/execute";
import { convert } from "./convert";
import { dot, max, min, sum } from "./reduce";
import { fail } from "./errors";
import type { Operand, Val } from "./types";

// `·` as dot product at multiplication precedence. Registering it also stops jsep treating
// it as an identifier character.
jsep.addBinaryOp("·", 10);

/**
 * Score arithmetic written as a formula, e.g. `` math`${a} + ${b} * 2`.into(out) ``. It
 * becomes one `/compute` on 26.3+ and a `scoreboard players operation` chain below that.
 *
 * ```ts
 * math`-${dot} + min((${distSq} - ${ropeLenSq}) / ${BAUM_DIV}, ${BAUM_MAX})`.into(coef);
 * math`vec(${i} · ${g}, ${j} · ${g}, ${k} · ${g}) / 100000`.into(local);
 * ```
 *
 * Holes are `Score`, `ScoreVec3`, numbers or other `math` expressions.
 *
 * Lists of any length: `math.sum(xs)`, `math.max(xs)`, `math.min(xs)`, `math.dot(xs, weights)`,
 * each one flat node.
 *
 * Everywhere: `+ - * / %`, unary `-`, `min`, `max`, `clamp`, `abs`, `dot`, `cross`, `len2`, `vec`.
 * `/` and `%` floor like the scoreboard. Vector holes apply per axis.
 *
 * 26.3+ only (throws on older targets): `sqrt`, `sin`, `cos`, `pow`, `exp`, `tanh`, `sigmoid`, `avg`, `round`,
 * `floor`, `ceil`, `len`, fractional literals, and `ContextInt`/`ContextFloat` providers:
 *
 * ```ts
 * math`round(${ContextFloat.uniform(0, 1)} * ${spread}) + ${base}`.into(out);
 * ```
 *
 * These are float and truncate once at the destination, so `sqrt(${x}) / 2` halves the real
 * root. Careful: `%` is truncated on the float side, so `-5 % 2` is `1` as int but `-1` as
 * float.
 *
 * Scaled slots (`score.scaled(1000)`) are read and written as real values, and literals are
 * real too: `math\`${vel} * 0.995 - 0.049\`.into(vel)`. Same-scale `+ - min max abs` stays
 * integer; anything else goes through floats and rounds at the destination, so it needs 26.3.
 * Float32 keeps millimetres exact to about 4,000 blocks from 0.
 */
export function math(
  strings: TemplateStringsArray,
  ...holes: Operand[]
): MathExpr {
  const src = strings.reduce((joined, part, idx) => joined + `_${idx - 1}` + part);
  let tree: jsep.Expression;
  try {
    tree = jsep(src);
  } catch (err) {
    const at = (err as { index?: number }).index;
    fail((err as Error).message.replace(/ at character \d+$/, ""), src, at);
  }
  return new MathExpr(convert(tree, src, holes));
}

// List forms, for lists too long to write out: `math.dot(xs, weights).into(out)`.
math.sum = sum;
math.max = max;
math.min = min;
math.dot = dot;

/** Whether `e` reads the score slot `s`, whatever the scale. */
const reads = (expr: ExprNode, score: Score): boolean =>
  (expr.kind === "score" && expr.score.sameSlot(score)) ||
  (expr.kind === "op" && expr.args.some((arg) => reads(arg, score)));

/** A parsed {@link math} formula, waiting for a destination. */
export class MathExpr {
  /** @internal */
  constructor(readonly val: Val) {}

  /**
   * Emit `dest = <this>`. A vector formula needs a `ScoreVec3` destination.
   *
   * A number view takes the value straight from `/compute` on 26.3+, with no score between.
   * `type` defaults to the view's own type, else int; `precision` is steps per unit kept,
   * default 1 for an int and 1000 otherwise:
   *
   *   math`floor(abs(${shown}) * 10) % 10`.into(text.index(3));
   *   math`max(${value}, 0)`.into(bar.scale.index(1), { type: "float" });
   */
  into(dest: Score | ScoreVec3, asCaller?: FunctionContext): void;
  into(
    dest: NbtView,
    opts?: { type?: StoreNumType; precision?: number },
  ): void;
  into(
    dest: Score | ScoreVec3 | NbtView,
    opt?: FunctionContext | { type?: StoreNumType; precision?: number },
  ): void {
    if (dest instanceof NbtView) {
      const opts = (opt ?? {}) as { type?: StoreNumType; precision?: number };
      const type = opts.type ?? dest.num ?? "int";
      const precision =
        opts.precision ?? (type === "int" || type === "long" ? 1 : 1000);
      const asAmbient = emitInto(undefined, "math``.into");
      // The scratch score only holds the value when the formula falls back to a scoreboard chain.
      const scratch = asAmbient.let().scaled(precision);
      emitScoreExpr(
        scratch,
        this.scalar("into(view)"),
        asAmbient,
        dest.storeClause(type, 1 / precision),
      );
      return;
    }
    const asCaller = opt as FunctionContext | undefined;
    if (this.val.vec) {
      if (dest instanceof Score)
        throw new Error(
          "math``: this formula is a vector - `into()` needs a ScoreVec3 destination (use `· ` or `len2()` to reduce it to a scalar).",
        );
      const axes = this.val.e;
      // Axes are written one at a time, so a later axis must not read an earlier written slot.
      dest.components.forEach((slot, i) => {
        if (axes.some((expr, j) => j > i && reads(expr, slot)))
          throw new Error(
            "math``: this vector formula reads its own destination across axes (e.g. `cross(a, b)` into `a`) - write it into a scratch vector first.",
          );
      });
      dest.components.forEach((slot, axis) =>
        emitScoreExpr(slot, axes[axis], asCaller),
      );
      return;
    }
    if (!(dest instanceof Score))
      throw new Error(
        "math``: this formula is a scalar - `into()` needs a single Score destination, not a ScoreVec3.",
      );
    emitScoreExpr(dest, this.val.e, asCaller);
  }

  /**
   * The formula as a `/compute` argument, for destinations `.into()` can't reach. 26.3+
   * only.
   */
  get provider(): ContextIntProvider {
    return toProvider(this.scalar("provider"));
  }

  /** {@link provider}, left on the float side - for a `float` store target. */
  get floatProvider(): ContextFloatProvider {
    return toFloatProvider(this.scalar("floatProvider"));
  }

  private scalar(what: string): ExprNode {
    if (this.val.vec)
      throw new Error(
        `math\`\`: this formula is a vector - \`${what}\` is one expression (use \`·\`/\`dot()\`/\`len()\` to reduce it to a scalar, or take an axis).`,
      );
    return this.val.e;
  }
}

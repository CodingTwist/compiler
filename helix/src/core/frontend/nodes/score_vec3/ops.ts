// Per-axis arithmetic on three score slots.
import { Score } from "../score";
import { ScoreTarget } from "../../../values/score_target";
import { litE, opE, scoreE, type ExprOp } from "../expr";
import { emitScoreExpr } from "../../../commands/score-expr";
import { clampScore } from "../fixed";
import type { FunctionContext } from "../../context";

/** The arithmetic half of {@link ScoreVec3}: assign, add, scale, dot and friends. */
export class ScoreVec3Ops<S extends number = number> {
  constructor(
    public readonly x: Score<S>,
    public readonly y: Score<S>,
    public readonly z: Score<S>,
  ) {}

  /** The three components as a tuple (e.g. for `store result score` reads). */
  get components(): readonly [Score, Score, Score] {
    return [this.x, this.y, this.z];
  }

  /** `this = other` (component-wise `=`). */
  assign(other: ScoreVec3Ops<S>, asCaller?: FunctionContext): this {
    this.x.assign(other.x, asCaller);
    this.y.assign(other.y, asCaller);
    this.z.assign(other.z, asCaller);
    return this;
  }

  /** Per axis, `dest = f(dest, operand)` as one expression. */
  protected each(
    op: ExprOp,
    rhs: (axis: 0 | 1 | 2) => Score,
    asCaller?: FunctionContext,
  ): this {
    this.components.forEach((score, axis) =>
      emitScoreExpr(score, opE(op, scoreE(score), scoreE(rhs(axis as 0 | 1 | 2))), asCaller),
    );
    return this;
  }

  /** `k` as a score: itself, or a literal set once into `#_k` rather than per axis. */
  protected slot(factor: Score | number, asCaller?: FunctionContext): Score {
    if (typeof factor !== "number") return factor;
    const score = this.x.objective.score(ScoreTarget("#_k"));
    emitScoreExpr(score, litE(factor), asCaller);
    return score;
  }

  /** `this += other`. */
  add(other: ScoreVec3Ops, asCaller?: FunctionContext): this {
    return this.each("add", (axis) => other.components[axis], asCaller);
  }

  /** `this -= other`. */
  sub(other: ScoreVec3Ops, asCaller?: FunctionContext): this {
    return this.each("sub", (axis) => other.components[axis], asCaller);
  }

  /** Scale every axis by `k` (`*=`). */
  scale(factor: Score | number, asCaller?: FunctionContext): this {
    const score = this.slot(factor, asCaller);
    return this.each("mul", () => score, asCaller);
  }

  /** Divide every axis by `k` (`/=`, integer floor). */
  divide(divisor: Score | number, asCaller?: FunctionContext): this {
    const score = this.slot(divisor, asCaller);
    return this.each("div", () => score, asCaller);
  }

  /** Clamp every axis into `[lo, hi]` (`< hi` then `> lo`). */
  clamp(lo: Score, hi: Score, asCaller?: FunctionContext): this {
    for (const score of this.components) clampScore(score, lo, hi, asCaller);
    return this;
  }

  /**
   * Dot product into `out`, as one expression. Uses an internal temp, so no scratch slot
   * needed.
   */
  dot(other: ScoreVec3Ops, out: Score, asCaller?: FunctionContext): Score {
    emitScoreExpr(
      out,
      opE(
        "add",
        ...this.components.map((score, axis) =>
          opE("mul", scoreE(score), scoreE(other.components[axis])),
        ),
      ),
      asCaller,
    );
    return out;
  }

  /** Squared length `|v|^2 = v·v` (into `out`). */
  lengthSquared(out: Score, asCaller?: FunctionContext): Score {
    return this.dot(this, out, asCaller);
  }
}

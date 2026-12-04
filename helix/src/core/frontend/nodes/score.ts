import { TellrawPart } from "./tellraw_part";

import { ExpressionNode, Range } from "../../ir/node";
import {
  ScoreCompareNode,
  ScoreRangeNode,
  resolveCondition,
  type Condition,
} from "../../commands/if";
import { toChains } from "../../commands/if/normalize";
import {
  scoreOpNode,
  scoreLitNode,
  playersNode,
  ScoreOperator,
} from "../../commands/scoreboard";
import { currentContext, type EmitContext } from "../context/ambient";
import { Objective } from "./objective";
import { FunctionContext } from "../context";
import { ScoreTarget } from "../../values/score_target";
import type { NbtView } from "./data-view/view";
import type { Stopwatch } from "./stopwatch";

/** A scoreboard slot; `S` is its {@link Score.scale}, so hovers and mismatched ops show the units. */
export class Score<S extends number = number>
  extends TellrawPart
  implements ExpressionNode
{
  type: string = "score";

  constructor(
    public objective: Objective,
    public target: ScoreTarget,
    /**
     * Stored units per real unit: at 1000 the score holds thousandths. `math` formulas, literals
     * and comparisons use real values and convert at the slot.
     */
    public readonly scale: S = 1 as S,
  ) {
    super();
  }

  /** This slot holding `scale` units per real unit, e.g. `.scaled(Unit.MM)` for millimetres. */
  scaled<K extends number>(scale: K): Score<K> {
    return new Score(this.objective, this.target, scale);
  }

  /**
   * This slot read as a raw integer.
   * @internal
   */
  unscaled(): Score<1> {
    return new Score(this.objective, this.target, 1);
  }

  /**
   * Whether `other` is the same scoreboard slot, whatever its scale.
   * @internal
   */
  sameSlot(other: Score): boolean {
    return this.objective === other.objective && this.target === other.target;
  }

  /** A real `value` in stored units, rounded to the nearest one. */
  private stored(value: number): number {
    return Math.round(value * this.scale);
  }

  /** Throws when `other` stores a different scale, since mixing them silently mixes units. */
  private sameScale(other: Score): void {
    if (other.scale !== this.scale)
      throw new Error(
        `Score: can't combine scale ${this.scale} with scale ${other.scale} in one scoreboard operation - use math\`\` to convert.`,
      );
  }

  /** `matches <range>`: true when the score is in `range`. */
  matches(range: Range): ExpressionNode {
    return new ScoreRangeNode(this.target, this.objective, range);
  }

  /** True when the score holds a value (`if score <this> = <this>`), since an unset score fails every compare. */
  isSet(): ExpressionNode {
    return this.compare("=", this);
  }

  /** `this = input`. */
  equal(input: number | Score<S>): ExpressionNode {
    return this.compare("=", input);
  }

  /** `this > input`. */
  greaterThan(input: number | Score<S>): ExpressionNode {
    return this.compare(">", input);
  }

  /** `this < input`. */
  lessThan(input: number | Score<S>): ExpressionNode {
    return this.compare("<", input);
  }

  /** `this >= input`. */
  atLeast(input: number | Score<S>): ExpressionNode {
    return this.compare(">=", input);
  }

  /** `this <= input`. */
  atMost(input: number | Score<S>): ExpressionNode {
    return this.compare("<=", input);
  }

  /** A compare against another score, or `matches <range>` for a literal. */
  private compare(
    op: ScoreCompareNode["operator"],
    input: number | Score<S>,
  ): ExpressionNode {
    if (input instanceof Score) {
      this.sameScale(input);
      return new ScoreCompareNode(
        this.target,
        this.objective,
        op,
        input.target,
        input.objective,
      );
    }
    // Scores are integers, so bounds round inward and strict bounds are one step in.
    // Snap float error first, so 0.049 at scale 1000 is 49, not 49.00000000000001.
    const raw = input * this.scale;
    const value =
      Math.abs(raw - Math.round(raw)) < 1e-9 ? Math.round(raw) : raw;
    if (op === "=" && !Number.isInteger(value))
      throw new Error(
        `Score: ${input} isn't a whole unit at scale ${this.scale}, so it can never be equal - compare a range instead.`,
      );
    const min =
      op === ">"
        ? Math.floor(value) + 1
        : op === "=" || op === ">="
          ? Math.ceil(value)
          : undefined;
    const max =
      op === "<"
        ? Math.ceil(value) - 1
        : op === "=" || op === "<="
          ? Math.floor(value)
          : undefined;
    return new ScoreRangeNode(this.target, this.objective, new Range(min, max));
  }

  /** The explicit `ctx` if given, else the ambient one. */
  private emitter(asCaller?: FunctionContext): EmitContext {
    const target = asCaller ?? currentContext();
    if (!target)
      throw new Error(
        "Score mutation has no active context: call it inside a build()/run()/if() callback, or pass ctx explicitly.",
      );
    return target;
  }

  /**
   * `scoreboard players set <this> <value>`; given a number view, reads it in at this slot's
   * scale; given a stopwatch, its seconds at this slot's scale; given a condition (as `ctx.if`
   * takes), 1 when it holds and 0 when not.
   *
   *   sneaking.set(Detect.entity(Selector.self().predicate(sneak)))
   */
  set(value: number | NbtView | Stopwatch | Condition, asCaller?: FunctionContext): this {
    if (typeof value === "number") {
      this.emitter(asCaller).emit(
        scoreLitNode("set", this, this.stored(value)),
      );
      return this;
    }
    const asHere = this.emitter(asCaller) as FunctionContext;
    if ("emitGet" in value) {
      const view = value as NbtView | Stopwatch;
      asHere
        .execute()
        .storeResultScore(this)
        .run((asCallerStoring) =>
          view.emitGet(
            asCallerStoring,
            this.scale === 1 ? undefined : this.scale,
          ),
        );
      return this;
    }
    const cond = resolveCondition(asHere, value as Condition);
    const chains = toChains(cond);
    // A failed clause before the last stops the chain before store runs, leaving the old value.
    if (chains.length === 1 && chains[0].length === 1)
      asHere
        .execute()
        .storeSuccessScore(this.unscaled())
        .clauses(chains[0])
        .done();
    else {
      this.unscaled().set(0, asHere);
      if (chains.length)
        asHere.if(cond, (asHolds) => void this.unscaled().set(1, asHolds));
    }
    return this;
  }

  /**
   * How many entities or items `detector` matches (`execute store result score ... if
   * entity|items ...`).
   *
   *   awake.setCount(Detect.entity(mobs().tag(AWAKE)))
   */
  setCount(detector: Condition, asCaller?: FunctionContext): this {
    const asHere = this.emitter(asCaller) as FunctionContext;
    const chains = toChains(resolveCondition(asHere, detector));
    // Only one clause: a failed clause before it would skip the store and keep the old count.
    const last =
      chains.length === 1 && chains[0].length === 1 ? chains[0][0] : undefined;
    if (
      !last ||
      !["entity", "items", "itemsBlock"].includes(last.kind) ||
      !("mode" in last) ||
      last.mode !== "if"
    )
      throw new Error(
        "Score.setCount: counts one entity or items check; wrap other conditions in an if around it, or use set(condition) for 1 or 0.",
      );
    asHere
      .execute()
      .storeResultScore(this.unscaled())
      .clauses(chains[0])
      .done();
    return this;
  }

  /**
   * The result of the command `body` runs (`execute store result score ... run ...`).
   *
   *   now.setResult(() => asPlayer.time().queryGametime())
   */
  setResult(
    body: (asStoring: FunctionContext) => void,
    asCaller?: FunctionContext,
  ): this {
    (this.emitter(asCaller) as FunctionContext)
      .execute()
      .storeResultScore(this.unscaled())
      .run(body);
    return this;
  }

  /** 1 if the command `body` runs succeeds, else 0 (`execute store success score ... run ...`). */
  setSuccess(
    body: (asStoring: FunctionContext) => void,
    asCaller?: FunctionContext,
  ): this {
    (this.emitter(asCaller) as FunctionContext)
      .execute()
      .storeSuccessScore(this.unscaled())
      .run(body);
    return this;
  }

  /** `scoreboard players add <this> <value>`. */
  add(value: number, asCaller?: FunctionContext): this {
    const stored = this.stored(value);
    this.emitter(asCaller).emit(scoreLitNode("add", this, stored));
    return this;
  }

  /** `scoreboard players remove <this> <value>`. */
  remove(value: number, asCaller?: FunctionContext): this {
    const stored = this.stored(value);
    this.emitter(asCaller).emit(scoreLitNode("remove", this, stored));
    return this;
  }

  /** Takes one off while above zero, for cooldowns and timers ticked down each tick. */
  countDown(asCaller?: FunctionContext): this {
    (this.emitter(asCaller) as FunctionContext)
      .execute()
      .ifScoreMatches(this.unscaled(), Range.atLeast(1))
      .run((asCallerIf) => void this.unscaled().remove(1, asCallerIf));
    return this;
  }

  /** `scoreboard players get <this>`: the score as the command's result. */
  get(asCaller?: FunctionContext): this {
    this.emitter(asCaller).emit(playersNode("get", this));
    return this;
  }

  /** `scoreboard players reset <this>` - un-set this holder's score entirely. */
  reset(asCaller?: FunctionContext): this {
    this.emitter(asCaller).emit(playersNode("reset", this));
    return this;
  }

  /** `scoreboard players enable <this>`: lets the holder run `/trigger` on this trigger objective once. */
  enable(asCaller?: FunctionContext): this {
    if (this.objective.kind !== "trigger")
      throw new Error(
        `Objective "${this.objective.getName()}" must be trigger to enable`,
      );
    this.emitter(asCaller).emit(playersNode("enable", this));
    return this;
  }

  /**
   * `scoreboard players operation <this> <op> <other>`. Chains; prefer the named verbs
   * (`plus`, `times`...).
   *
   * Emits into the ambient context; pass `ctx` to override. See {@link currentContext}.
   */
  operation(
    op: ScoreOperator,
    other: Score<S>,
    asCaller?: FunctionContext,
  ): this {
    this.sameScale(other);
    this.emitter(asCaller).emit(scoreOpNode(this, op, other));
    return this;
  }

  /** `this = other` (`scoreboard players operation ... =`). */
  assign(other: Score<S>, asCaller?: FunctionContext): this {
    return this.operation("=", other, asCaller);
  }
  /** `this += other`. (`add` is taken for the literal `scoreboard players add`.) */
  plus(other: Score<S>, asCaller?: FunctionContext): this {
    return this.operation("+=", other, asCaller);
  }
  /** `this -= other`. (`remove` is taken for the literal `scoreboard players remove`.) */
  minus(other: Score<S>, asCaller?: FunctionContext): this {
    return this.operation("-=", other, asCaller);
  }
  /** `this *= other`. */
  times(other: Score<S>, asCaller?: FunctionContext): this {
    return this.operation("*=", other, asCaller);
  }
  /** `this /= other` (integer division, floors toward -infinity). */
  divide(other: Score<S>, asCaller?: FunctionContext): this {
    return this.operation("/=", other, asCaller);
  }
  /** `this %= other`. */
  modulo(other: Score<S>, asCaller?: FunctionContext): this {
    return this.operation("%=", other, asCaller);
  }
  /** `this = min(this, other)` (`<`). */
  min(other: Score<S>, asCaller?: FunctionContext): this {
    return this.operation("<", other, asCaller);
  }
  /** `this = max(this, other)` (`>`). */
  max(other: Score<S>, asCaller?: FunctionContext): this {
    return this.operation(">", other, asCaller);
  }
  /** Swap the two scores (`><`). */
  swap(other: Score<S>, asCaller?: FunctionContext): this {
    return this.operation("><", other, asCaller);
  }
}

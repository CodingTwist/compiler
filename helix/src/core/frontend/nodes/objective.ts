import { FunctionContext } from "..";
import { Score } from "./score";
import { ScoreboardNode, scoreInitNode } from "../../commands/scoreboard";
import type { Component } from "../../values/component";
import { currentContext } from "../context/ambient";
import { Selector } from "./selector";
import { ScoreTarget } from "../../values/score_target";
import { asItem, type ItemLike } from "../../values/item/like";

/**
 * An objective's criterion: `dummy`, `trigger`, or any vanilla `minecraft.*` criterion.
 * Build statistics with helpers like {@link usedStatCriteria}.
 */
export type ObjectiveKind =
  | "dummy"
  | "trigger"
  | VanillaCriterion
  | `minecraft.${string}`
  | `killedByTeam.${string}`
  | `teamkill.${string}`;

/** Vanilla criteria that mirror a live player property (hunger, health...) every tick. */
export type VanillaCriterion =
  | "deathCount"
  | "playerKillCount"
  | "totalKillCount"
  | "health"
  | "food"
  | "air"
  | "armor"
  | "xp"
  | "level";

/**
 * The `minecraft.used:<item>` criterion for `item`, for right-click detection.
 * Reset it each tick; `>= 1` next tick means a use.
 */
export function usedStatCriteria(item: ItemLike): ObjectiveKind {
  // Statistic criteria use a dot, not a colon: `minecraft.carrot_on_a_stick`.
  return `minecraft.used:${asItem(item).baseId().replace(":", ".")}` as ObjectiveKind;
}

/** A scoreboard objective. Get one from `dp.objective(name)`; `.score(target)` reads a slot. */
export class Objective {
  constructor(
    public objective: string,
    public kind: ObjectiveKind = "dummy",
    /** The name shown on the sidebar and list, if not the objective's own name. */
    public displayName?: Component,
  ) {}

  /** The objective's name. */
  getName(): string {
    return this.objective;
  }

  /** @internal */
  toJson() {
    return this.objective;
  }

  /** A score holder on this objective: a `Selector` or a fake-player `ScoreTarget`. */
  score(target: ScoreTarget | Selector) {
    return new Score(
      this,
      target instanceof Selector ? ScoreTarget(target) : target,
    );
  }

  /**
   * `scoreboard objectives add`: creates this objective, into the ambient context or `ctx`.
   *
   * Objectives from `dp.objective` are already created at load; this is for ones built with `new`.
   */
  init(asCaller?: FunctionContext): this {
    const target = asCaller ?? currentContext();
    if (!target)
      throw new Error(
        "Objective.init has no active context: call it inside a build() callback, or pass ctx.",
      );
    target.emit(scoreInitNode(this));
    return this;
  }

  /** `scoreboard objectives remove`, into the ambient context or `ctx`. Clears every score. */
  remove(asCaller?: FunctionContext): this {
    this.emitIn(
      asCaller,
      new ScoreboardNode(["objectives", "remove"], {
        objective: this.objective,
      }),
    );
    return this;
  }

  /** `scoreboard players reset * <this>`: un-sets every holder's score but keeps the objective. */
  resetAll(asCaller?: FunctionContext): this {
    this.score(ScoreTarget("*")).reset(asCaller);
    return this;
  }

  /** `scoreboard objectives setdisplay <slot>`, e.g. `"sidebar"` or `"sidebar.team.green"`. */
  setDisplay(slot: string, asCaller?: FunctionContext): this {
    this.emitIn(
      asCaller,
      new ScoreboardNode(["objectives", "setdisplay"], {
        slot,
        objective: this.objective,
      }),
    );
    return this;
  }

  private emitIn(
    asCaller: FunctionContext | undefined,
    node: ScoreboardNode,
  ): void {
    const target = asCaller ?? currentContext();
    if (!target)
      throw new Error(
        "Objective has no active context: call it inside a build() callback, or pass ctx.",
      );
    target.emit(node);
  }
}

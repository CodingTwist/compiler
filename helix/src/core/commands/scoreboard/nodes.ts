// The scoreboard node, and builders for each `scoreboard` command shape.
import { ASTNode } from "../../ir/node";
import { Objective } from "../../frontend/nodes/objective";
import { Score } from "../../frontend/nodes/score";
import { ArgInput } from "../../values/value";

/** The `scoreboard players operation` operators. */
export type ScoreOperator =
  | "="
  | "+="
  | "-="
  | "*="
  | "/="
  | "%="
  | "<"
  | ">"
  | "><";

export class ScoreboardNode extends ASTNode {
  readonly type = "scoreboard";
  constructor(
    /** The literal spine after `scoreboard`, e.g. `["players", "add"]`. */
    public readonly spine: string[],
    /** Args keyed by the command tree's own argument names. */
    public readonly args: Record<string, ArgInput>,
  ) {
    super();
  }
}

/** `scoreboard objectives add <objective> <criteria>` - declare/init an objective. */
export const scoreInitNode = (objective: Objective): ScoreboardNode =>
  new ScoreboardNode(["objectives", "add"], {
    objective: objective.getName(),
    criteria: objective.kind,
    ...(objective.displayName ? { displayName: objective.displayName } : {}),
  });

/** `scoreboard players operation <a> <op> <b>` - score arithmetic. */
export const scoreOpNode = (
  score: Score,
  op: ScoreOperator,
  other: Score,
): ScoreboardNode =>
  new ScoreboardNode(["players", "operation"], {
    targets: score.target,
    targetObjective: score.objective.getName(),
    operation: op,
    source: other.target,
    sourceObjective: other.objective.getName(),
  });

/**
 * `scoreboard players set|add|remove <target> <objective> <value>` - literal arithmetic.
 * A negative add or remove flips to the other verb, since both only parse amounts >= 0.
 */
export const scoreLitNode = (
  verb: "set" | "add" | "remove",
  score: Score,
  value: number,
): ScoreboardNode => {
  const flip = verb !== "set" && value < 0;
  return new ScoreboardNode(
    ["players", flip ? (verb === "add" ? "remove" : "add") : verb],
    {
      targets: score.target,
      objective: score.objective.getName(),
      score: flip ? -value : value,
    },
  );
};

/**
 * `scoreboard players get|reset|enable <target> <objective>`. The holder arg is `targets`,
 * except `get` uses `target`.
 */
export const playersNode = (
  verb: "get" | "reset" | "enable",
  score: Score,
): ScoreboardNode =>
  new ScoreboardNode(["players", verb], {
    [verb === "get" ? "target" : "targets"]: score.target,
    objective: score.objective.getName(),
  });

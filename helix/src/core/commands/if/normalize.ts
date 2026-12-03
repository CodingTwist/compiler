// Flattens a condition tree into OR-of-AND `execute` clause chains, pushing `not` down to `unless`.
import { ExpressionNode } from "../../ir/node";
import { Score } from "../../frontend/nodes/score";
import type { Clause } from "../execute/types";
import {
  AndNode,
  ClausesNode,
  NotNode,
  OrNode,
  PredicateCheckNode,
  ScoreCompareNode,
  ScoreRangeNode,
} from "./nodes";

/** One `execute` chain's clauses; a condition is a list of these, any of which passes. */
export type Chain = Clause[];

// Shifts that always succeed once, so a negated guard can keep them.
const PURE_SHIFTS = new Set<Clause["kind"]>([
  "in",
  "positioned",
  "rotated",
  "facing",
  "anchored",
  "align",
]);

/** The chains `cond` passes on: none never passes, one empty chain always does. */
export function toChains(cond: ExpressionNode): Chain[] {
  if (cond instanceof ScoreRangeNode) {
    const score = new Score(cond.targetObjective, cond.target);
    return [[{ kind: "scoreMatches", mode: "if", score, range: cond.range }]];
  }
  if (cond instanceof ScoreCompareNode) {
    const score = new Score(cond.targetObjective, cond.target);
    const source = new Score(cond.sourceObjective, cond.source);
    return [[{ kind: "scoreCompare", mode: "if", a: score, op: cond.operator, b: source }]];
  }
  if (cond instanceof PredicateCheckNode)
    return [[{ kind: "predicate", mode: "if", id: cond.predicateId }]];
  if (cond instanceof ClausesNode) return [cond.clauses];
  if (cond instanceof OrNode)
    return cond.conds.flatMap((part) => toChains(part as ExpressionNode));
  if (cond instanceof AndNode)
    return product(cond.conds.map((part) => toChains(part as ExpressionNode)));
  // not(a or b) = not a and not b.
  if (cond instanceof NotNode)
    return product(toChains(cond.cond as ExpressionNode).map(negate));
  throw new Error(`Unsupported condition: ${cond.type}`);
}

/** Every way to pick one chain from each list, joined. */
// ponytail: grows as the product of the OR sizes; fine for hand-written conditions.
function product(lists: Chain[][]): Chain[] {
  return lists.reduce<Chain[]>(
    (acc, list) => acc.flatMap((chain) => list.map((next) => join(chain, next))),
    [[]],
  );
}

/** Both chains in one, with the one that moves position last so it can't move the other. */
function join(chain: Chain, next: Chain): Chain {
  const moves = (links: Chain) => links.some((clause) => !("mode" in clause));
  if (!moves(chain)) return [...chain, ...next];
  if (!moves(next)) return [...next, ...chain];
  throw new Error(
    "and() can hold only one condition that changes position or executor",
  );
}

/** The chains that pass exactly when `chain` fails: one per guard, flipped, under the shifts before it. */
function negate(chain: Chain): Chain[] {
  const shifts: Chain = [];
  const out: Chain[] = [];
  for (const clause of chain) {
    if (PURE_SHIFTS.has(clause.kind)) shifts.push(clause);
    else if ("mode" in clause && (clause.mode === "if" || clause.mode === "unless")) {
      out.push([
        ...shifts,
        { ...clause, mode: clause.mode === "if" ? "unless" : "if" } as Clause,
      ]);
    } else
      throw new Error(`not() can't negate a condition that uses \`${clause.kind}\``);
  }
  return out;
}

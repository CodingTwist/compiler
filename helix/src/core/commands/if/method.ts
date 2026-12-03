// Installs `ctx.if(condition, then).elif(...).else(...)`.
import { ExpressionNode, FunctionNode } from "../../ir/node";
import { FunctionContext } from "../../frontend/context";
import { runInContext } from "../../frontend/context/ambient";
import { ExecuteBuilder } from "../execute/builder";
import { ExecuteNode } from "../execute/types";
import {
  AndNode,
  ClausesNode,
  IfElseNode,
  NotNode,
  OrNode,
  type Condition,
  type IfBuilder,
} from "./nodes";

declare module "../../frontend/context" {
  interface FunctionContext {
    /**
     * Runs `thenFn` when `condition` holds; chain `.elif(...)` and `.else(...)`.
     *
     * Takes a score check, a {@link Detector}, or `and`/`or`/`not` of them.
     */
    if(condition: Condition, thenFn: (asCaller: FunctionContext) => void): IfBuilder;
    /**
     * Runs the body of the first case whose condition holds; chain `.else(...)` for when none
     * does. `ctx.if` with an `elif` per case after the first.
     */
    cases(
      cases: readonly (readonly [Condition, (asCaller: FunctionContext) => void])[],
    ): IfBuilder;
  }
}

/** `c` with its detectors run into clause nodes; they run on a chain that is never emitted. */
export function resolveCondition(
  asCaller: FunctionContext,
  cond: Condition,
): ExpressionNode {
  if (typeof cond === "function") {
    const chain = new ExecuteNode();
    cond(new ExecuteBuilder(asCaller, chain));
    return new ClausesNode(chain.clauses);
  }
  if (cond instanceof AndNode)
    return new AndNode(cond.conds.map((x) => resolveCondition(asCaller, x)));
  if (cond instanceof OrNode)
    return new OrNode(cond.conds.map((x) => resolveCondition(asCaller, x)));
  if (cond instanceof NotNode) return new NotNode(resolveCondition(asCaller, cond.cond));
  return cond;
}

FunctionContext.prototype.if = function (
  this: FunctionContext,
  condition: Condition,
  thenFn: (asCaller: FunctionContext) => void,
): IfBuilder {
  // A fully-composed child context over `fn`, carrying this context's version.
  const newChild = (fn: FunctionNode): FunctionContext =>
    new (this.constructor as new (fn: FunctionNode) => FunctionContext)(fn);

  const thenBody = this.createChildFunction("if");
  runInContext(newChild(thenBody), thenFn);

  const node = new IfElseNode(resolveCondition(this, condition), thenBody);
  this.emit(node);
  // An or() or elif/else may need its branch recorded; the IR decides per version.
  this.fn.root.branchRecords.push(node);

  const builder: IfBuilder = {
    elif: (cond, fn) => {
      const body = this.createChildFunction("elif");
      runInContext(newChild(body), fn);
      node.elifs.push({ condition: resolveCondition(this, cond), body });
      return builder;
    },
    else: (fn) => {
      const body = this.createChildFunction("else");
      runInContext(newChild(body), fn);
      node.elseBody = body;
    },
  };

  return builder;
};

FunctionContext.prototype.cases = function (
  this: FunctionContext,
  cases: readonly (readonly [Condition, (asCaller: FunctionContext) => void])[],
): IfBuilder {
  const [first, ...rest] = cases;
  if (!first) throw new Error("cases: needs at least one case");
  return rest.reduce(
    (chain, [cond, fn]) => chain.elif(cond, fn),
    this.if(first[0], first[1]),
  );
};

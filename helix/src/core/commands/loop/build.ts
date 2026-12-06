// `buildLoop`: the pass, recursion and exit every loop is built from.
import { ASTNode, ExpressionNode, FunctionNode } from "../../ir/node";
import { FunctionContext } from "../../frontend/context";
import { runInContext } from "../../frontend/context/ambient";
import type { Detector } from "../../frontend/detect";
import {
  AndNode,
  ClausesNode,
  IfElseNode,
  resolveCondition,
  type Condition,
} from "../if";
import { toChains } from "../if/normalize";
import type { Clause } from "../execute/types";
import { LoopNode, type Unroll } from "./node";

/**
 * What {@link buildLoop} adds around the author's body.
 * @internal
 */
export interface LoopParts {
  advance?: Detector;
  init?: ASTNode[];
  /** Runs after the body in each pass, before the recursion. */
  tail?: (asCaller: FunctionContext) => void;
  /** Built from the resolved condition, so a Detector is only applied once. */
  unroll?: (condition: ExpressionNode) => Unroll | undefined;
  /**
   * Extra condition the loop form checks, e.g. a pass counter.
   *
   * It must hold on entry: the self-calling form leaves it out of the first check.
   */
  extra?: ExpressionNode;
}

/**
 * Builds and emits a loop in `ctx`, returning its step so `else` can attach.
 * @internal
 */
export function buildLoop(
  asCaller: FunctionContext,
  cond: Condition,
  body: (asCaller: FunctionContext) => void,
  parts: LoopParts,
): {
  step: IfElseNode;
  child: (fn: FunctionNode) => FunctionContext;
  loopCtx: FunctionContext;
} {
  const child = (fn: FunctionNode): FunctionContext =>
    new (asCaller.constructor as new (fn: FunctionNode) => FunctionContext)(fn);
  const loop = asCaller.createChildFunction("while");
  const loopCtx = child(loop);
  // Resolved once: a Detector may mutate the selectors it's given.
  const shift = parts.advance
    ? (resolveCondition(loopCtx, parts.advance) as ClausesNode).clauses
    : [];
  /** `execute <advance> [<guard>] run return run function <target>`, as a node. */
  const call = (target: FunctionNode, guard: Clause[] = []): IfElseNode => {
    const fn = loopCtx.createChildFunction("again");
    // `return run` so a value returned deeper reaches the loop's caller.
    runInContext(child(fn), (asFn) => asFn.returnRun((x) => x.emit(target)));
    return new IfElseNode(new ClausesNode([...shift, ...guard]), fn);
  };

  const pass = loopCtx.createChildFunction("pass");
  let bodyEnd = 0;
  runInContext(child(pass), (asPass) => {
    body(asPass);
    bodyEnd = pass.nodes.length;
    parts.tail?.(asPass);
    asPass.emit(call(loop));
  });

  const condition = resolveCondition(loopCtx, cond);
  const checked = parts.extra
    ? new AndNode([condition, parts.extra])
    : condition;
  const step = new IfElseNode(checked, pass);
  const chains = toChains(checked);
  let selfCall: LoopNode["selfCall"];
  if (chains.length === 1) {
    const enter = loopCtx.createChildFunction("enter");
    runInContext(child(enter), (asEnter) => asEnter.emit(pass));
    selfCall = {
      enter: new IfElseNode(condition, enter),
      again: call(pass, chains[0]),
    };
  }
  asCaller.emit(
    new LoopNode(
      loop,
      step,
      bodyEnd,
      parts.init ?? [],
      !!parts.advance,
      parts.unroll?.(condition),
      selfCall,
    ),
  );
  return { step, child, loopCtx };
}

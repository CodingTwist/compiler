// `ctx.while`, and the loop node every loop builds: a private recursive function, or copies.
import { unsupported } from "../../../versions/registry";
import { COMMAND_SINCE } from "../../../versions/data/ids";
import { ASTNode, ExpressionNode, FunctionNode } from "../../ir/node";
import { CodegenContext, CommandHandler } from "../../ir/commandhandler";
import { commitLines, functionCall, renderLines } from "../../ir/generate";
import { callLine } from "../../ir/line-info";
import { supportsCommand } from "../../../versions/capabilities";
import { FunctionContext } from "../../frontend/context";
import { runInContext } from "../../frontend/context/ambient";
import type { Score } from "../../frontend/nodes/score";
import type { Detector } from "../../frontend/detect";
import { AndNode, ClausesNode, IfElseNode, IfHandler, resolveCondition, type Condition } from "../if";
import { toChains } from "../if/normalize";
import type { Clause } from "../execute/types";
import { scoreLitNode } from "../scoreboard";
import { allocLocal } from "../local";
import { emitUnrolled, withNodes } from "./unroll";

/** The `else` continuation returned by `ctx.while(...)`. */
export interface LoopBuilder {
  /** Runs where the loop stopped, once its condition fails. A `return` in the body skips it. */
  else(fn: (ctx: FunctionContext) => void): void;
}

/** Options for `ctx.while`. */
export interface LoopOptions {
  /** Context shifts for each next pass, e.g. `(e) => e.positioned(Pos.local(0, 0, 0.5))`. */
  advance?: Detector;
  /** Most passes. A small cap with no `advance` or `else` lets helix write the passes out in place. */
  max?: number;
}

/** A fixed pass count the loop may be unrolled to. */
export type Unroll =
  /** `repeat`: each copy sets `i` to its pass number. */
  | { kind: "count"; n: number; i: Score }
  /** `while` with `max`: each copy runs under `condition`, which stays false once it fails. */
  | { kind: "max"; n: number; condition: ExpressionNode };

/** A call to a loop function, whose lines are `step`: pass then recurse, else exit. */
export class LoopNode extends ASTNode {
  type = "loop";

  constructor(
    public loop: FunctionNode,
    public step: IfElseNode,
    /** How many of the pass's nodes are the author's body; the rest count and recurse. */
    public bodyEnd: number,
    /** Counter setup, emitted only when it stays a loop. */
    public init: ASTNode[],
    public advanced: boolean,
    public unroll?: Unroll,
    /**
     * With no `else`, the pass can call itself: `enter` is the first check and `again` replaces
     * the pass's last node. Absent when the condition is an `or`, which needs one line per chain.
     */
    public selfCall?: { enter: IfElseNode; again: IfElseNode },
  ) {
    super();
  }
}

export class LoopHandler extends CommandHandler<LoopNode> {
  type = "loop";

  generate(node: LoopNode, ctx: CodegenContext): void {
    if (node.unroll && ctx.datapack.optimize.unroll !== false && emitUnrolled(node, ctx)) return;
    // Without `return run` the exit branch can't be skipped once a deeper pass has run.
    if (!supportsCommand(ctx.version, ["return", "run"])) {
      unsupported("ctx.while (it needs `return run`)", COMMAND_SINCE["return run"], ctx.version);
    }
    for (const n of node.init) ctx.dispatcher.dispatch(n, ctx);
    if (node.selfCall && !node.step.elseBody) return this.selfCalling(node, node.selfCall, ctx);
    const { name } = node.loop;
    // A body can be rendered more than once (folding tries it), but the function is written once.
    if (!ctx.datapack.files.has(name))
      commitLines(name, ctx.datapack, new IfHandler().branchLines(node.step, ctx, true));
    ctx.emit(functionCall(ctx.datapack, name), callLine(name));
  }

  /** `execute if <cond> run function pass`, the pass ending in a guarded call to itself. */
  private selfCalling(node: LoopNode, { enter, again }: NonNullable<LoopNode["selfCall"]>, ctx: CodegenContext): void {
    const pass = node.step.thenBody;
    if (!ctx.datapack.files.has(pass.name)) {
      const nodes = [...pass.nodes.slice(0, -1), again];
      commitLines(pass.name, ctx.datapack, withNodes(pass, nodes, () => renderLines(pass, ctx.datapack, ctx.dispatcher)));
    }
    ctx.dispatcher.dispatch(enter, ctx);
  }
}

/** What {@link buildLoop} adds around the author's body. */
interface LoopParts {
  advance?: Detector;
  init?: ASTNode[];
  /** Runs after the body in each pass, before the recursion. */
  tail?: (ctx: FunctionContext) => void;
  /** Built from the resolved condition, so a Detector is only applied once. */
  unroll?: (condition: ExpressionNode) => Unroll | undefined;
  /** Extra condition the loop form checks, e.g. a pass counter. */
  extra?: ExpressionNode;
}

/** Builds and emits a loop in `ctx`, returning its step so `else` can attach. */
export function buildLoop(
  ctx: FunctionContext,
  cond: Condition,
  body: (ctx: FunctionContext) => void,
  parts: LoopParts,
): { step: IfElseNode; child: (fn: FunctionNode) => FunctionContext; loopCtx: FunctionContext } {
  const child = (fn: FunctionNode): FunctionContext =>
    new (ctx.constructor as new (fn: FunctionNode) => FunctionContext)(fn);
  const loop = ctx.createChildFunction("while");
  const loopCtx = child(loop);
  // Resolved once: a Detector may mutate the selectors it's given.
  const shift = parts.advance ? (resolveCondition(loopCtx, parts.advance) as ClausesNode).clauses : [];
  /** `execute <advance> [<guard>] run return run function <target>`, as a node. */
  const call = (target: FunctionNode, guard: Clause[] = []): IfElseNode => {
    const fn = loopCtx.createChildFunction("again");
    // `return run` so a value returned deeper reaches the loop's caller.
    runInContext(child(fn), (c) => c.returnRun((x) => x.emit(target)));
    return new IfElseNode(new ClausesNode([...shift, ...guard]), fn);
  };

  const pass = loopCtx.createChildFunction("pass");
  let bodyEnd = 0;
  runInContext(child(pass), (c) => {
    body(c);
    bodyEnd = pass.nodes.length;
    parts.tail?.(c);
    c.emit(call(loop));
  });

  const condition = resolveCondition(loopCtx, cond);
  const checked = parts.extra ? new AndNode([condition, parts.extra]) : condition;
  const step = new IfElseNode(checked, pass);
  const chains = toChains(checked);
  let selfCall: LoopNode["selfCall"];
  if (chains.length === 1) {
    const enter = loopCtx.createChildFunction("enter");
    runInContext(child(enter), (c) => c.emit(pass));
    selfCall = { enter: new IfElseNode(checked, enter), again: call(pass, chains[0]) };
  }
  ctx.emit(
    new LoopNode(loop, step, bodyEnd, parts.init ?? [], !!parts.advance, parts.unroll?.(condition), selfCall),
  );
  return { step, child, loopCtx };
}

declare module "../../frontend/context" {
  interface FunctionContext {
    /**
     * Runs `body` while `cond` holds, checked before each pass.
     *
     * Compiles to a recursive function, so the command chain limit caps passes per tick. A
     * `return` at the top of the body ends the loop and returns its value. Needs `return run`,
     * unless a small `max` lets it unroll.
     */
    while(cond: Condition, body: (ctx: FunctionContext) => void, opts?: LoopOptions): LoopBuilder;
  }
}

FunctionContext.prototype.while = function (
  this: FunctionContext,
  cond: Condition,
  body: (ctx: FunctionContext) => void,
  opts: LoopOptions = {},
): LoopBuilder {
  const { max, advance } = opts;
  const counter = max === undefined ? undefined : allocLocal(this.fn);
  const { step, child, loopCtx } = buildLoop(this, cond, body, {
    advance,
    init: counter ? [scoreLitNode("set", counter, max!)] : [],
    tail: counter && ((c) => void counter.remove(1, c)),
    extra: counter?.atLeast(1),
    unroll: (condition) =>
      max === undefined || advance ? undefined : { kind: "max", n: max, condition },
  });
  return {
    else: (fn) => {
      const exit = loopCtx.createChildFunction("else");
      runInContext(child(exit), fn);
      step.elseBody = exit;
    },
  };
};

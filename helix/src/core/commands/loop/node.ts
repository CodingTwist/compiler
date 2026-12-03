// The loop node every loop emits, and its handler: copies, a self-calling pass, or pass + exit.
import { unsupported } from "../../../versions/registry";
import { COMMAND_SINCE } from "../../../versions/data/ids";
import { ASTNode, ExpressionNode, FunctionNode } from "../../ir/node";
import { CodegenContext, CommandHandler } from "../../ir/commandhandler";
import { commitLines, functionCall, renderLines } from "../../ir/generate";
import { callLine } from "../../ir/line-info";
import { supportsCommand } from "../../../versions/capabilities";
import type { Score } from "../../frontend/nodes/score";
import { IfElseNode, IfHandler } from "../if";
import { emitUnrolled, withNodes } from "./unroll";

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

  generate(node: LoopNode, codegen: CodegenContext): void {
    if (
      node.unroll &&
      codegen.datapack.optimize.unroll !== false &&
      emitUnrolled(node, codegen)
    )
      return;
    // Without `return run` the exit branch can't be skipped once a deeper pass has run.
    if (!supportsCommand(codegen.version, ["return", "run"])) {
      unsupported(
        "ctx.while (it needs `return run`)",
        COMMAND_SINCE["return run"],
        codegen.version,
      );
    }
    for (const init of node.init) codegen.dispatcher.dispatch(init, codegen);
    if (node.selfCall && !node.step.elseBody)
      return this.selfCalling(node, node.selfCall, codegen);
    const { name } = node.loop;
    // A body can be rendered more than once (folding tries it), but the function is written once.
    if (!codegen.datapack.files.has(name))
      commitLines(
        name,
        codegen.datapack,
        new IfHandler().branchLines(node.step, codegen, true),
      );
    codegen.emit(functionCall(codegen.datapack, name), callLine(name));
  }

  /** `execute if <cond> run function pass`, the pass ending in a guarded call to itself. */
  private selfCalling(
    node: LoopNode,
    { enter, again }: NonNullable<LoopNode["selfCall"]>,
    codegen: CodegenContext,
  ): void {
    const pass = node.step.thenBody;
    if (!codegen.datapack.files.has(pass.name)) {
      const nodes = [...pass.nodes.slice(0, -1), again];
      commitLines(
        pass.name,
        codegen.datapack,
        withNodes(pass, nodes, () =>
          renderLines(pass, codegen.datapack, codegen.dispatcher),
        ),
      );
    }
    codegen.dispatcher.dispatch(enter, codegen);
  }
}

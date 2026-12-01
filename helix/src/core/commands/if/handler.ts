// Lowers `ctx.if(...)` to `execute if ... run` lines, folding nested guards into one chain.
import { ASTNode, FunctionNode, Range } from "../../ir/node";
import { scoreLitNode } from "../scoreboard";
import { CodegenContext, CommandHandler } from "../../ir/commandhandler";
import {
  commitLines,
  FORKS,
  generateRunTargetLine,
  generateSingleNodeLine,
} from "../../ir/generate";
import { supportsCommand } from "../../../versions/capabilities";
import type { LineInfo } from "../../ir/line-info";
import { foldLink, type ChainLink } from "./links";
import { IfElseNode } from "./nodes";
import { toChains } from "./normalize";
import { emitUnder, returnRun, type Line } from "./render";
import { emitSearch, splitBranches } from "./split";

// `return run` stops a forking command after its first entity, and a body's own `return` must
// stay in its own function.
const inlineUnderReturn = (cmd: string, info: LineInfo) =>
  !info.exits && !FORKS.test(cmd);

export class IfHandler extends CommandHandler<IfElseNode> {
  type = "if_else";

  generate(node: IfElseNode, ctx: CodegenContext): void {
    const chains = toChains(node.condition);
    if (node.elifs.length === 0 && !node.elseBody && chains.length <= 1) {
      if (chains.length)
        this.emitBodyChain(
          ctx,
          [{ kind: "clauses", clauses: chains[0] }],
          node.thenBody,
        );
    } else if (supportsCommand(ctx.version, ["return", "run"])) {
      this.emitBranches(node, ctx);
    } else {
      this.emitTracked(node, ctx);
    }
  }

  /**
   * Lowers if/elif/else into one private function where each branch is `return run`, so at
   * most one runs and each condition is checked before any body has run.
   */
  private emitBranches(node: IfElseNode, ctx: CodegenContext): void {
    const name = `${node.thenBody.name}_chain`;
    const lines = this.splitLines(node, ctx) ?? this.branchLines(node, ctx);
    const call = commitLines(name, ctx.datapack, lines);
    ctx.emit(call.cmd, call.info);
  }

  /**
   * The branch function as a search over score ranges, for a long chain on one score (see
   * {@link splitBranches}); undefined for any other chain or with `optimize.splitChains: false`.
   */
  private splitLines(
    node: IfElseNode,
    ctx: CodegenContext,
  ): CodegenContext | undefined {
    if (ctx.datapack.optimize.splitChains === false) return undefined;
    const branches = splitBranches(node, ctx.version);
    if (!branches) return undefined;
    const out = new CodegenContext(ctx.datapack, ctx.dispatcher);
    emitSearch(
      out,
      branches.map(({ test, body }) => ({
        test,
        line: this.returnLine(body, ctx),
      })),
      node.elseBody && this.returnLine(node.elseBody, ctx),
      `${node.thenBody.name}_split`,
    );
    return out;
  }

  /** `return run <body>` (`return 0` for an empty body), keeping forks and returns in their own function. */
  private returnLine(body: FunctionNode, ctx: CodegenContext): Line {
    const call = generateRunTargetLine(body, ctx.datapack, ctx.dispatcher, {
      inline: inlineUnderReturn,
    });
    return call.cmd
      ? returnRun(call)
      : { cmd: "return 0", info: { ...call.info, exits: true } };
  }

  /**
   * The lines of {@link emitBranches}' branch function, uncommitted.
   *
   * `returnElse` returns the else body's result too, so a loop's exit value reaches its caller.
   */
  branchLines(
    node: IfElseNode,
    ctx: CodegenContext,
    returnElse = false,
  ): CodegenContext {
    const { datapack: dp, dispatcher } = ctx;
    const branch = new CodegenContext(dp, dispatcher);
    for (const { condition, body } of [
      { condition: node.condition, body: node.thenBody },
      ...node.elifs,
    ]) {
      // An empty body still has to stop the later branches.
      const line = this.returnLine(body, ctx);
      // Each chain of an `or` returns, so the body runs once however many pass.
      for (const clauses of toChains(condition))
        emitUnder(branch, [{ kind: "clauses", clauses }], line);
    }
    if (node.elseBody && returnElse) {
      const line = this.returnLine(node.elseBody, ctx);
      if (line.cmd !== "return 0") branch.emit(line.cmd, line.info);
    } else if (node.elseBody) {
      const call = generateRunTargetLine(node.elseBody, dp, dispatcher);
      if (call.cmd) branch.emit(call.cmd, call.info);
    }
    return branch;
  }

  /**
   * Pre-`return run` lowering: every condition sets `taken` to its branch number unless an
   * earlier one did, then each body runs under its number, so conditions are all checked first.
   */
  private emitTracked(node: IfElseNode, ctx: CodegenContext): void {
    const { taken } = node;
    if (!taken)
      throw new Error(
        `if/elif/else on ${ctx.version.id} needs a local, which ctx.if allocates`,
      );
    const { datapack: dp, dispatcher } = ctx;
    const is = (n: number): ChainLink => ({
      kind: "clauses",
      clauses: [
        {
          k: "scoreMatches",
          mode: "if",
          score: taken,
          range: Range.exactly(n),
        },
      ],
    });
    dispatcher.dispatch(scoreLitNode("set", taken, 0), ctx);
    const branches = [
      { condition: node.condition, body: node.thenBody },
      ...node.elifs,
    ];
    branches.forEach(({ condition }, i) => {
      const mark = generateSingleNodeLine(
        scoreLitNode("set", taken, i + 1),
        dp,
        dispatcher,
      );
      for (const clauses of toChains(condition))
        emitUnder(ctx, [is(0), { kind: "clauses", clauses }], mark);
    });
    branches.forEach(({ body }, i) =>
      this.emitBodyChain(ctx, [is(i + 1)], body),
    );
    if (node.elseBody) this.emitBodyChain(ctx, [is(0)], node.elseBody);
  }

  /**
   * Folds a body that is just another guard into this chain, so it emits one `execute ... if
   * ... if ... run`
   * instead of `execute ... run execute ...`. No extra function is created.
   */
  private emitBodyChain(
    ctx: CodegenContext,
    chain: ChainLink[],
    body: FunctionNode,
  ): void {
    if (body.nodes.length === 1) {
      const folded = foldLink(body.nodes[0]);
      if (folded) {
        if (folded.next.kind === "body") {
          this.emitBodyChain(ctx, [...chain, folded.link], folded.next.body);
        } else {
          this.emitNodeChain(ctx, [...chain, folded.link], folded.next.node);
        }
        return;
      }
    }
    const call = generateRunTargetLine(body, ctx.datapack, ctx.dispatcher);
    if (call.cmd) emitUnder(ctx, chain, call);
  }

  /**
   * Same folding past an `EntityGuardNode`, whose command is a single node, so the terminal
   * renders
   * with `generateSingleNode`.
   */
  private emitNodeChain(
    ctx: CodegenContext,
    chain: ChainLink[],
    node: ASTNode,
  ): void {
    const folded = foldLink(node);
    if (folded) {
      if (folded.next.kind === "body") {
        this.emitBodyChain(ctx, [...chain, folded.link], folded.next.body);
      } else {
        this.emitNodeChain(ctx, [...chain, folded.link], folded.next.node);
      }
      return;
    }
    emitUnder(
      ctx,
      chain,
      generateSingleNodeLine(node, ctx.datapack, ctx.dispatcher),
    );
  }
}

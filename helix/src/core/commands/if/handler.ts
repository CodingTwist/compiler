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

  generate(node: IfElseNode, codegen: CodegenContext): void {
    const chains = toChains(node.condition);
    if (node.elifs.length === 0 && !node.elseBody && chains.length <= 1) {
      if (chains.length)
        this.emitBodyChain(
          codegen,
          [{ kind: "clauses", clauses: chains[0] }],
          node.thenBody,
        );
    } else if (supportsCommand(codegen.version, ["return", "run"])) {
      this.emitBranches(node, codegen);
    } else {
      this.emitTracked(node, codegen);
    }
  }

  /**
   * Lowers if/elif/else into one private function where each branch is `return run`, so at
   * most one runs and each condition is checked before any body has run.
   */
  private emitBranches(node: IfElseNode, codegen: CodegenContext): void {
    const name = `${node.thenBody.name}_chain`;
    const lines = this.splitLines(node, codegen) ?? this.branchLines(node, codegen);
    const call = commitLines(name, codegen.datapack, lines);
    codegen.emit(call.cmd, call.info);
  }

  /**
   * The branch function as a search over score ranges, for a long chain on one score (see
   * {@link splitBranches}); undefined for any other chain or with `optimize.splitChains: false`.
   */
  private splitLines(
    node: IfElseNode,
    codegen: CodegenContext,
  ): CodegenContext | undefined {
    if (codegen.datapack.optimize.splitChains === false) return undefined;
    const branches = splitBranches(node, codegen.version);
    if (!branches) return undefined;
    const out = new CodegenContext(codegen.datapack, codegen.dispatcher);
    emitSearch(
      out,
      branches.map(({ test, body }) => ({
        test,
        line: this.returnLine(body, codegen),
      })),
      node.elseBody && this.returnLine(node.elseBody, codegen),
      `${node.thenBody.name}_split`,
    );
    return out;
  }

  /** `return run <body>` (`return 0` for an empty body), keeping forks and returns in their own function. */
  private returnLine(body: FunctionNode, codegen: CodegenContext): Line {
    const call = generateRunTargetLine(body, codegen.datapack, codegen.dispatcher, {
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
    codegen: CodegenContext,
    returnElse = false,
  ): CodegenContext {
    const { datapack: dp, dispatcher } = codegen;
    const branch = new CodegenContext(dp, dispatcher);
    for (const { condition, body } of [
      { condition: node.condition, body: node.thenBody },
      ...node.elifs,
    ]) {
      // An empty body still has to stop the later branches.
      const line = this.returnLine(body, codegen);
      // Each chain of an `or` returns, so the body runs once however many pass.
      for (const clauses of toChains(condition))
        emitUnder(branch, [{ kind: "clauses", clauses }], line);
    }
    if (node.elseBody && returnElse) {
      const line = this.returnLine(node.elseBody, codegen);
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
  private emitTracked(node: IfElseNode, codegen: CodegenContext): void {
    const { taken } = node;
    if (!taken)
      throw new Error(
        `if/elif/else on ${codegen.version.id} needs a local, which ctx.if allocates`,
      );
    const { datapack: dp, dispatcher } = codegen;
    const is = (value: number): ChainLink => ({
      kind: "clauses",
      clauses: [
        {
          kind: "scoreMatches",
          mode: "if",
          score: taken,
          range: Range.exactly(value),
        },
      ],
    });
    dispatcher.dispatch(scoreLitNode("set", taken, 0), codegen);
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
        emitUnder(codegen, [is(0), { kind: "clauses", clauses }], mark);
    });
    branches.forEach(({ body }, i) =>
      this.emitBodyChain(codegen, [is(i + 1)], body),
    );
    if (node.elseBody) this.emitBodyChain(codegen, [is(0)], node.elseBody);
  }

  /**
   * Folds a body that is just another guard into this chain, so it emits one `execute ... if
   * ... if ... run`
   * instead of `execute ... run execute ...`. No extra function is created.
   */
  private emitBodyChain(
    codegen: CodegenContext,
    chain: ChainLink[],
    body: FunctionNode,
  ): void {
    if (body.nodes.length === 1) {
      const folded = foldLink(body.nodes[0]);
      if (folded) {
        if (folded.next.kind === "body") {
          this.emitBodyChain(codegen, [...chain, folded.link], folded.next.body);
        } else {
          this.emitNodeChain(codegen, [...chain, folded.link], folded.next.node);
        }
        return;
      }
    }
    const call = generateRunTargetLine(body, codegen.datapack, codegen.dispatcher);
    if (call.cmd) emitUnder(codegen, chain, call);
  }

  /**
   * Same folding past an `EntityGuardNode`, whose command is a single node, so the terminal
   * renders
   * with `generateSingleNode`.
   */
  private emitNodeChain(
    codegen: CodegenContext,
    chain: ChainLink[],
    node: ASTNode,
  ): void {
    const folded = foldLink(node);
    if (folded) {
      if (folded.next.kind === "body") {
        this.emitBodyChain(codegen, [...chain, folded.link], folded.next.body);
      } else {
        this.emitNodeChain(codegen, [...chain, folded.link], folded.next.node);
      }
      return;
    }
    emitUnder(
      codegen,
      chain,
      generateSingleNodeLine(node, codegen.datapack, codegen.dispatcher),
    );
  }
}

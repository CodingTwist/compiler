// Lowers `execute` chains and `return run` to command lines.
import { ASTNode, FunctionNode } from "../../ir/node";
import { CodegenContext, CommandHandler } from "../../ir/commandhandler";
import { generateRunTargetLine, runClause } from "../../ir/generate";
import { chainLine, worst } from "../../ir/line-info";
import { buildTokens, lit, raw } from "../../ir/command-builder";
import { clause, effect, shared as sharedClause, staysPlaced } from "./render";
import { ExecuteNode } from "./types";

export class ExecuteHandler extends CommandHandler<ExecuteNode> {
  readonly type: ExecuteNode["type"] = "execute";

  generate(node: ExecuteNode, codegen: CodegenContext): void {
    const version = codegen.version;
    // A bare chain's result can be a count, so only chains that `run` may limit entity
    // tests to one.
    const existence = !!node.runBody;
    const parts = node.clauses.map((part) =>
      clause(part, version, codegen.datapack.name, existence),
    );
    const shared = node.clauses.map((clause, i) => sharedClause(clause, parts[i]));
    const own = worst(...node.clauses.map((clause) => effect(clause)));
    const calls = node.clauses.flatMap((clause) =>
      clause.kind === "callFunction" ? [clause.fn.getName()] : [],
    );
    let body;
    if (node.runBody) {
      // An empty body is a no-op unless a `store` clause reads its result.
      const keepEmpty = node.clauses.some((clause) => clause.kind.startsWith("store"));
      const target = generateRunTargetLine(
        node.runBody,
        codegen.datapack,
        codegen.dispatcher,
        { keepEmpty },
      );
      if (!target.cmd) return;
      // `execute run X` is just `X`.
      if (!parts.length) return codegen.emit(target.cmd, target.info);
      parts.push(runClause(target.cmd));
      body = target.info;
    }
    const cut = shared.indexOf(undefined);
    const placed = cut < 0 || node.clauses.slice(cut).every(staysPlaced);
    codegen.emit(
      buildTokens(version, [lit("execute"), raw(parts.join(" "))]),
      chainLine(shared, body, own, calls, placed),
    );
  }
}

/** `return run <command>`: runs a command and returns its result. Not in the generated `return.ts`. */
export class ReturnRunNode extends ASTNode {
  readonly type = "return_run";
  runBody?: FunctionNode;
}

export class ReturnRunHandler extends CommandHandler<ReturnRunNode> {
  readonly type: ReturnRunNode["type"] = "return_run";

  generate(node: ReturnRunNode, codegen: CodegenContext): void {
    if (!node.runBody) throw new Error("returnRun() body was never built");
    const { cmd, info } = generateRunTargetLine(
      node.runBody,
      codegen.datapack,
      codegen.dispatcher,
      { keepEmpty: true },
    );
    codegen.emit(buildTokens(codegen.version, [lit("return"), raw(`run ${cmd}`)]), {
      ...info,
      clauses: [],
      open: false,
      exits: true,
    });
  }
}

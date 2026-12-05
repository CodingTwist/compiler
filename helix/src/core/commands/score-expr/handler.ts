// Lowers a score expression: a short scoreboard chain when one exists, else one `/compute` on 26.3+.
import { CodegenContext, CommandHandler } from "../../ir/commandhandler";
import { buildTokens, lit, arg, raw } from "../../ir/command-builder";
import { hasCommandTree } from "../../ir/command-validator";
import { supportsCommand } from "../../../versions/capabilities";
import { VersionProfile } from "../../../versions/profile";
import { BrigadierNode } from "../../commandtree/tree";
import { ExprNode, isComputeOnly } from "../../frontend/nodes/expr";
import { unreadableHolder } from "../../ir/lower/provider";
import { renderValue } from "../../ir/lower/render";
import { ScoreExprNode } from "./node";
import { toProvider } from "./provider";
import { toScoreOps } from "./score-ops";
import { clause } from "../execute/render";

/**
 * Longest scoreboard chain used instead of `/compute` on 26.3+.
 * Each `/compute` builds a loot context and goes through `execute store`, while an operation
 * is two score lookups.
 */
// ponytail: limit read off the 26.3 bytecode, not measured; raise it if helix-profiler shows longer chains still win.
const MAX_CHAIN = 2;

/**
 * `/compute` exists and the profile has a command tree.
 * Unlike {@link supportsCommand}, a stub profile answers false, so packs don't switch to a
 * command the target may lack.
 */
const hasCompute = (version: VersionProfile): boolean =>
  hasCommandTree(version.commands as BrigadierNode | undefined) &&
  supportsCommand(version, ["compute"]);

/** Whether any node in `e` passes `test`. */
const some = (expr: ExprNode, test: (node: ExprNode) => boolean): boolean =>
  test(expr) || (expr.kind === "op" && expr.args.some((arg) => some(arg, test)));

/** Whether `e` has something only `/compute` can express. */
const needsCompute = (expr: ExprNode): boolean =>
  some(
    expr,
    (node) =>
      node.kind === "provider" ||
      (node.kind === "lit" && !Number.isInteger(node.value)) ||
      (node.kind === "op" && isComputeOnly(node.op)),
  );

/** Whether `e` reads a score through a selector `/compute` can't resolve. */
const readsSelector = (expr: ExprNode, version: VersionProfile): boolean =>
  some(
    expr,
    (node) =>
      node.kind === "score" &&
      unreadableHolder(renderValue(node.score.target, version)),
  );

export class ScoreExprCommand extends CommandHandler<ScoreExprNode> {
  readonly type: ScoreExprNode["type"] = "score-expr";

  generate(node: ScoreExprNode, codegen: CodegenContext): void {
    const { dest, expr, store } = node;
    const version = codegen.version;
    const holder = `${renderValue(dest.target, version)} ${dest.objective.getName()}`;
    const head = store
      ? clause(store, version, codegen.datapack.name, false)
      : `store result score ${holder}`;
    // `toScoreOps` throws for compute-only ops, so it's only called when the chain is allowed.
    const forced = !hasCompute(version) || readsSelector(expr, version);
    const chain =
      forced || !needsCompute(expr)
        ? toScoreOps(dest, expr, version)
        : undefined;
    if (chain && (forced || chain.length <= MAX_CHAIN)) {
      for (const step of chain) codegen.dispatcher.dispatch(step, codegen);
      if (store)
        codegen.emit(
          buildTokens(version, [
            lit("execute"),
            raw(`${head} run scoreboard players get ${holder}`),
          ]),
        );
      return;
    }
    // `compute` is validated alone; the `execute store ... run` head is raw because the
    // data's redirects drop it.
    const provider = toProvider(expr);
    const compute = buildTokens(version, [
      lit("compute"),
      lit("default"),
      lit("integer"),
      arg(renderValue(provider, version), provider),
    ]);
    codegen.emit(
      buildTokens(version, [
        lit("execute"),
        raw(`${head} run ${compute}`),
      ]),
    );
  }
}

import { ASTNode, Range } from "../ir/node";
import { CodegenContext, CommandHandler } from "../ir/commandhandler";
import { buildCommand } from "../ir/command-builder";
import { FunctionContext } from "../frontend/context";
import { commandLine, Effect } from "../ir/line-info";
// Type-only, or it would close the command-file import cycle.
import type { FunctionRef } from "../function_ref";

export class RandomValueNode extends ASTNode {
  type = "random_value";
  range: Range;

  constructor(
    private min: number,
    private max: number,
  ) {
    super();
    this.range = new Range(this.min, this.max);
  }
}

export class RandomCommand extends CommandHandler<RandomValueNode> {
  generate(node: RandomValueNode, ctx: CodegenContext): void {
    ctx.emit(
      buildCommand(ctx.version, ["random", "value"], {
        range: `${node.range}`,
      }),
      commandLine(Effect.NONE),
    );
  }
  readonly type: RandomValueNode["type"] = "random_value";
}

declare module "../frontend/context" {
  interface FunctionContext {
    /**
     * Rolls a random value. `random` needs 1.20.3+, so building for an older target throws.
     * Returns a node for other commands (e.g. score storeResult) to consume.
     */
    random(min: number, max: number): RandomValueNode;
    /**
     * Runs one of `cases` at random, each as likely as its weight.
     *
     *   ctx.pick([[3, (c) => c.say("common")], [1, rareDrop]]);
     *
     * Rolls once and dispatches on the roll in a child function, so a case's `return` ends only
     * the pick. Weights are positive integers. Needs `random` (1.20.3+).
     */
    pick(
      cases: readonly (readonly [
        weight: number,
        body: FunctionRef | ((ctx: FunctionContext) => void),
      ])[],
    ): void;
  }
}

FunctionContext.prototype.random = function (
  this: FunctionContext,
  min: number,
  max: number,
) {
  return new RandomValueNode(min, max);
};

FunctionContext.prototype.pick = function (this: FunctionContext, cases) {
  if (!cases.length) throw new Error("ctx.pick: needs at least one case");
  if (cases.some(([w]) => !Number.isInteger(w) || w < 1))
    throw new Error("ctx.pick: weights must be positive integers");
  const total = cases.reduce((n, [w]) => n + w, 0);
  this.execute().run((c) => {
    const roll = c.let();
    c.execute()
      .storeResultScore(roll)
      .run((b) => b.emit(b.random(0, total - 1)));
    let at = 0;
    c.dispatchScore(
      roll,
      cases.map(([w, body]) => ({
        range: new Range(at, (at += w) - 1),
        fn: body,
      })),
    );
  });
};

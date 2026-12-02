import type { FunctionContext } from "../context";
import type { Selector } from "./selector/selector";
import { TreeCommandNode, type CommandPart } from "../../ir/node";
import { Effect } from "../../ir/line-info";
import { argPart, litPart, single } from "../../commands/base";
import { emitInto } from "./item-slot";

type Unit = "levels" | "points";

/**
 * The experience of some players. Verbs emit into the ambient context; pass `ctx` to override.
 *
 *   ctx.self.xp.addLevels(5);
 *   ctx.execute().storeResultScore(level).run(() => ctx.self.xp.getLevels());
 */
export class XpRef {
  constructor(readonly target: Selector) {}

  /** `experience add ... levels`; negative takes levels away. */
  addLevels(n: number, ctx?: FunctionContext): this {
    return this.change("add", n, "levels", ctx);
  }

  /** `experience add ... points`; negative takes points away. */
  addPoints(n: number, ctx?: FunctionContext): this {
    return this.change("add", n, "points", ctx);
  }

  /** `experience set ... levels`. */
  setLevels(n: number, ctx?: FunctionContext): this {
    return this.change("set", n, "levels", ctx);
  }

  /** `experience set ... points`: points into the current level, so it can't pass the level's cap. */
  setPoints(n: number, ctx?: FunctionContext): this {
    return this.change("set", n, "points", ctx);
  }

  /** `experience query ... levels`: the level as the command's result. Takes one player. */
  getLevels(ctx?: FunctionContext): this {
    return this.query("levels", ctx);
  }

  /** `experience query ... points`: points into the current level as the command's result. Takes one player. */
  getPoints(ctx?: FunctionContext): this {
    return this.query("points", ctx);
  }

  private change(
    verb: "add" | "set",
    n: number,
    unit: Unit,
    ctx?: FunctionContext,
  ): this {
    this.target.buildPlayers(`xp.${verb}`);
    return this.emit(
      [
        litPart("experience"),
        litPart(verb),
        argPart(this.target),
        argPart(n),
        litPart(unit),
      ],
      ctx,
    );
  }

  private query(unit: Unit, ctx?: FunctionContext): this {
    this.target.buildPlayers("xp.get");
    return this.emit(
      [
        litPart("experience"),
        litPart("query"),
        argPart(single(this.target, "xp.get")),
        litPart(unit),
      ],
      ctx,
    );
  }

  private emit(parts: CommandPart[], ctx?: FunctionContext): this {
    const node = new TreeCommandNode("experience", {
      effect: Effect.EDITS,
      local: true,
    });
    node.parts = parts;
    emitInto(ctx, "xp").emit(node);
    return this;
  }
}

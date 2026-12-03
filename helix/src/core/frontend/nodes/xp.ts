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
 *   asCaller.self.xp.addLevels(5);
 *   asCaller.execute().storeResultScore(level).run(() => asCaller.self.xp.getLevels());
 */
export class XpRef {
  constructor(readonly target: Selector) {}

  /** `experience add ... levels`; negative takes levels away. */
  addLevels(levels: number, asCaller?: FunctionContext): this {
    return this.change("add", levels, "levels", asCaller);
  }

  /** `experience add ... points`; negative takes points away. */
  addPoints(points: number, asCaller?: FunctionContext): this {
    return this.change("add", points, "points", asCaller);
  }

  /** `experience set ... levels`. */
  setLevels(levels: number, asCaller?: FunctionContext): this {
    return this.change("set", levels, "levels", asCaller);
  }

  /** `experience set ... points`: points into the current level, so it can't pass the level's cap. */
  setPoints(points: number, asCaller?: FunctionContext): this {
    return this.change("set", points, "points", asCaller);
  }

  /** `experience query ... levels`: the level as the command's result. Takes one player. */
  getLevels(asCaller?: FunctionContext): this {
    return this.query("levels", asCaller);
  }

  /** `experience query ... points`: points into the current level as the command's result. Takes one player. */
  getPoints(asCaller?: FunctionContext): this {
    return this.query("points", asCaller);
  }

  private change(
    verb: "add" | "set",
    amount: number,
    unit: Unit,
    asCaller?: FunctionContext,
  ): this {
    this.target.buildPlayers(`xp.${verb}`);
    return this.emit(
      [
        litPart("experience"),
        litPart(verb),
        argPart(this.target),
        argPart(amount),
        litPart(unit),
      ],
      asCaller,
    );
  }

  private query(unit: Unit, asCaller?: FunctionContext): this {
    this.target.buildPlayers("xp.get");
    return this.emit(
      [
        litPart("experience"),
        litPart("query"),
        argPart(single(this.target, "xp.get")),
        litPart(unit),
      ],
      asCaller,
    );
  }

  private emit(parts: CommandPart[], asCaller?: FunctionContext): this {
    const node = new TreeCommandNode("experience", {
      effect: Effect.EDITS,
      local: true,
    });
    node.parts = parts;
    emitInto(asCaller, "xp").emit(node);
    return this;
  }
}

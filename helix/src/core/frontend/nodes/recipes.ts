import type { FunctionContext } from "../context";
import type { Selector } from "./selector/selector";
import type { Recipe } from "../../values";
import { TreeCommandNode } from "../../ir/node";
import { Effect } from "../../ir/line-info";
import { argPart, litPart } from "../../commands/base";
import { emitInto } from "./item-slot";

/**
 * The unlocked recipes of some players. Verbs emit into the ambient context; pass `ctx` to override.
 *
 *   players.recipes.give(Recipe("minecraft:iron_pickaxe"));
 */
export class RecipesRef {
  constructor(readonly target: Selector) {}

  /** `recipe give`: unlocks `recipe`, or every recipe when left out. */
  give(recipe?: Recipe, asCaller?: FunctionContext): this {
    return this.emit("give", recipe, asCaller);
  }

  /** `recipe take`: locks `recipe`, or every recipe when left out. */
  take(recipe?: Recipe, asCaller?: FunctionContext): this {
    return this.emit("take", recipe, asCaller);
  }

  private emit(
    verb: "give" | "take",
    recipe: Recipe | undefined,
    asCaller?: FunctionContext,
  ): this {
    this.target.buildPlayers(`recipes.${verb}`);
    const node = new TreeCommandNode("recipe", { effect: Effect.EDITS });
    node.parts = [
      litPart("recipe"),
      litPart(verb),
      argPart(this.target),
      recipe === undefined ? litPart("*") : argPart(recipe),
    ];
    emitInto(asCaller, "recipes").emit(node);
    return this;
  }
}

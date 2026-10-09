// Hand-refined (see HAND_REFINED in scripts/gen-commands.mjs) -- not regenerated.
import { CommandPart, TreeCommandNode } from "../ir/node";
import { Effect } from "../ir/line-info";
import { FunctionContext } from "../frontend/context";
import { CommandBuilder, litPart, argPart } from "./base";
import { Selector } from "../frontend/nodes/selector";
import type { Recipe } from "../values";

/** `recipe` */
export class RecipeBuilder extends CommandBuilder<TreeCommandNode> {
  /** `recipe give <targets> <recipe>`, or every recipe (`*`) when `recipe` is left out. */
  give(targets: Selector, recipe?: Recipe): this {
    this.$set(
      litPart("recipe"),
      litPart("give"),
      argPart(targets),
      recipe === undefined ? litPart("*") : argPart(recipe),
    );
    return this;
  }

  /** `recipe take <targets> <recipe>`, or every recipe (`*`) when `recipe` is left out. */
  take(targets: Selector, recipe?: Recipe): this {
    this.$set(
      litPart("recipe"),
      litPart("take"),
      argPart(targets),
      recipe === undefined ? litPart("*") : argPart(recipe),
    );
    return this;
  }
}

declare module "../frontend/context" {
  interface FunctionContext {
    /** Gives or takes players' recipes. Then `.give()` or `.take()`. */
    recipe(): RecipeBuilder;
  }
}

FunctionContext.prototype.recipe = function (this: FunctionContext) {
  const node = new TreeCommandNode("recipe", { effect: Effect.EDITS });
  this.emit(node);
  const parts: CommandPart[] = [litPart("recipe")];
  node.parts = parts;
  return new RecipeBuilder(node);
};

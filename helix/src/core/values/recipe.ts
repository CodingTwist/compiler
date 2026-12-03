import { CommandValue } from "./value";
import { ItemValue } from "./item";
import { asItem, type ItemClassRef } from "./item/like";
import { IdValue } from "./id";
import { normalizeId } from "../../versions/registry";

/** Anything usable as a recipe ingredient: an {@link ItemValue} (`Item.STICK`, `Item.tag(...)`) or an {@link IdValue}. */
export type Ingredient = ItemValue | IdValue;

/** An {@link Ingredient}, or a class that stands for an item. */
export type IngredientLike = Ingredient | ItemClassRef;

const toIngredient = (ing: IngredientLike): Ingredient =>
  typeof ing === "function" ? asItem(ing) : ing;

/** One recipe JSON field; ingredient fields are rendered per version by the IR. */
export type RecipePart =
  | { kind: "json"; value: unknown }
  | { kind: "ingredient"; ing: Ingredient }
  | { kind: "ingredients"; list: Ingredient[] }
  | { kind: "key"; key: Record<string, Ingredient> }
  | { kind: "result"; ing: Ingredient; count: number };

const json = (value: unknown): RecipePart => ({ kind: "json", value });
const ingredient = (ing: IngredientLike): RecipePart => ({
  kind: "ingredient",
  ing: toIngredient(ing),
});
const result = (ing: IngredientLike, count: number): RecipePart => ({
  kind: "result",
  ing: toIngredient(ing),
  count,
});

/**
 * A recipe, registered with `Datapack.recipe`. Rendered for the target version.
 *
 *   dp.recipe("ruby_block", RecipeDef.shaped(
 *     ["###", "###", "###"], { "#": Item.of("mypack:ruby") }, Item.of("mypack:ruby_block")));
 */
export class RecipeDef {
  /** The recipe's fields in output order. */
  private constructor(readonly parts: Record<string, RecipePart>) {}

  /** `minecraft:crafting_shaped` - a grid `pattern` keyed by single-char ingredients. */
  static shaped(
    pattern: string[],
    key: Record<string, IngredientLike>,
    res: IngredientLike,
    count = 1,
    category?: "building" | "redstone" | "equipment" | "misc",
  ): RecipeDef {
    return new RecipeDef({
      type: json("minecraft:crafting_shaped"),
      ...(category ? { category: json(category) } : {}),
      pattern: json(pattern),
      key: {
        kind: "key",
        key: Object.fromEntries(
          Object.entries(key).map(([symbol, like]) => [symbol, toIngredient(like)]),
        ),
      },
      result: result(res, count),
    });
  }

  /** `minecraft:crafting_shapeless` - an unordered list of ingredients. */
  static shapeless(
    ingredients: IngredientLike[],
    res: IngredientLike,
    count = 1,
  ): RecipeDef {
    return new RecipeDef({
      type: json("minecraft:crafting_shapeless"),
      ingredients: { kind: "ingredients", list: ingredients.map(toIngredient) },
      result: result(res, count),
    });
  }

  /**
   * A cooking recipe: `smelting` (default), `blasting`, `smoking` or `campfire_cooking`.
   * `experience`/`cookingtime` default to 0.1 / 200.
   */
  static cooking(
    ing: IngredientLike,
    res: IngredientLike,
    opts: {
      type?: "smelting" | "blasting" | "smoking" | "campfire_cooking";
      experience?: number;
      cookingtime?: number;
    } = {},
  ): RecipeDef {
    return new RecipeDef({
      type: json(`minecraft:${opts.type ?? "smelting"}`),
      ingredient: ingredient(ing),
      result: result(res, 1),
      experience: json(opts.experience ?? 0.1),
      cookingtime: json(opts.cookingtime ?? 200),
    });
  }

  /** `minecraft:stonecutting` - one ingredient to `count` of a result. */
  static stonecutting(
    ing: IngredientLike,
    res: IngredientLike,
    count = 1,
  ): RecipeDef {
    return new RecipeDef({
      type: json("minecraft:stonecutting"),
      ingredient: ingredient(ing),
      result: result(res, count),
    });
  }

  /** `minecraft:smithing_transform` - template + base + addition -> result (1.20+ smithing). */
  static smithingTransform(
    template: IngredientLike,
    base: IngredientLike,
    addition: IngredientLike,
    res: IngredientLike,
  ): RecipeDef {
    return new RecipeDef({
      type: json("minecraft:smithing_transform"),
      template: ingredient(template),
      base: ingredient(base),
      addition: ingredient(addition),
      result: result(res, 1),
    });
  }

  /** Escape hatch: a recipe by type id with already-built fields. */
  static of(type: string, fields: Record<string, unknown>): RecipeDef {
    const parts: Record<string, RecipePart> = { type: json(normalizeId(type)) };
    for (const [key, value] of Object.entries(fields)) parts[key] = json(value);
    return new RecipeDef(parts);
  }
}

/** A reference to a registered recipe (`<ns>:name`). */
export class RecipeRef implements CommandValue {
  constructor(readonly id: string) {}
  render(): string {
    return this.id;
  }
}

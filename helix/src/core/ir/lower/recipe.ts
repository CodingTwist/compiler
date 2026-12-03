// Lowers `RecipeDef` input to recipe JSON for a version.
import type { VersionProfile } from "../../../versions/profile";
import { ItemValue } from "../../values/item";
import type { Ingredient, RecipeDef, RecipePart } from "../../values/recipe";
import { componentsJson } from "./item/forms";

/** 1.20.5: ingredients became flat id strings and results `{id,count}`. */
const RECIPE_FLAT_DATA_VERSION = 3837;

/** An ingredient's id string (`minecraft:stick`, `#minecraft:planks`). */
export function ingredientId(ing: Ingredient): string {
  return ing instanceof ItemValue ? ing.baseId() : ing.render();
}

/** One ingredient: a flat id string (1.20.5+) or a `{item|tag: id}` object (pre). */
function ingredientJson(ing: Ingredient, version: VersionProfile): unknown {
  const id = ingredientId(ing);
  if (version.dataVersion >= RECIPE_FLAT_DATA_VERSION) return id;
  return id.startsWith("#") ? { tag: id.slice(1) } : { item: id };
}

function partJson(part: RecipePart, version: VersionProfile): unknown {
  switch (part.kind) {
    case "json":
      return part.value;
    case "ingredient":
      return ingredientJson(part.ing, version);
    case "ingredients":
      return part.list.map((ing) => ingredientJson(ing, version));
    case "key":
      return Object.fromEntries(
        Object.entries(part.key).map(([key, ing]) => [key, ingredientJson(ing, version)]),
      );
    case "result": {
      const key = version.dataVersion >= RECIPE_FLAT_DATA_VERSION ? "id" : "item";
      const out: Record<string, unknown> = {
        [key]: ingredientId(part.ing),
        count: part.count,
      };
      // A result built from a typed item keeps its components (1.20.5+).
      if (part.ing instanceof ItemValue) {
        const components = componentsJson(part.ing.state, version);
        if (Object.keys(components).length) out.components = components;
      }
      return out;
    }
  }
}

/** The recipe JSON for `r` on `v`. */
export function recipeJson(
  recipe: RecipeDef,
  version: VersionProfile,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(recipe.parts).map(([key, part]) => [key, partJson(part, version)]),
  );
}

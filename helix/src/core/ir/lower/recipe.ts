// Lowers `RecipeDef` input to recipe JSON for a version.
import type { VersionProfile } from "../../../versions/profile";
import { normalizeId } from "../../../versions/registry";
import { IdValue } from "../../values/id";
import { ItemValue } from "../../values/item";
import type { Ingredient, RecipeDef, RecipePart } from "../../values/recipe";
import { componentsJson } from "./item/forms";

/** 1.20.5: ingredients became flat id strings and results `{id,count}`. */
const RECIPE_FLAT_DATA_VERSION = 3837;

/** An ingredient's id string (`minecraft:stick`, `#minecraft:planks`). */
export function ingredientId(ing: Ingredient): string {
  if (ing instanceof ItemValue) return ing.baseId();
  if (ing instanceof IdValue) return ing.render();
  return ing.startsWith("#")
    ? "#" + normalizeId(ing.slice(1))
    : normalizeId(ing);
}

/** One ingredient: a flat id string (1.20.5+) or a `{item|tag: id}` object (pre). */
function ingredientJson(ing: Ingredient, v: VersionProfile): unknown {
  const id = ingredientId(ing);
  if (v.dataVersion >= RECIPE_FLAT_DATA_VERSION) return id;
  return id.startsWith("#") ? { tag: id.slice(1) } : { item: id };
}

function partJson(p: RecipePart, v: VersionProfile): unknown {
  switch (p.kind) {
    case "json":
      return p.value;
    case "ingredient":
      return ingredientJson(p.ing, v);
    case "ingredients":
      return p.list.map((ing) => ingredientJson(ing, v));
    case "key":
      return Object.fromEntries(
        Object.entries(p.key).map(([k, ing]) => [k, ingredientJson(ing, v)]),
      );
    case "result": {
      const key = v.dataVersion >= RECIPE_FLAT_DATA_VERSION ? "id" : "item";
      const out: Record<string, unknown> = { [key]: ingredientId(p.ing), count: p.count };
      // A result built from a typed item keeps its components (1.20.5+).
      if (p.ing instanceof ItemValue) {
        const components = componentsJson(p.ing.s, v);
        if (Object.keys(components).length) out.components = components;
      }
      return out;
    }
  }
}

/** The recipe JSON for `r` on `v`. */
export function recipeJson(
  r: RecipeDef,
  v: VersionProfile,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(r.parts).map(([k, p]) => [k, partJson(p, v)]),
  );
}

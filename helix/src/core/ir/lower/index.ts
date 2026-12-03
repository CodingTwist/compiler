// Lowering: turns input-only values into each version's command text and JSON.
//
//   renderValue(Item.DIAMOND.named("x"), v26_1_2)   // minecraft:diamond[custom_name=...]
//   predicateJson(Predicate.weather({ raining: true }), v1_21_4)
export { renderValue } from "./render";
export { advancementJson, criterionJson } from "./advancement";
export { predicateJson } from "./predicate";
export {
  itemComponents,
  itemPredicate,
  itemStack,
  itemStackNbt,
} from "./item/forms";
export { itemModifierJson, lootFunctionJson, lootTableJson } from "./loot";
export { recipeJson } from "./recipe";
export { providerJson } from "./provider";
export { biomeJson } from "./biome/def-json";
export { atLeast } from "./since";
export { modelJson } from "./model";
export { textJson, componentString } from "./text-json";

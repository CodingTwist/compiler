// Items: `Item.DIAMOND_SWORD.named("Excalibur").enchant("sharpness", 5)`.
//
// One `ItemValue` renders per version (components on 1.20.5+, NBT before) and per use (give
// stack, item predicate, components map, stack NBT), so an item always matches its own predicate.
export { ItemValue, ItemStackNbt, Item } from "./value";
/** @internal */
export { ItemPredicateArg } from "./value";
export { asItem, provideItem, type ItemClassRef, type ItemLike } from "./like";
export type { ItemState } from "./state";
export { ItemBuilder, type PotionContents } from "./builder";
export {
  ConsumeEffect,
  ItemUseAnimation,
  type Consumable,
  type EffectInstance,
  type ConsumeSound,
} from "./consumable";
export type { TextComponent } from "./state";
/** Typed vanilla item tag ids, e.g. `ITEM_TAGS.PLANKS`. */
export { ITEM_TAGS } from "../../../versions/data/ids";

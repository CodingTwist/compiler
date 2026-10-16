import "reflect-metadata";
import { Module, setModuleFactory } from "../core/module.decorator";
import { wireItem } from "./module";
import type { CustomItemMeta, ItemClass } from "./types";

/**
 * Marks a class as a custom item: a module whose methods are the item's behaviours.
 *
 * ```ts
 * @CustomItem({ name: "frost_wand", item: Item.STICK.named("Frost Wand") })
 * export class FrostWand implements ItemHooks {
 *   onUse(ctx: FunctionContext) { ... }
 * }
 *
 * @Module({ name: "app", imports: [FrostWand] })
 * ```
 *
 * Read its parts anywhere with {@link itemOf}. It gets a public `<name>/give`.
 */
export function CustomItem(meta: CustomItemMeta): ClassDecorator {
  return (target) => {
    Module(meta)(target);
    const item = target as unknown as ItemClass;
    setModuleFactory(item, () => wireItem(item, meta, new item()));
  };
}

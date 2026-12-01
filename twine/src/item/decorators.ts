import "reflect-metadata";
import { provideItem } from "@helix-mc/helix";
import type { ItemClassRef } from "@helix-mc/helix";
import { Module, setModuleFactory } from "../core/module.decorator";
import type { ModuleClass, ModuleRef } from "../core/module.interface";
import { ensureItem } from "./register";
import { setItemDecl, type ItemDecl } from "./state";
import type { BenchMeta, CustomItemMeta, UpgradeMeta } from "./types";

/** Records `decl` on `target` and makes it a module that registers the item, and an item helix takes. */
function declare(
  target: ItemClassRef,
  decl: ItemDecl,
  imports: ItemClassRef[],
): void {
  Module({
    name: decl.meta.name,
    env: decl.meta.env,
    imports: imports as ModuleRef[],
  })(target);
  setItemDecl(target, decl);
  setModuleFactory(target as unknown as ModuleClass, () => ({
    register: () => void ensureItem(target),
  }));
  provideItem(target, () => ensureItem(target).item);
}

/**
 * Declares an item. The class is the item: pass it wherever helix takes one, and put it in a
 * module's `imports`. Its behaviour goes in modules, as `@OnUse(Item)` and friends.
 *
 * ```ts
 * @CustomItem({ name: "fire_arrow", item: FIRE_ARROW,
 *   recipe: (self) => RecipeDef.shapeless([...eight, "minecraft:blaze_powder"], self, 8) })
 * export class FireArrow {}
 *
 * ctx.playerGive(sel, FireArrow, 16);
 * ```
 *
 * Gets a public `<name>/give`, and `give_upgrades` when it takes upgrades. Its upgrades come with it.
 */
export function CustomItem(meta: CustomItemMeta): ClassDecorator {
  return (target) =>
    declare(
      target as unknown as ItemClassRef,
      { kind: "item", meta },
      Object.values(meta.upgrades ?? {}),
    );
}

/**
 * Declares an upgrade: an item that installs its enchantment on any item that lists it in
 * `upgrades`. One enchantment, `<name>`, serves every item that takes it.
 */
export function Upgrade(meta: UpgradeMeta): ClassDecorator {
  return (target) =>
    declare(target as unknown as ItemClassRef, { kind: "upgrade", meta }, []);
}

/** Declares a workbench that fits `meta.for`'s upgrades. The class is its placer item. */
export function Bench(meta: BenchMeta): ClassDecorator {
  const filler = typeof meta.filler === "function" ? [meta.filler] : [];
  return (target) =>
    declare(target as unknown as ItemClassRef, { kind: "bench", meta }, [
      meta.for,
      ...filler,
    ]);
}

import { ItemValue } from "./value";

/**
 * A class that stands for an item, such as one a framework's item decorator registers.
 *
 * Typed as any class, since a decorator can't mark a class's type; {@link asItem} checks it.
 */
export type ItemClassRef = abstract new (...args: never[]) => object;

/** An item, or a class that stands for one. Every helix API that takes an item takes this. */
export type ItemLike = ItemValue | ItemClassRef;

const providers = new WeakMap<ItemClassRef, () => ItemValue>();

/**
 * Makes `cls` usable wherever an item is taken: `resolve` is called each time it's used.
 *
 * A mechanism for frameworks; twine's `@CustomItem` calls it.
 */
export function provideItem(cls: ItemClassRef, resolve: () => ItemValue): void {
  providers.set(cls, resolve);
}

/** The item `x` is or stands for. Throws for a class nothing provided. */
export function asItem(x: ItemLike): ItemValue {
  if (x instanceof ItemValue) return x;
  const resolve = providers.get(x);
  if (!resolve)
    throw new Error(`${x.name} isn't an item: decorate it with @CustomItem`);
  return resolve();
}

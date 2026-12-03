// Resolves item classes inside generated-schema arguments while they still can be.
import { asItem, type ItemClassRef } from "../item/like";

/**
 * `x` with every item class in it (at any depth) replaced by its item.
 *
 * Must run when the arguments are given: a framework only resolves its item classes while it
 * builds, which is over by the time the pack is lowered.
 */
export function resolveItems<T>(x: T): T {
  if (typeof x === "function") return asItem(x as unknown as ItemClassRef) as T;
  if (Array.isArray(x)) return x.map(resolveItems) as T;
  if (
    x !== null &&
    typeof x === "object" &&
    Object.getPrototypeOf(x) === Object.prototype
  )
    return Object.fromEntries(
      Object.entries(x).map(([key, element]) => [key, resolveItems(element)]),
    ) as T;
  return x;
}

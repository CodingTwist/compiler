// `ctx.ref(target, body)`: names an entity so it can be found again after `execute as` moves `@s`.
//
//   asCaller.ref(Selector.self(), (asCallerRef, mob) =>
//     asCallerRef.execute().as(Selector.allPlayers()).run((asTarget) => asTarget.self.health.damage(4, DamageType.MOB_ATTACK, { by: mob() })),
//   );
import { FunctionNode } from "../ir/node";
import { FunctionContext } from "../frontend/context";
import { Selector } from "../frontend/nodes/selector";

/** A fresh tag for a ref in `fn`, numbered on its root like locals. */
export function allocRefTag(fn: FunctionNode): string {
  const root = fn.root;
  // Tags only allow `[A-Za-z0-9_.+-]`, and function names have `/`.
  return `helix.ref.${root.name.replace(/[^\w.+-]/g, ".")}.${root.refs++}`;
}

declare module "../frontend/context" {
  interface FunctionContext {
    /**
     * Runs `body` with `ref()` selecting the entities `target` matches here, from any context.
     *
     * Compiles to a tag added before `body` and removed after it, so a `return` directly in
     * `body` leaves the tag on. `ref()` keeps `target`'s `type=`, so give one to keep lookups
     * narrow. It is a new selector each call because selectors change in place.
     */
    ref(
      target: Selector,
      body: (asCaller: FunctionContext, ref: () => Selector) => void,
    ): void;
  }
}

FunctionContext.prototype.ref = function (
  this: FunctionContext,
  target: Selector,
  body: (asCaller: FunctionContext, ref: () => Selector) => void,
): void {
  const tag = allocRefTag(this.fn);
  const self = target.reach() === "self";
  // `@s` is one entity, and removing from `@s` avoids scanning every entity again.
  const ref = () => {
    const selector = Selector.allEntities().typeOf(target).tag(tag);
    return self ? selector.limit(1) : selector;
  };
  target.tags.add(tag, this);
  body(this, ref);
  (self ? this.self : ref()).tags.remove(tag, this);
};

// Item events as decorated module methods. A handler is wired in its module's register, so the
// module's area and switch gate it.
import { Objective, Range, Selector, Trigger, holdingPredicate, usedStatCriteria } from "helix";
import type { Datapack, FunctionContext, ItemClassRef, ItemLike } from "helix";
import type { ModuleRef } from "../core/module.interface";
import { handSwap } from "spool/plugins/hand_swap";
import type { BenchCarry as CarryOptions } from "spool/plugins/mods";
import { buildBench, ensureItem } from "./register";
import { addItemHandler, currentBuild, declOf, getItemHandlers, itemName, type ItemHandler } from "./state";

const handler =
  (kind: ItemHandler["kind"]) =>
  (item: ItemClassRef): MethodDecorator =>
  (proto, key) =>
    addItemHandler(proto, { kind, item, key });

/** Runs the method as the player when they use `item` (`minecraft:using_item`): food, bow, shield... For others use {@link OnRightClick}. */
export const OnUse = handler("use");
/** Runs the method as the player when they damage an entity holding `item`. */
export const OnAttack = handler("attack");
/** Runs the method as and at the holder on right-click, via the `used:<item>` statistic. One per item. */
export const OnRightClick = handler("rightClick");
/**
 * Runs the method every tick as and at each player holding `item` in the main hand, from twine's one
 * holding check. Pass a function for an item made at build time; it's matched by all its components.
 */
export const WhileHeld =
  (item: ItemClassRef | (() => ItemLike)): MethodDecorator =>
  (proto, key) =>
    addItemHandler(proto, { kind: "held", item, key });
/** Runs the method as the player when they tap F with `item`; it flips straight back. One per item. */
export const OnTap = handler("tap");
/**
 * Adds the method's slots and hooks to bench `bench`'s carried menu. The bench is built after
 * this module's `register`, so the method can use what it made.
 */
export const BenchCarry = handler("benchCarry");

/** Wires `instance`'s item handlers into its module's group `dp`. Run after its `register`. @internal */
export function wireItemHandlers(dp: Datapack, instance: object, ref: ModuleRef): void {
  for (const h of getItemHandlers(instance)) {
    const method = (instance as Record<string | symbol, (...args: unknown[]) => unknown>)[h.key].bind(instance);
    const body = (ctx: FunctionContext) => void method(ctx);
    // A build-time item has no declaration, so it's named by its method.
    if (h.kind === "held" && !declOf(h.item)) {
      const fn = dp.createFunction(`${String(h.key)}_held`).build(body);
      currentBuild().held.push({ ref, item: (h.item as () => ItemLike)(), exact: true, fn });
      continue;
    }
    const cls = h.item as ItemClassRef;
    if (h.kind === "benchCarry") {
      buildBench(cls, method() as Partial<CarryOptions>);
      continue;
    }
    const parts = ensureItem(cls);
    const name = itemName(cls);
    const item = parts.item;
    if (h.kind === "use") dp.event(`${name}_use`, Trigger.usingItem(item), body);
    if (h.kind === "attack") dp.event(`${name}_attack`, Trigger.playerHurtEntity(item), body);
    if (h.kind === "held") {
      const decl = declOf(cls);
      const exact = decl?.kind === "item" ? decl.meta.exact : undefined;
      currentBuild().held.push({ ref, item, exact, fn: dp.createFunction(`${name}_held`).build(body) });
    }
    if (h.kind === "rightClick") {
      once(h, name);
      const decl = declOf(cls);
      const exact = decl?.kind === "item" ? decl.meta.exact : undefined;
      rightClick(dp, name, holdingPredicate(dp, item, { exact }), usedStatCriteria(item), body);
    }
    if (h.kind === "tap") {
      once(h, name);
      handSwap(dp, name, { item, onTap: body });
    }
  }
}

/** Throws for a second handler of an event that has one per item. */
function once(h: ItemHandler, name: string): void {
  const key = `${h.kind}:${name}`;
  const { wired } = currentBuild();
  if (wired.has(key)) throw new Error(`${name} already has an @${h.kind === "tap" ? "OnTap" : "OnRightClick"} handler`);
  wired.add(key);
}

/**
 * Wires right-click detection with the `used:<item>` statistic (the carrot-on-a-stick trick).
 *
 * Each tick, resets every player whose count went up and runs the body for those holding the
 * item, so plain items don't fire. One `@a` scan, and the reset comes first so a `return` in the
 * body can't skip it.
 */
function rightClick(
  dp: Datapack,
  name: string,
  holder: ReturnType<typeof holdingPredicate>,
  criteria: ReturnType<typeof usedStatCriteria>,
  body: (ctx: FunctionContext) => void,
): void {
  const rc = new Objective(`rc_${name}`, criteria);
  dp.createFunction(`${name}_rc_load`, "load").build(() => rc.init());
  dp.createFunction(`${name}_rc_tick`, "tick").build((ctx) => {
    ctx
      .execute()
      .as(Selector.allPlayers().score(rc, Range.atLeast(1)))
      .at(ctx.self)
      .run((b) => {
        rc.score(b.self).set(0);
        b.execute()
          .ifPredicate(holder)
          .run((h) => body(h));
      });
  });
}

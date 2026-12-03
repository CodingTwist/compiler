// Item events as decorated module methods. A handler is wired in its module's register, so the
// module's area and switch gate it.
import {
  Objective,
  Trigger,
} from "@helix-mc/helix";
import type { Datapack, FunctionContext, ItemClassRef, ItemLike } from "@helix-mc/helix";
import type { ModuleRef } from "../core/module.interface";
import { handSwap } from "@helix-mc/spool/plugins/hand_swap";
import type { BenchCarry as CarryOptions } from "@helix-mc/spool/plugins/mods";
import { buildBench, ensureItem } from "./register";
import {
  addItemHandler,
  currentBuild,
  declOf,
  getItemHandlers,
  itemName,
  type ItemHandler,
} from "./state";

const handler =
  (kind: ItemHandler["kind"]) =>
  (item: ItemClassRef): MethodDecorator =>
  (proto, key) =>
    addItemHandler(proto, { kind, item, key });

/** Runs the method as the player when they use `item` (`minecraft:using_item`): food, bow, shield... For others use {@link OnRightClick}. */
export const OnUse = handler("use");
/** Runs the method as the player when they damage an entity holding `item`. */
export const OnAttack = handler("attack");
/**
 * Runs the method as the player on each right-click with `item`, once per press. One per item.
 *
 * Gives the item a `consumable` that never finishes, so the base can't be a carrot or warped
 * fungus on a stick: declare it with `look`.
 */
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
export function wireItemHandlers(
  dp: Datapack,
  instance: object,
  ref: ModuleRef,
): void {
  for (const handler of getItemHandlers(instance)) {
    const method = (
      instance as Record<string | symbol, (...args: unknown[]) => unknown>
    )[handler.key].bind(instance);
    const body = (asPlayer: FunctionContext) => void method(asPlayer);
    // A build-time item has no declaration, so it's named by its method.
    if (handler.kind === "held" && !declOf(handler.item)) {
      const fn = dp.createFunction(`${String(handler.key)}_held`).build(body);
      currentBuild().held.push({
        ref,
        item: (handler.item as () => ItemLike)(),
        exact: true,
        fn,
      });
      continue;
    }
    const cls = handler.item as ItemClassRef;
    if (handler.kind === "benchCarry") {
      buildBench(cls, method() as Partial<CarryOptions>);
      continue;
    }
    const parts = ensureItem(cls);
    const name = itemName(cls);
    const item = parts.item;
    if (handler.kind === "use")
      dp.event(`${name}_use`, Trigger.usingItem(item), body);
    if (handler.kind === "attack")
      dp.event(`${name}_attack`, Trigger.playerHurtEntity(item), body);
    if (handler.kind === "held")
      currentBuild().held.push({
        ref,
        item,
        fn: dp.createFunction(`${name}_held`).build(body),
      });
    if (handler.kind === "rightClick") {
      once(handler, name);
      rightClick(dp, name, item, body);
    }
    if (handler.kind === "tap") {
      once(handler, name);
      handSwap(dp, name, { item, onTap: body });
    }
  }
}

/** Throws for a second handler of an event that has one per item. */
function once(handler: ItemHandler, name: string): void {
  const key = `${handler.kind}:${name}`;
  const { wired } = currentBuild();
  if (wired.has(key))
    throw new Error(
      `${name} already has an @${handler.kind === "tap" ? "OnTap" : "OnRightClick"} handler`,
    );
  wired.add(key);
}

/**
 * Wires right-click detection with `minecraft:using_item`, which fires every tick the button is held.
 *
 * Only a press's first tick runs the body: the player's last use tick is stored, and a gap
 * means a new press. The last tick is saved before the body so a `return` in it can't skip it.
 */
function rightClick(
  dp: Datapack,
  name: string,
  item: ItemLike,
  body: (asPlayer: FunctionContext) => void,
): void {
  const last = new Objective(`rc_${name}`);
  dp.createFunction(`${name}_rc_load`, "load").build(() => last.init());
  dp.event(`${name}_rc`, Trigger.usingItem(item), (asPlayer) => {
    const now = asPlayer.let();
    asPlayer
      .execute()
      .storeResultScore(now)
      .run((asPlayerNow) => void asPlayerNow.time().queryGametime());
    const mine = last.score(asPlayer.self);
    // Also sets an unset score, so a player's first press counts.
    mine.add(1);
    const next = asPlayer.let(mine);
    mine.assign(now);
    asPlayer.if(next.lessThan(now), (asPlayerPressed) => body(asPlayerPressed));
  });
}

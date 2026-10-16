import { Objective, Range, Selector, Trigger, holdingPredicate, usedStatCriteria } from "helix";
import type { Datapack, FunctionContext, Item } from "helix";
import { defineMods } from "spool/plugins/mods";
import { registerTapAndBench } from "./mods";
import { setItemParts } from "./parts";
import type { CustomItemMeta, ItemClass, ItemHooks, ItemParts } from "./types";

/**
 * Turns a {@link CustomItem} instance into its module: registers the item's parts, then the
 * class's own `register`, then its behaviours.
 *
 * Patches the instance rather than wrapping it, so its `@On` handlers and `this` still work.
 */
export function wireItem(target: ItemClass, meta: CustomItemMeta, inst: ItemHooks): ItemHooks {
  const own = { register: inst.register?.bind(inst), onTick: inst.onTick?.bind(inst) };
  let held: { selector: Selector; parts: ItemParts } | undefined;

  inst.register = (dp, scope) => {
    const item = typeof meta.item === "function" ? meta.item(dp) : meta.item;
    // Before the behaviours, whose bodies may ask which mods are fitted.
    const mods = meta.mods && defineMods(dp, { prefix: meta.name, ...meta.mods, base: item });
    const need = () => {
      if (!mods) throw new Error(`${meta.name} has no mods`);
      return mods;
    };
    let bench: Item | undefined;
    const parts: ItemParts = {
      get item() {
        return item.copy();
      },
      stack: (...ids) => (ids.length ? need().stack(...ids) : item.copy()),
      mod: (id) => need().get(id).item,
      fitted: (id) => need().fitted(need().get(id)),
      get bench() {
        return bench?.copy();
      },
      give: dp.public("give").build((ctx) => ctx.playerGive(ctx.self, item)),
      holders: () => itemHolderSelector(dp, item, meta.exact),
      mods,
    };
    setItemParts(dp, target, parts);

    const tap = inst.onTap && ((ctx: FunctionContext) => inst.onTap!(ctx, parts));
    bench = registerTapAndBench(dp, item, meta.name, { tap, bench: (mods && inst.bench?.(dp, mods)) ?? meta.bench }, mods);
    own.register?.(dp, scope);

    if (inst.onAttack) dp.event("on_attack", Trigger.playerHurtEntity(item), (ctx) => inst.onAttack!(ctx, parts));
    if (inst.onUse) dp.event("on_use", Trigger.usingItem(item), (ctx) => inst.onUse!(ctx, parts));
    if (inst.onRightClick) rightClick(dp, meta, item, (ctx) => inst.onRightClick!(ctx, parts));
    if (inst.onHeldTick) held = { selector: parts.holders(), parts };
  };

  if (inst.onHeldTick || own.onTick) {
    inst.onTick = (ctx) => {
      // Run the held body as each holder, at them.
      if (held) {
        const { parts } = held;
        held.selector.run((as) => as.atEntity(as.self, (c) => inst.onHeldTick!(c, parts), "xyz"))(ctx);
      }
      own.onTick?.(ctx);
    };
  }
  return inst;
}

/**
 * Returns an `@a` selector for players holding `item`, registering its predicate once.
 *
 * Shares the predicate file with spool's `holding` plugin if both are used.
 */
function itemHolderSelector(dp: Datapack, item: Item, exact?: boolean): Selector {
  return Selector.allPlayers().predicate(holdingPredicate(dp, item, { exact }));
}

/**
 * Wires right-click detection with the `used:<item>` statistic (the carrot-on-a-stick trick).
 *
 * Each tick, resets every player whose count went up and runs the body for those holding the
 * item, so plain items don't fire. One `@a` scan, and the reset comes first so a `return` in the
 * body can't skip it.
 */
function rightClick(dp: Datapack, meta: CustomItemMeta, item: Item, body: (ctx: FunctionContext) => void): void {
  const rc = new Objective(`rc_${meta.name}`, usedStatCriteria(item));
  const holder = holdingPredicate(dp, item, { exact: meta.exact });

  dp.createFunction("rc_load", "load").build(() => rc.init());
  dp.createFunction("rc_tick", "tick").build((ctx) => {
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

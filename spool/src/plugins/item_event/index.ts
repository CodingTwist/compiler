/**
 * An advancement event that ignores itself: changes it makes to the player's items don't run it again.
 *
 *   itemEvent(dp, "magazine", Trigger.inventoryChanged(Item.CROSSBOW), (ctx) => { ... });
 *
 * `item modify` inside an `inventory_changed` reward fires the trigger again at once, so without
 * the guard the body would run twice. Needs no install.
 */
import { Selector } from "@helix-mc/helix";
import type { Datapack, FunctionContext, FunctionRef, Trigger } from "@helix-mc/helix";

export function itemEvent(
  dp: Datapack,
  name: string,
  trigger: Trigger,
  body: (ctx: FunctionContext) => void,
): FunctionRef {
  const busy = `${dp.name}.${name.replaceAll("/", ".")}.busy`;
  return dp.event(name, trigger, (ctx) =>
    ctx
      .execute()
      .unlessEntity(Selector.self().tag(busy))
      .run((b) => {
        b.tag().add(Selector.self(), busy);
        body(b);
        b.tag().remove(Selector.self(), busy);
      }),
  ).fn;
}

import { Id, Item, ItemModifier, LootFunction, NbtPath, Range, ScoreTarget, Selector, Slot, Trigger } from "helix";
import type { Datapack, FunctionContext, FunctionRef, ItemSlot } from "helix";
import { ejectVia } from "./eject";
import type { GuiState } from "./context";
import { cartHost } from "./host";
import type { Layout } from "./layout";
import type { CarryEdit, Held } from "./types";

/** Tags the player whose cart is running, so the cart can reach their item. */
export const HOLDER = "gui.holder";

const ANY = () => Item("*");
/** The last cart contents each editor synced, by GUI id. */
const SNAP = Id("gui:snap");

/** The functions a carried editor adds, each run as the cart. */
export interface EditParts {
  /** Fills the menu from the held item. */
  readonly load: FunctionRef;
  /** Writes the menu onto the held item and shows it again, if the menu changed since the last time. */
  readonly sync: FunctionRef;
  /** Saves onto any item swapped into the menu and pushes it out, before the cart goes. */
  readonly rescue: (ctx: FunctionContext) => void;
}

/** Builds the editor half of a carried GUI; `layout` is already the edit layout. */
export function buildEdit(
  g: Datapack,
  s: GuiState,
  id: string,
  layout: Layout,
  showAt: number,
  item: Item,
  heldSlot: ItemSlot,
  edit: CarryEdit<string>,
): EditParts {
  const show = Slot.container(showAt);
  const held: Held = { who: Selector.allPlayers().tag(HOLDER).limit(1), slot: heldSlot };
  // The shown copy is marked so a taken one can be cleared without touching the real item.
  const shown = Item(item.baseId()).subPredicate("custom_data", { gui_shown: id });
  // Named per gui, since item modifiers aren't grouped and each marks its own id.
  const mark = g.itemModifier(`${g.path}/shown`, new ItemModifier().apply(LootFunction.setCustomData({ gui_shown: id })));
  const eject = s.ejector(cartHost);
  const near = () => Selector.allPlayers().distance(Range.atMost(8));

  const redraw = (ctx: FunctionContext) => {
    ctx.item().replaceEntityFromEntity(Selector.self(), show, held.who, held.slot);
    cartHost.modify(ctx, show, mark);
  };

  // F over a slot swaps the held item into the menu: it takes the menu's state, then goes back out.
  const rescues = [showAt, ...layout.sockets.map((sock) => sock.at)].map((at) =>
    g.createFunction(`rescue_${at}`).build((ctx) => {
      cartHost
        .ifItems(ctx.execute(), Slot.container(at), Item(item.baseId()))
        .run((b) => edit.save(b, cartHost, { who: Selector.self(), slot: Slot.container(at) }));
      ejectVia(eject, ctx.execute(), at);
      cartHost.set(ctx, Slot.container(at), Item("minecraft:air"));
    }),
  );
  const rescue = (ctx: FunctionContext) => {
    cartHost
      .unlessItems(cartHost.ifItems(ctx.execute(), show, ANY()), show, shown)
      .run((b) => b.call(rescues[0]));
    layout.sockets.forEach((sock, i) =>
      cartHost
        .unlessItems(cartHost.ifItems(ctx.execute(), Slot.container(sock.at), ANY()), Slot.container(sock.at), sock.accepts)
        .run((b) => b.call(rescues[i + 1])),
    );
  };

  // Saving reads the cart's NBT, so it runs only when the cart's items changed.
  // ponytail: one snapshot per GUI, so two players in the same GUI resync every tick; key it per cart if that matters.
  const snap = NbtPath(id);
  const snapshot = (ctx: FunctionContext) => ctx.storage(SNAP).set(snap, ctx.entity(Selector.self()).at(NbtPath("Items")));
  const dirty = s.work.score(ScoreTarget("#dirty"));
  const load = g.createFunction("load").build((ctx) => {
    edit.load(ctx, cartHost, held);
    redraw(ctx);
    snapshot(ctx);
  });
  const save = g.createFunction("save").build((ctx) => {
    rescue(ctx);
    ctx.clear(near(), shown);
    edit.save(ctx, cartHost, held);
    redraw(ctx);
    snapshot(ctx);
  });
  const sync = g.createFunction("sync").build((ctx) => {
    ctx.execute().storeSuccessScore(dirty).run((b) => snapshot(b));
    ctx.execute().ifScoreMatches(dirty, Range.exactly(1)).run((b) => b.call(save));
  });
  // ponytail: a shown copy dropped out of the menu lies on the ground until someone picks it up.
  g.event("stray_shown", Trigger.inventoryChanged(shown), (ctx) => void ctx.clear(Selector.self(), shown));
  return { load, sync, rescue };
}

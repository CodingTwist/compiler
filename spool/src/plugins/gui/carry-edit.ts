import {
  and,
  Item,
  LootFunction,
  NbtPath,
  Objective,
  Range,
  Relation,
  ScoreTarget,
  Selector,
  Slot,
  Storage,
  Trigger,
} from "@helix-mc/helix";
import type { Datapack, FunctionContext, FunctionRef, ItemSlot } from "@helix-mc/helix";
import { ejectVia } from "./eject";
import type { GuiState } from "./context";
import { cartHost, HOLDER } from "./host";
import type { Layout } from "./layout";
import type { CarryEdit, Held } from "./types";

const ANY = () => Item.ANY;
/** Scratch copy of a cart's items, by GUI id, so they are read once per tick. */
const SNAP = new Storage("gui:snap");

/** The functions a carried editor adds, each run as the cart. */
export interface EditParts {
  /** Fills the menu from the held item. */
  readonly load: FunctionRef;
  /** Tidies the menu, writes it onto the held item and shows it again, if the menu changed since the last time. */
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
  reconcile: (ctx: FunctionContext) => void,
): EditParts {
  const slot = (at: number) => cartHost.slot(Slot.container(at));
  const show = slot(showAt);
  const held: Held = {
    who: Selector.allPlayers().tag(HOLDER).limit(1),
    slot: heldSlot,
  };
  // The shown copy is marked so a taken one can be cleared without touching the real item.
  const shown = item.bare().subPredicate("custom_data", { gui_shown: id });
  const eject = s.ejector(cartHost);
  const near = () => Selector.allPlayers().distance(Range.atMost(8));

  const redraw = () => {
    show.replace(held.who.slot(held.slot));
    show.apply(LootFunction.setCustomData({ gui_shown: id }));
  };

  // F over a slot swaps the held item into the menu: it takes the menu's state, then goes back out.
  const rescues = [showAt, ...layout.sockets.map((sock) => sock.at)].map((at) =>
    g.createFunction(`rescue_${at}`).build((ctx) => {
      ctx.allow(
        "nbt-read",
        "runs only when an item is F-swapped into the menu",
      );
      ctx.if(slot(at).has(item.bare()), (c) =>
        edit.save(c, cartHost, {
          who: Selector.self(),
          slot: Slot.container(at),
        }),
      );
      ejectVia(ctx, eject, at);
      slot(at).replace(Item.AIR);
    }),
  );
  const rescue = (ctx: FunctionContext) => {
    ctx.if(and(show.has(ANY()), show.lacks(shown)), (c) => c.call(rescues[0]));
    layout.sockets.forEach((sock, i) =>
      ctx.if(
        and(slot(sock.at).has(ANY()), slot(sock.at).lacks(sock.accepts)),
        (c) => c.call(rescues[i + 1]),
      ),
    );
  };

  // Saving reads the cart's NBT, so it runs only when the cart's items changed. Tidying runs here
  // too: it only finds work after a change, and skipping it saves most of an idle tick.
  // The last synced items live on the cart's own marker, so carts never compare against each other.
  const snap = NbtPath(id);
  const items = NbtPath("data.items");
  const copy = (ctx: FunctionContext) =>
    ctx
      .storage(SNAP)
      .set(snap, ctx.entity(Selector.self()).at(NbtPath("Items")));
  const keep = (ctx: FunctionContext) =>
    ctx.entity(Selector.self()).set(items, ctx.storage(SNAP).at(snap));
  const snapshot = (ctx: FunctionContext) => {
    copy(ctx);
    ctx
      .execute()
      .on(Relation.PASSENGERS)
      .run((b) => keep(b));
  };
  const dirty = s.work.score(ScoreTarget("#dirty"));
  const load = g.createFunction("load").build((ctx) => {
    edit.load(ctx, cartHost, held);
    redraw();
    snapshot(ctx);
  });
  g.allowNbtRead(load, "runs once as the cart spawns");
  const save = g.createFunction("save").build((ctx) => {
    reconcile(ctx);
    rescue(ctx);
    near().inventory.clear(shown);
    edit.save(ctx, cartHost, held);
    redraw();
    snapshot(ctx);
  });
  const check = g.createFunction("check").build((ctx) => {
    copy(ctx);
    ctx
      .execute()
      .storeSuccessScore(dirty)
      .on(Relation.PASSENGERS)
      .run((b) => keep(b));
    ctx
      .execute()
      .ifScoreMatches(dirty, Range.exactly(1))
      .run((b) => b.call(save));
  });
  // Reading the cart's NBT costs over a millisecond, so it only runs after a cheap sign of change:
  // the item count moved, the holder has an item on the cursor (a swap keeps the count), or the
  // holder's inventory changed (a hotbar key swap keeps it too).
  // ponytail: a pick-up and drop within one tick moves an item unseen until the next change.
  const seen = new Objective("gui.seen");
  const inv = new Objective("gui.inv");
  g.createFunction("seen_init", "load").build(() => {
    seen.init();
    inv.init();
  });
  g.event(
    "inv_changed",
    Trigger.inventoryChanged(item),
    () => void inv.score(Selector.self()).set(1),
  );
  const now = seen.score(ScoreTarget("#now"));
  const sync = g.createFunction("sync").build((ctx) => {
    ctx
      .execute()
      .storeResultScore(now)
      .ifItems(Selector.self(), "container.*", ANY())
      .done();
    ctx
      .execute()
      .storeSuccessScore(dirty)
      .unlessScore(now, "=", seen.score(Selector.self()))
      .done();
    seen.score(Selector.self()).assign(now);
    ctx
      .execute()
      .ifItems(held.who, Slot.CURSOR, ANY())
      .run(() => void dirty.set(1));
    ctx
      .execute()
      .ifEntity(
        Selector.allPlayers().tag(HOLDER).limit(1).score(inv, Range.atLeast(1)),
      )
      .run(() => void dirty.set(1));
    inv.score(held.who).reset();
    ctx
      .execute()
      .ifScoreMatches(dirty, Range.exactly(1))
      .run((b) => b.call(check));
  });
  // ponytail: a shown copy dropped out of the menu lies on the ground until someone picks it up.
  g.event(
    "stray_shown",
    Trigger.inventoryChanged(shown),
    (ctx) => void Selector.self().inventory.clear(shown),
  );
  return { load, sync, rescue };
}

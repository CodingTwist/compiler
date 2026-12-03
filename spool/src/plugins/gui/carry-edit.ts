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
import type {
  Datapack,
  FunctionContext,
  FunctionRef,
  ItemSlot,
} from "@helix-mc/helix";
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
  readonly rescue: (asCart: FunctionContext) => void;
}

/** Builds the editor half of a carried GUI; `layout` is already the edit layout. */
export function buildEdit(
  cartGroup: Datapack,
  shared: GuiState,
  id: string,
  layout: Layout,
  showAt: number,
  item: Item,
  heldSlot: ItemSlot,
  edit: CarryEdit<string>,
  reconcile: (asCart: FunctionContext) => void,
): EditParts {
  const slot = (at: number) => cartHost.slot(Slot.container(at));
  const show = slot(showAt);
  const held: Held = {
    who: Selector.allPlayers().tag(HOLDER).limit(1),
    slot: heldSlot,
  };
  // The shown copy is marked so a taken one can be cleared without touching the real item.
  const shown = item.bare().subPredicate("custom_data", { gui_shown: id });
  const eject = shared.ejector(cartHost);
  const near = () => Selector.allPlayers().distance(Range.atMost(8));

  const redraw = () => {
    show.replace(held.who.slot(held.slot));
    show.apply(LootFunction.setCustomData({ gui_shown: id }));
  };

  // F over a slot swaps the held item into the menu: it takes the menu's state, then goes back out.
  const rescues = [showAt, ...layout.sockets.map((sock) => sock.at)].map((at) =>
    cartGroup.createFunction(`rescue_${at}`).build((asCart) => {
      asCart.allow(
        "nbt-read",
        "runs only when an item is F-swapped into the menu",
      );
      asCart.if(slot(at).has(item.bare()), (asCartHolding) =>
        edit.save(asCartHolding, cartHost, {
          who: Selector.self(),
          slot: Slot.container(at),
        }),
      );
      ejectVia(asCart, eject, at);
      slot(at).replace(Item.AIR);
    }),
  );
  const rescue = (asCart: FunctionContext) => {
    asCart.if(and(show.has(ANY()), show.lacks(shown)), () => rescues[0].run());
    layout.sockets.forEach((sock, i) =>
      asCart.if(
        and(slot(sock.at).has(ANY()), slot(sock.at).lacks(sock.accepts)),
        () => rescues[i + 1].run(),
      ),
    );
  };

  // Saving reads the cart's NBT, so it runs only when the cart's items changed. Tidying runs here
  // too: it only finds work after a change, and skipping it saves most of an idle tick.
  // The last synced items live on the cart's own marker, so carts never compare against each other.
  const snap = NbtPath(id);
  const items = NbtPath("data.items");
  const copy = (asCart: FunctionContext) =>
    asCart.storage(SNAP).set(snap, Selector.self().data.at(NbtPath("Items")));
  const keep = (asMarker: FunctionContext) =>
    Selector.self().data.set(items, asMarker.storage(SNAP).at(snap));
  const snapshot = (asCart: FunctionContext) => {
    copy(asCart);
    asCart
      .execute()
      .on(Relation.PASSENGERS)
      .run((asMarker) => keep(asMarker));
  };
  const dirty = shared.work.score(ScoreTarget("#dirty"));
  const load = cartGroup.createFunction("load").build((asCart) => {
    edit.load(asCart, cartHost, held);
    redraw();
    snapshot(asCart);
  });
  cartGroup.allowNbtRead(load, "runs once as the cart spawns");
  const save = cartGroup.createFunction("save").build((asCart) => {
    reconcile(asCart);
    rescue(asCart);
    near().inventory.clear(shown);
    edit.save(asCart, cartHost, held);
    redraw();
    snapshot(asCart);
  });
  const check = cartGroup.createFunction("check").build((asCart) => {
    copy(asCart);
    asCart
      .execute()
      .storeSuccessScore(dirty)
      .on(Relation.PASSENGERS)
      .run((asMarker) => keep(asMarker));
    asCart
      .execute()
      .ifScoreMatches(dirty, Range.exactly(1))
      .run(() => save.run());
  });
  // Reading the cart's NBT costs over a millisecond, so it only runs after a cheap sign of change:
  // the item count moved, the holder has an item on the cursor (a swap keeps the count), or the
  // holder's inventory changed (a hotbar key swap keeps it too).
  // ponytail: a pick-up and drop within one tick moves an item unseen until the next change.
  const seen = new Objective("gui.seen");
  const inv = new Objective("gui.inv");
  cartGroup.createFunction("seen_init", "load").build(() => {
    seen.init();
    inv.init();
  });
  cartGroup.event(
    "inv_changed",
    Trigger.inventoryChanged(item),
    () => void inv.score(Selector.self()).set(1),
  );
  const now = seen.score(ScoreTarget("#now"));
  const sync = cartGroup.createFunction("sync").build((asCart) => {
    asCart
      .execute()
      .storeResultScore(now)
      .ifItems(Selector.self(), "container.*", ANY())
      .done();
    asCart
      .execute()
      .storeSuccessScore(dirty)
      .unlessScore(now, "=", seen.score(Selector.self()))
      .done();
    seen.score(Selector.self()).assign(now);
    asCart
      .execute()
      .ifItems(held.who, Slot.CURSOR, ANY())
      .run(() => void dirty.set(1));
    asCart
      .execute()
      .ifEntity(
        Selector.allPlayers().tag(HOLDER).limit(1).score(inv, Range.atLeast(1)),
      )
      .run(() => void dirty.set(1));
    inv.score(held.who).reset();
    asCart
      .execute()
      .ifScoreMatches(dirty, Range.exactly(1))
      .run(() => check.run());
  });
  // ponytail: a shown copy dropped out of the menu lies on the ground until someone picks it up.
  cartGroup.event(
    "stray_shown",
    Trigger.inventoryChanged(shown),
    () => void Selector.self().inventory.clear(shown),
  );
  return { load, sync, rescue };
}

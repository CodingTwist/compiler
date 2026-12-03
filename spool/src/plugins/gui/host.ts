import {
  Byte,
  Marker,
  Objective,
  Pos,
  Relation,
  ScoreTarget,
  Selector,
  Storage,
  StorageData,
} from "@helix-mc/helix";
import type {
  FunctionContext,
  ItemSlot,
  ItemSlotRef,
  NbtView,
  Score,
  StoredStack,
} from "@helix-mc/helix";

/**
 * Where a GUI's slots live: a barrel at the current position, or a chest minecart that is `@s`.
 *
 * Every slot read and write goes through the host, so the same GUI code runs in both.
 *
 *   asHost.if(host.slot(slots.mod).has(modItem), () => host.slot(slots.out).modify(multishot));
 */
export interface GuiHost {
  readonly name: "barrel" | "cart";
  /** One of the container's slots. */
  slot(slot: ItemSlot): ItemSlotRef;
  /**
   * Saves the stack in container slot `slot` as `data.out` on the GUI's memory entity, storing
   * in `changed` whether that changed anything.
   */
  remember(slot: number, changed?: Score): void;
  /**
   * Runs `body` as each player using this GUI.
   *
   * For a barrel that is every player who opened it, including one who closed it while someone
   * else still has it open.
   */
  viewers(
    asHost: FunctionContext,
    body: (asViewer: FunctionContext) => void,
  ): void;
}

/** Tags the player whose cart is running, so the cart can reach their item. */
export const HOLDER = "gui.holder";
/** The id of the barrel a player last opened, matched against its marker's. */
export const VIEW = new Objective("gui.view");

const here = Pos.here();
const self = () => Selector.self();
/** The memory entity's copy of the watched stack. `@s` must be the GUI's marker. */
export const out = (): NbtView => self().data.as(Marker).data.child("out");
/** The stack in container slot `slot` of `items`. */
const stackIn = (items: NbtView, slot: number) => items.where({ Slot: Byte(slot) });
const viewer = () => VIEW.score(ScoreTarget("#viewer"));

/** A barrel at the current position; the GUI's marker sits inside it as `@s`. */
export const barrelHost: GuiHost = {
  name: "barrel",
  slot: (slot) => here.slot(slot),
  remember: (slot, changed) => {
    const write = () => out().set(stackIn(here.data.items(), slot));
    if (changed) changed.setSuccess(write);
    else write();
  },
  viewers: (asMarker, body) => {
    viewer().assign(VIEW.score(self()));
    Selector.allPlayers().forEach(
      (asPlayer) => asPlayer.if(VIEW.score(self()).equal(viewer()), body),
      { at: false },
    );
  },
};

const scratch = () => StorageData<{ out: StoredStack }>(new Storage("gui:cart"));

/** A chest minecart that is `@s`; its marker rides it. */
export const cartHost: GuiHost = {
  name: "cart",
  slot: (slot) => self().slot(slot),
  // The marker can't read the cart directly, so the slot goes through storage. Cleared first
  // so an empty slot leaves nothing behind, like the barrel's failed copy.
  remember: (slot, changed) => {
    scratch().out.remove();
    scratch().out.set(stackIn(self().data.items(), slot));
    const copy = () =>
      self().on(Relation.PASSENGERS, () => out().set(scratch().out));
    if (changed) changed.setSuccess(copy);
    else copy();
  },
  viewers: (asCart, body) =>
    Selector.allPlayers().tag(HOLDER).limit(1).forEach(body, { at: false }),
};

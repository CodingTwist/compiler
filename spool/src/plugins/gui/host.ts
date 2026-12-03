import {
  NbtPath,
  Objective,
  Pos,
  Relation,
  ScoreTarget,
  Selector,
  Storage,
} from "@helix-mc/helix";
import type {
  FunctionContext,
  ItemSlot,
  ItemSlotRef,
  Score,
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
   * Saves the container's NBT at `path` as `data.out` on the GUI's memory entity, storing in
   * `changed` whether that changed anything.
   */
  remember(asHost: FunctionContext, path: NbtPath, changed?: Score): void;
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
const OUT = NbtPath("data.out");
const viewer = () => VIEW.score(ScoreTarget("#viewer"));

/** A barrel at the current position; the GUI's marker sits inside it as `@s`. */
export const barrelHost: GuiHost = {
  name: "barrel",
  slot: (slot) => here.slot(slot),
  remember: (asMarker, path, changed) => {
    const write = (asMarkerStoring: FunctionContext) =>
      self().data.set(OUT, asMarkerStoring.block(here).at(path));
    if (changed) asMarker.execute().storeSuccessScore(changed).run(write);
    else write(asMarker);
  },
  viewers: (asMarker, body) => {
    viewer().assign(VIEW.score(self()));
    asMarker
      .execute()
      .as(Selector.allPlayers())
      .ifScore(VIEW.score(self()), "=", viewer())
      .run(body);
  },
};

const SCRATCH = new Storage("gui:cart");
const STAGED = NbtPath("out");

/** A chest minecart that is `@s`; its marker rides it. */
export const cartHost: GuiHost = {
  name: "cart",
  slot: (slot) => self().slot(slot),
  // The marker can't read the cart directly, so the slot goes through storage. Cleared first
  // so an empty slot leaves nothing behind, like the barrel's failed copy.
  remember: (asCart, path, changed) => {
    const scratch = asCart.storage(SCRATCH);
    scratch.remove(STAGED);
    scratch.set(STAGED, self().data.at(path));
    const chain = asCart.execute();
    if (changed) chain.storeSuccessScore(changed);
    chain
      .on(Relation.PASSENGERS)
      .run((asMarker) =>
        self().data.set(OUT, asMarker.storage(SCRATCH).at(STAGED)),
      );
  },
  viewers: (asCart, body) =>
    Selector.allPlayers().tag(HOLDER).limit(1).forEach(body, { at: false }),
};

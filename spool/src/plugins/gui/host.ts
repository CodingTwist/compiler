import { Id, NbtPath, Objective, Pos, Relation, ScoreTarget, Selector } from "helix";
import type { FunctionContext, Item, ItemModifierRef, ItemSlot, Score } from "helix";

export type Chain = ReturnType<FunctionContext["execute"]>;

/**
 * Where a GUI's slots live: a barrel at the current position, or a chest minecart that is `@s`.
 *
 * Every slot read and write goes through the host, so the same GUI code runs in both.
 */
export interface GuiHost {
  readonly name: "barrel" | "cart";
  /** Adds an `if items` test on `slot` to `chain`. */
  ifItems(chain: Chain, slot: ItemSlot, item: Item): Chain;
  /** Adds an `unless items` test on `slot` to `chain`. */
  unlessItems(chain: Chain, slot: ItemSlot, item: Item): Chain;
  /** Puts `item` in `slot`. */
  set(ctx: FunctionContext, slot: ItemSlot, item: Item): void;
  /** Copies slot `from` into slot `to`. */
  copy(ctx: FunctionContext, to: ItemSlot, from: ItemSlot): void;
  /** Runs `modifier` on the item in `slot`. */
  modify(ctx: FunctionContext, slot: ItemSlot, modifier: ItemModifierRef): void;
  /** Copies `slot` into `into` on `target`. */
  copyInto(ctx: FunctionContext, target: Selector, into: ItemSlot, slot: ItemSlot): void;
  /**
   * Saves the container's NBT at `path` as `data.out` on the GUI's memory entity, storing in
   * `changed` whether that changed anything.
   */
  remember(ctx: FunctionContext, path: NbtPath, changed?: Score): void;
  /**
   * Runs `body` as each player using this GUI.
   *
   * For a barrel that is every player who opened it, including one who closed it while someone
   * else still has it open.
   */
  viewers(ctx: FunctionContext, body: (ctx: FunctionContext) => void): void;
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
  ifItems: (chain, slot, item) => chain.ifItemsBlock(here, slot, item),
  unlessItems: (chain, slot, item) => chain.unlessItemsBlock(here, slot, item),
  set: (ctx, slot, item) => ctx.item().replaceBlockWith(here, slot, item),
  copy: (ctx, to, from) => ctx.item().replaceBlockFromBlock(here, to, here, from),
  modify: (ctx, slot, modifier) => ctx.item().modifyBlock(here, slot, modifier),
  copyInto: (ctx, target, into, slot) => ctx.item().replaceEntityFromBlock(target, into, here, slot),
  remember: (ctx, path, changed) => {
    const write = (b: FunctionContext) => b.entity(self()).set(OUT, b.block(here).at(path));
    if (changed) ctx.execute().storeSuccessScore(changed).run(write);
    else write(ctx);
  },
  viewers: (ctx, body) => {
    viewer().assign(VIEW.score(self()));
    ctx.execute().as(Selector.allPlayers()).ifScore(VIEW.score(self()), "=", viewer()).run(body);
  },
};

const SCRATCH = Id("gui:cart");
const STAGED = NbtPath("out");

/** A chest minecart that is `@s`; its marker rides it. */
export const cartHost: GuiHost = {
  name: "cart",
  ifItems: (chain, slot, item) => chain.ifItems(self(), slot, item),
  unlessItems: (chain, slot, item) => chain.unlessItems(self(), slot, item),
  set: (ctx, slot, item) => ctx.item().replaceEntityWith(self(), slot, item),
  copy: (ctx, to, from) => ctx.item().replaceEntityFromEntity(self(), to, self(), from),
  modify: (ctx, slot, modifier) => ctx.item().modifyEntity(self(), slot, modifier),
  copyInto: (ctx, target, into, slot) => ctx.item().replaceEntityFromEntity(target, into, self(), slot),
  // The marker can't read the cart directly, so the slot goes through storage. Cleared first
  // so an empty slot leaves nothing behind, like the barrel's failed copy.
  remember: (ctx, path, changed) => {
    const scratch = ctx.storage(SCRATCH);
    scratch.remove(STAGED);
    scratch.set(STAGED, ctx.entity(self()).at(path));
    const chain = ctx.execute();
    if (changed) chain.storeSuccessScore(changed);
    chain.on(Relation.PASSENGERS).run((b) => b.entity(self()).set(OUT, b.storage(SCRATCH).at(STAGED)));
  },
  viewers: (ctx, body) => ctx.execute().as(Selector.allPlayers().tag(HOLDER).limit(1)).run(body),
};

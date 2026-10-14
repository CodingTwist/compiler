/**
 * Container GUIs: a barrel whose slots act as sockets, buttons and an output slot.
 *
 *   installKit([raycast, gui]);
 *   const bench = dp.gui("bench", {
 *     title: "Bench",
 *     background: "my_pack:gui/bench.png", // optional, 176x72
 *     filler: Item.GRAY_STAINED_GLASS_PANE.hideTooltip(),
 *     slots: { base: { at: 10, accepts: Item.CROSSBOW }, out: { at: 16, output: true } },
 *     preview: (ctx, s) => ctx.item().replaceBlockFromBlock(Pos.here(), s.out, Pos.here(), s.base),
 *   });
 *   // hand out bench.placer, or set the block yourself
 *
 * Each socket shows a faded icon of what it accepts (`ghost` overrides it), baked from the
 * client jar. The background and icons are font glyphs in the title, so they need the resource pack.
 *
 * `bench.carry(item, { slot?, sneak?, edit? })` opens the same GUI anywhere: right-click while holding `item`;
 * `edit` makes it change that item in place. It needs a
 * resource pack with a transparent minecart texture, or players see the cart.
 *
 * Opening a barrel is caught with the `open_barrel` stat and a look raycast. While the barrel
 * shows `open=true`, a marker inside it runs the slot checks every tick; closed, it costs one
 * score check per tick for the whole pack.
 */
import { Barrel, Block, Datapack, Item, Marker, Pos, Selector, Slot, EntityType, Range, Trigger } from "helix";
import type { ItemSlot } from "helix";
import type { KitPlugin } from "../../plugin";
import { buildCarry } from "./carry";
import { guiState } from "./context";
import { barrelHost, cartHost } from "./host";
import { editLayout, placerContents, resolveLayout } from "./layout";
import { buildReconcile } from "./reconcile";
import { menuTitle } from "./title";
import type { Gui, GuiSpec } from "./types";

export type { GuiHost } from "./host";
/** The team every carried cart is on, so a pack can leave those carts out of its own minecart handling. */
export { CART_TAG } from "./carry-shared";
export type { Gui, GuiSpec, GuiSlot, SocketSlot, ButtonSlot, OutputSlot, CarryOptions, CarryEdit, Held } from "./types";

function defineGui<K extends string>(dp: Datapack, name: string, spec: GuiSpec<K>): Gui<K> {
  const s = guiState(dp);
  const layout = resolveLayout(name, spec);
  const g = dp.group(name);
  const id = g.path.replace(/\//g, ".");
  const tag = `gui.${id}`;

  // Marked as this GUI's so `clear` never takes a player's own items, and unstackable so
  // one can't be merged onto another without the filler count noticing.
  spec.filler.customData({ gui: id }).maxStackSize(1);
  for (const b of layout.buttons) b.button.customData({ gui: id }).maxStackSize(1);

  const slots = Object.fromEntries(
    Object.entries<{ at: number }>(spec.slots).map(([k, v]) => [k, Slot.container(v.at)]),
  ) as Record<K, ItemSlot>;

  const markers = () => Selector.allEntities().type(EntityType("minecraft:marker")).tag(tag);
  s.hit.build((ctx) =>
    ctx
      .execute()
      .ifItemsBlock(Pos.here(), Slot.container(layout.idSlot), spec.filler)
      .align("xyz")
      .positioned(Pos.rel(0.5, 0.5, 0.5))
      .unlessEntity(markers().distance(Range.atMost(0.1)))
      .run((b) => b.summon(Marker({ tags: [tag] }), Pos.here())),
  );

  const reconcile = buildReconcile(g, s, layout, spec, slots, barrelHost);
  const tick = g.createFunction("tick").build((ctx) => {
    // Closed or broken: the marker's job is done.
    ctx
      .execute()
      .unlessBlock(Pos.here(), Block("minecraft:barrel").state({ open: "true" }))
      .run((b) => b.returnRun((r) => r.kill(Selector.self())));
    reconcile(ctx);
  });
  g.allowNbtRead(tick, "reads the output slot only while a player has the GUI open");
  s.tick.build((ctx) => ctx.execute().as(markers()).at(Selector.self()).run((b) => b.call(tick)));

  // ponytail: a broken barrel drops its filler; it's cleared when a player picks it up.
  const locked = [spec.filler, ...layout.buttons.map((b) => b.button)];
  g.event("stray", Trigger.inventoryChanged(...locked), (ctx) => {
    for (const item of locked) ctx.clear(Selector.self(), item);
  });

  const contents = placerContents(layout, spec.filler);
  const title = menuTitle(dp, layout, spec.title, spec);
  const placer = Item("minecraft:barrel").named(title).container(contents);
  const toItems = (c: Record<number, Item>) => Object.entries(c).map(([slot, item]) => ({ slot: Number(slot), item }));
  const items = toItems(contents);
  const block = Block("minecraft:barrel").data(Barrel({ customName: title, items }));
  return {
    placer,
    slots,
    place: (ctx) => void ctx.setblock(Pos.here(), block),
    carry: (item, opts) => {
      const cart = g.group("cart");
      const showAt = opts?.edit && (spec.slots[opts.edit.show] as { at: number }).at;
      const extra = Object.values(opts?.edit?.slots ?? {});
      for (const slot of extra) if ("button" in slot) slot.button.customData({ gui: id }).maxStackSize(1);
      const cartLayout = showAt === undefined ? layout : editLayout(layout, showAt, extra);
      const cartSpec = showAt === undefined ? spec : { ...spec, preview: undefined };
      const reconcile = buildReconcile(cart, s, cartLayout, cartSpec, slots, cartHost);
      const cartItems = showAt === undefined ? items : toItems(placerContents(cartLayout, spec.filler));
      const cartTitle = menuTitle(dp, cartLayout, opts?.title ?? spec.title, {
        background: opts?.background ?? spec.background,
        ghostOpacity: spec.ghostOpacity,
      });
      return buildCarry(cart, s, { id, title: cartTitle, items: cartItems, layout: cartLayout, reconcile, showAt }, item, opts);
    },
  };
}

declare module "helix" {
  interface Datapack {
    /** Defines a barrel GUI named `name`; see {@link GuiSpec}. Call once per GUI. */
    gui<K extends string>(name: string, spec: GuiSpec<K>): Gui<K>;
  }
}

/** Installs `dp.gui(name, spec)`: barrel menus with sockets, buttons and an output slot. */
export const gui: KitPlugin = {
  name: "gui",
  deps: ["raycast"],
  install() {
    Datapack.prototype.gui = function <K extends string>(
      this: Datapack,
      name: string,
      spec: GuiSpec<K>,
    ): Gui<K> {
      return defineGui(this, name, spec);
    };
  },
};

/**
 * Container GUIs: a barrel whose slots act as sockets, buttons and an output slot.
 *
 *   installKit([raycast, gui]);
 *   const bench = dp.gui("bench", {
 *     title: "Bench",
 *     background: "my_pack:gui/bench.png", // optional, 176x72
 *     filler: Item.GRAY_STAINED_GLASS_PANE.hideTooltip(),
 *     slots: { base: { at: 10, accepts: Item.CROSSBOW }, out: { at: 16, output: true } },
 *     preview: (asHost, slots) => asHost.item().replaceBlockFromBlock(Pos.here(), slots.out, Pos.here(), slots.base),
 *   });
 *   // hand out bench.placer, or set the block yourself
 *
 * Each socket shows a faded icon of what it accepts (`ghost` overrides it), baked from the
 * client jar. The background and icons are font glyphs in the title, so they need the resource pack.
 *
 * `bench.carry(item, { slot?, sneak?, edit? })` opens the same GUI anywhere: right-click while holding `item`;
 * `edit` makes it change that item in place. Its cart is hidden by `spool/plugins/hidden_carts`,
 * which needs the resource pack.
 *
 * Opening a barrel is caught with the `open_barrel` stat and a look raycast. While the barrel
 * shows `open=true`, a marker inside it runs the slot checks every tick; closed, it costs one
 * score check per tick for the whole pack.
 *
 * The placer is an empty barrel. Placing one checks every cell in reach and fills it; opening it
 * fills it too, if that missed. Each placed barrel gets an item display showing `look`. When the
 * barrel is gone, the display turns the dropped barrel back into the placer and clears the spilled
 * filler.
 */
import {
  Barrel,
  Block,
  Datapack,
  EntityAnchor,
  Float,
  Item,
  ItemDisplay,
  Marker,
  Nbt,
  Pos,
  Selector,
  Slot,
  EntityType,
  Range,
  ScoreTarget,
  Trigger,
} from "@helix-mc/helix";
import type { ItemSlot } from "@helix-mc/helix";
import type { KitPlugin } from "../../plugin";
import { buildBarrelEdit } from "./barrel-edit";
import { buildCarry } from "./carry";
import { guiState } from "./context";
import { barrelHost, cartHost, VIEW } from "./host";
import { editLayout, placerContents, resolveLayout } from "./layout";
import { buildReconcile } from "./reconcile";
import { menuTitle } from "./title";
import type { Gui, GuiSpec } from "./types";

const NEXT_VIEW = VIEW.score(ScoreTarget("#next"));

export type { GuiHost } from "./host";
export type {
  Gui,
  GuiSpec,
  GuiSlot,
  SocketSlot,
  ButtonSlot,
  OutputSlot,
  CarryOptions,
  CarryEdit,
  BarrelEdit,
  Held,
} from "./types";

/**
 * The item that places gui `name` built in `dp`: what `dp.gui(name, spec).placer` is. For handing
 * a gui out before it's built.
 */
export function guiPlacer(
  dp: Datapack,
  name: string,
  spec: Pick<GuiSpec<string>, "title" | "look">,
): Item {
  const id = dp.group(name).path.replace(/\//g, ".");
  const placer = Item.BARREL.itemName(spec.title).customData({ gui: id });
  if (spec.look) placer.model(spec.look);
  return placer;
}

function defineGui<K extends string>(
  dp: Datapack,
  name: string,
  spec: GuiSpec<K>,
): Gui<K> {
  const shared = guiState(dp);
  const layout = resolveLayout(name, spec);
  const guiGroup = dp.group(name);
  const id = guiGroup.path.replace(/\//g, ".");
  const tag = `gui.${id}`;

  // Marked as this GUI's so `clear` never takes a player's own items, and unstackable so
  // one can't be merged onto another without the filler count noticing.
  spec.filler.customData({ gui: id }).maxStackSize(1);
  for (const slot of layout.buttons)
    slot.button.customData({ gui: id }).maxStackSize(1);
  spec.locked?.customData({ gui: id, locked: true }).maxStackSize(1);

  const slots = Object.fromEntries(
    Object.entries<{ at: number }>(spec.slots).map(([key, slot]) => [
      key,
      Slot.container(slot.at),
    ]),
  ) as Record<K, ItemSlot>;

  const markers = () =>
    Selector.allEntities().type(EntityType("minecraft:marker")).tag(tag);

  const reconcile = buildReconcile(guiGroup, shared, layout, spec, slots, barrelHost);
  if (spec.edit && layout.output)
    throw new Error(`gui "${name}": an edit barrel has no output slot`);
  const edit =
    spec.edit &&
    buildBarrelEdit(
      guiGroup,
      shared,
      layout,
      spec.edit,
      (spec.slots[spec.edit.show] as { at: number }).at,
    );
  const close = guiGroup.createFunction("close").build((asMarker) => {
    reconcile.close(asMarker);
    edit?.close(asMarker);
    Selector.self().kill();
  });
  guiGroup.allowNbtRead(close, "runs once as the barrel closes");
  const tick = guiGroup.createFunction("tick").build((asMarker) => {
    // Closed or broken: the marker's job is done.
    asMarker
      .execute()
      .unlessBlock(
        Pos.here(),
        Block("minecraft:barrel").state({ open: "true" }),
      )
      .run((asMarkerClosed) => asMarkerClosed.returnRun(() => close.run()));
    reconcile.run(asMarker);
    edit?.run(asMarker);
  });
  guiGroup.allowNbtRead(
    tick,
    "reads the output slot only while a player has the GUI open",
  );
  shared.tick.build((asServer) =>
    asServer
      .execute()
      .as(markers())
      .at(Selector.self())
      .run(() => tick.run()),
  );

  // Filler that gets past `broken` (into a hopper, say) is cleared when a player picks it up.
  const locked = [
    spec.filler,
    ...layout.buttons.map((slot) => slot.button),
    ...(spec.locked ? [spec.locked] : []),
  ];
  guiGroup.event("stray", Trigger.inventoryChanged(...locked), () => {
    for (const item of locked) Selector.self().inventory.clear(item);
  });

  const contents = placerContents(layout, spec.filler);
  const title = menuTitle(dp, layout, spec.title, spec);
  // The plain title, since the menu title's glyphs would draw the background in the tooltip; `anchor` names the block.
  // Empty, so a barrel the pack never finds is just a barrel; `anchor` fills it. The placed block keeps the custom data.
  const placer = guiPlacer(dp, name, spec);

  // ponytail: lit by the block above, since inside the barrel it renders black; dark if that block is solid.
  const skinTag = `${tag}.skin`;
  const skins = () =>
    Selector.allEntities().type(EntityType.ITEM_DISPLAY).tag(skinTag);
  const skin = ItemDisplay({
    ...(spec.look && { item: Item.BARREL.model(spec.look).stackNbt() }),
    itemDisplay: "none",
    tags: [skinTag],
    transformation: Nbt({
      left_rotation: [0, 0, 0, 1].map(Float),
      right_rotation: [0, 0, 0, 1].map(Float),
      translation: [0, -1, 0].map(Float),
      scale: [1.002, 1.002, 1.002].map(Float),
    }),
  });
  const toItems = (bySlot: Record<number, Item>) =>
    Object.entries(bySlot).map(([slot, item]) => ({ slot: Number(slot), item }));
  const items = toItems(contents);
  const unfilled = Block("minecraft:barrel").data(
    Barrel({ components: Nbt({ "minecraft:custom_data": { gui: id } }) }),
  );
  const anchor = guiGroup.createFunction("anchor").build((asOpener) => {
    // Only when empty, so a player's own items are never wiped.
    asOpener
      .execute()
      .ifBlock(Pos.here(), unfilled)
      .unlessItemsBlock(Pos.here(), "container.*", Item.ANY)
      .run(() =>
        Pos.here().data.mergeAll(Barrel({ customName: title, items })),
      );
    const ours = () =>
      asOpener
        .execute()
        .ifItemsBlock(Pos.here(), Slot.container(layout.idSlot), spec.filler);
    ours().run(() => Pos.here().data.mergeAll(Barrel({ customName: title })));
    ours()
      .align("xyz")
      .positioned(Pos.rel(0.5, 1.5, 0.5))
      .unlessEntity(skins().distance(Range.atMost(0.1)))
      .run((asOpenerAtCentre) => asOpenerAtCentre.summon(skin, Pos.here()));
  });
  shared.placed.build(() => anchor.run());
  // Only for this GUI's placer, so placing anything else costs nothing.
  guiGroup.event(
    "place",
    Trigger.placedBlock(
      Block("minecraft:barrel"),
      undefined,
      Item.BARREL.customData({ gui: id }),
    ),
    (asPlayer) =>
      asPlayer
        .execute()
        .anchored(EntityAnchor.EYES)
        .positioned(Pos.local(0, 0, 0))
        .run(() => shared.scan.run()),
  );
  // Opening one too, so barrels placed before the display existed get one.
  // Before the marker check, so a bench opened before it was filled gets its marker now.
  shared.hit.build(() => anchor.run());
  shared.hit.build((asOpener) =>
    asOpener
      .execute()
      .ifItemsBlock(Pos.here(), Slot.container(layout.idSlot), spec.filler)
      .align("xyz")
      .positioned(Pos.rel(0.5, 0.5, 0.5))
      .unlessEntity(markers().distance(Range.atMost(0.1)))
      .run((asOpenerAtCentre) => asOpenerAtCentre.summon(Marker({ tags: [tag] }), Pos.here())),
  );
  // Links the opener to this barrel's marker, so the GUI can reach whoever has it open.
  shared.hit.build((asOpener) => {
    const marker = () => markers().distance(Range.atMost(0.1)).limit(1);
    const centre = () =>
      asOpener
        .execute()
        .align("xyz")
        .positioned(Pos.rel(0.5, 0.5, 0.5));
    centre()
      .as(marker())
      .unlessScoreMatches(VIEW.score(Selector.self()), Range.atLeast(1))
      .run(() => {
        NEXT_VIEW.add(1);
        VIEW.score(Selector.self()).assign(NEXT_VIEW);
      });
    centre().run(() =>
      VIEW.score(Selector.self()).assign(VIEW.score(marker())),
    );
  });

  // Runs as each item near a broken barrel: its own drop keeps only its name, so it becomes the placer.
  const spilled = guiGroup.createFunction("spilled").build((asItem) => {
    asItem
      .execute()
      .ifItems(Selector.self(), Slot.CONTENTS, Item.BARREL.named(title))
      .run(() => Selector.self().slot(Slot.CONTENTS).replace(placer));
    for (const item of locked)
      asItem
        .execute()
        .ifItems(Selector.self(), Slot.CONTENTS, item)
        .run(() => Selector.self().kill());
  });
  const broken = guiGroup.createFunction("broken").build((asSkin) => {
    const near = Selector.allEntities()
      .type(EntityType.ITEM)
      .distance(Range.atMost(1.5));
    asSkin
      .execute()
      .positioned(Pos.rel(0, -1, 0))
      .as(near)
      .run(() => spilled.run());
    Selector.self().kill();
  });
  shared.tick.build((asServer) =>
    asServer
      .execute()
      .as(skins())
      .at(Selector.self())
      .unlessBlock(Pos.rel(0, -1, 0), Block("minecraft:barrel"))
      .run(() => broken.run()),
  );
  const block = Block("minecraft:barrel").data(
    Barrel({ customName: title, items }),
  );
  return {
    placer,
    slots,
    place: (asCaller) => void asCaller.setblock(Pos.here(), block),
    carry: (item, opts) => {
      const cart = guiGroup.group("cart");
      const showAt =
        opts?.edit && (spec.slots[opts.edit.show] as { at: number }).at;
      const extra = Object.values(opts?.edit?.slots ?? {});
      for (const slot of extra)
        if ("button" in slot)
          slot.button.customData({ gui: id }).maxStackSize(1);
      const cartLayout =
        showAt === undefined ? layout : editLayout(layout, showAt, extra);
      const cartSpec =
        showAt === undefined ? spec : { ...spec, preview: undefined };
      const reconcile = buildReconcile(
        cart,
        shared,
        cartLayout,
        cartSpec,
        slots,
        cartHost,
      );
      const cartItems =
        showAt === undefined
          ? items
          : toItems(placerContents(cartLayout, spec.filler));
      const cartTitle = menuTitle(dp, cartLayout, opts?.title ?? spec.title, {
        background: opts?.background ?? spec.background,
        ghostOpacity: spec.ghostOpacity,
      });
      return buildCarry(
        cart,
        shared,
        {
          id,
          title: cartTitle,
          items: cartItems,
          layout: cartLayout,
          reconcile: reconcile.run,
          showAt,
        },
        item,
        opts,
      );
    },
  };
}

declare module "@helix-mc/helix" {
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

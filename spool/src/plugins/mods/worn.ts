import {
  and,
  Block,
  Detect,
  EntityType,
  Item,
  LootFunction,
  Pos,
  Range,
  Selector,
  Slot,
  Trigger,
} from "@helix-mc/helix";
import type {
  Datapack,
  FunctionContext,
  ItemSlot,
} from "@helix-mc/helix";
import type { GuiHost, Held } from "../gui";
import { loadSockets, sockets, writeBack } from "./sockets";
import type { Mods } from "./types";

const ANY = () => Item.ANY;
const AIR = () => Item.AIR;

/** The bodies a worn editor adds to a bench, each run as the bench's marker at the barrel. */
export interface WornParts {
  /** Runs each open tick in place of the preview; `preview` runs while nobody's gear is shown. */
  run(
    asHost: FunctionContext,
    host: GuiHost,
    preview: (asHostIdle: FunctionContext) => void,
  ): void;
  /** Runs once as the barrel closes or breaks. */
  close(asHost: FunctionContext, host: GuiHost): void;
}

/**
 * Lets a bench edit the base item a viewer is wearing in `slot`, so it needn't come off.
 *
 * Opened empty by a player wearing the base item, the bench shows a locked copy of it in `base`
 * and its mods in their sockets; changing the sockets changes the worn item. The socket items
 * stand for mods on the worn item, so they're cleared, never given, when the bench closes.
 * Swapping a real item onto the shown copy leaves this mode for the normal bench.
 */
export function wornEditor(
  dp: Datapack,
  mods: Mods,
  id: string,
  base: number,
  slot: ItemSlot,
): WornParts {
  /** On the bench's marker while it shows someone's gear. */
  const WORN = `${id}.worn`;
  /** On the player whose gear the bench shows. */
  const WEARER = `${id}.wearer`;
  /** On the wearer for one tick, so they can be named outside a viewers loop. */
  const WEARING = `${id}.wearing`;
  /** On the viewer picked to become the wearer, for one tick. */
  const PICKED = `${id}.picked`;
  // The copy is marked so a taken one can be cleared without touching the real item.
  const shown = mods.base.bare().subPredicate("custom_data", { gui_shown: id });
  const near = () => Selector.allPlayers().distance(Range.atMost(8));
  const wearing = () => Selector.allPlayers().tag(WEARING).limit(1);
  const held: Held = { who: wearing(), slot };

  const at = (host: GuiHost) => host.slot(Slot.container(base));
  const redraw = (host: GuiHost) => {
    at(host).replace(held.who.slot(slot));
    at(host).apply(LootFunction.setCustomData({ gui_shown: id }));
  };
  const clearSockets = (host: GuiHost) => {
    const sock = sockets(mods, host);
    for (const mod of mods.all) sock.at(mod).replace(AIR());
  };
  const empty = (host: GuiHost) =>
    and(
      at(host).lacks(ANY()),
      ...mods.all.map((mod) => sockets(mods, host).at(mod).lacks(ANY())),
    );

  const group = dp.group("worn");
  const enter = (host: GuiHost) =>
    group.createFunction("enter").build((asHost) => {
      host.viewers(asHost, () => Selector.self().tags.remove(WEARER));
      Selector.allPlayers().tag(PICKED).tags.add(WEARER);
      Selector.allPlayers().tag(PICKED).tags.add(WEARING);
      Selector.self().tags.add(WORN);
      loadSockets(mods, asHost, host, held);
      redraw(host);
    });
  const leave = (host: GuiHost) =>
    group.createFunction("leave").build((asHost) => {
      clearSockets(host);
      asHost.if(at(host).has(shown), () => at(host).replace(AIR()));
      host.viewers(asHost, () => Selector.self().tags.remove(WEARER));
      Selector.self().tags.remove(WORN);
      near().inventory.clear(shown);
    });
  const save = (host: GuiHost) =>
    group.createFunction("save").build((asHost) => {
      writeBack(dp, mods, asHost, host, held);
      redraw(host);
    });
  // A copy thrown out or pulled by a hopper goes the moment a player picks it up, since it's real gear.
  group.event(
    "stray_shown",
    Trigger.inventoryChanged(shown),
    () => void Selector.self().inventory.clear(shown),
  );
  // Broken while showing gear: the sockets and copy spill, but they only stood for the worn item's mods.
  const spilled = group.createFunction("spilled").build(() => {
    const drops = [shown, ...mods.all.map((mod) => mod.item)];
    Selector.allEntities()
      .type(EntityType.ITEM)
      .distance(Range.atMost(1.5))
      .forEach(
        (asItem) => {
          for (const drop of drops)
            asItem.if(Selector.self().slot(Slot.CONTENTS).has(drop), () =>
              Selector.self().kill(),
            );
        },
        { at: false },
      );
  });

  const showing = () => Detect.entity(Selector.self().tag(WORN));
  return {
    run: (asHost, host, preview) => {
      // A carried bench edits the held item already.
      if (host.name !== "barrel") return preview(asHost);
      // Built here, not up front, because the host comes with the call; it's made once per bench.
      const built = { enter: enter(host), leave: leave(host), save: save(host) };
      asHost
        .if(showing(), (asHostShowing) => {
          host.viewers(asHostShowing, (asViewer) =>
            asViewer.if(Detect.entity(Selector.self().tag(WEARER)), () =>
              Selector.self().tags.add(WEARING),
            ),
          );
          const stillWorn = and(
            Detect.entity(wearing()),
            held.who.slot(slot).has(mods.base),
            at(host).has(shown),
          );
          asHostShowing
            .if(stillWorn, () => built.save.run())
            .else(() => built.leave.run());
        })
        .else((asHostIdle) => {
          asHostIdle.if(empty(host), (asHostEmpty) => {
            host.viewers(asHostEmpty, (asViewer) =>
              asViewer.if(
                and(
                  Detect.noEntity(Selector.allPlayers().tag(PICKED)),
                  Selector.self().slot(slot).has(mods.base),
                ),
                () => Selector.self().tags.add(PICKED),
              ),
            );
            asHostEmpty.if(
              Detect.entity(Selector.allPlayers().tag(PICKED)),
              () => built.enter.run(),
            );
            Selector.allPlayers().tag(PICKED).tags.remove(PICKED);
          });
          // Not on the tick it starts showing gear: the preview would unpack the copy's mods again.
          asHostIdle.if(Detect.noEntity(Selector.self().tag(WORN)), (asHostStillIdle) =>
            preview(asHostStillIdle),
          );
        });
      Selector.allPlayers().tag(WEARING).tags.remove(WEARING);
    },
    close: (asHost, host) =>
      asHost.if(showing(), (asHostShowing) => {
        asHostShowing
          .if(Detect.block(Pos.here(), Block("minecraft:barrel")), () => {
            clearSockets(host);
            at(host).replace(AIR());
          })
          .else(() => spilled.run());
        host.viewers(asHostShowing, () => Selector.self().tags.remove(WEARER));
        near().inventory.clear(shown);
      }),
  };
}

import {
  and,
  Component,
  Detect,
  Item,
  ItemEntity,
  Pos,
  Selector,
  Slot,
  SoundEvent,
  SoundSource,
} from "@helix-mc/helix";
import type { Datapack, FunctionContext, ItemSlot } from "@helix-mc/helix";
import { hud } from "../hud";
import type { Gui, GuiHost, GuiSlot, Held, SocketSlot } from "../gui";
import type { BenchCarry, BenchOptions, ModParts, Mods } from "./types";

type Pair = readonly [ModParts, ModParts];

/**
 * A workbench that fits mods: placed, the base item goes in `base`, mods in their sockets, and the
 * modded item shows in `out`. A modded item put in `base` has its mods moved into their sockets, so
 * they can be swapped. With `carry`, holding the base item opens it as an editor for that item.
 * Needs spool's `gui` installed. Returns the gui, for its `placer`.
 */
export function modBench(
  dp: Datapack,
  mods: Mods,
  opts: BenchOptions,
): Gui<string> {
  const bench = dp.gui(opts.name ?? "bench", {
    title: opts.title,
    background: opts.background,
    look: opts.look,
    filler: opts.filler,
    slots: benchSlots(mods, opts),
    preview: (asHost, slots, host) => preview(dp, mods, asHost, host, slots),
  });
  if (opts.carry) carryEditor(dp, mods, bench, opts.carry);
  return bench;
}

/** Each mod's socket in `host`, and checks on what's in them. */
function sockets(mods: Mods, host: GuiHost) {
  const at = (mod: ModParts) => host.slot(Slot.container(mods.slotOf(mod)));
  const filled = (mod: ModParts) => at(mod).has(mod.item);
  const clashing = ([first, second]: Pair) => and(filled(first), filled(second));
  return { at, filled, clashing };
}

/** The message shown when a clashing pair are both in. */
const clash = ([first, second]: Pair) =>
  Component(`The ${first.def.name} and ${second.def.name} don't fit together`);

/** One socket per mod, then the base, output and strip button. */
function benchSlots(mods: Mods, opts: BenchOptions): Record<string, GuiSlot> {
  const socketSlots = mods.all.map((mod): [string, SocketSlot] => [
    mod.def.id,
    {
      at: mods.slotOf(mod),
      accepts: mod.item,
      single: true,
      ...(mod.def.ghost !== undefined && { ghost: mod.def.ghost }),
    },
  ]);
  return {
    ...Object.fromEntries(socketSlots),
    base: { at: opts.base, accepts: mods.base.copy() },
    out: { at: opts.out, output: true },
    strip: {
      at: opts.strip,
      button: Item.BARRIER.itemName("Remove mods"),
      onClick: (asHost: FunctionContext, host: GuiHost, clicker: Selector) => {
        const sock = sockets(mods, host);
        // Nobody clicked if the button was dropped out, and the mods would go nowhere.
        for (const mod of mods.all)
          asHost.if(and(Detect.entity(clicker), sock.filled(mod)), () => {
            clicker.inventory.give(mod.item);
            sock.at(mod).replace(Item.AIR);
          });
      },
    },
  };
}

/** Unpacks a modded base item into the sockets, then shows the base with the socketed mods in `out`. */
function preview(
  dp: Datapack,
  mods: Mods,
  asHost: FunctionContext,
  host: GuiHost,
  slots: Record<string, ItemSlot>,
): void {
  const sock = sockets(mods, host);
  const base = host.slot(slots.base);
  const out = host.slot(slots.out);
  for (const mod of mods.all)
    asHost.if(base.has(mods.fitted(mod)), (asHostFitted) => {
      // A mod whose socket is already full drops on the bench instead.
      asHostFitted.if(sock.at(mod).has(Item.ANY), (asHostSocketFull) => {
        asHostSocketFull.summon(
          ItemEntity({ item: mod.item.stackNbt(), pickupDelay: 0 }),
          Pos.rel(0, 0.6, 0),
        );
      });
      asHostFitted.if(sock.at(mod).lacks(Item.ANY), () => sock.at(mod).replace(mod.item));
      base.modify(mod.remove);
    });
  out.replace(base);
  for (const mod of mods.all) asHost.if(sock.filled(mod), () => out.modify(mod.install));
  for (const pair of mods.conflicts)
    asHost.if(sock.clashing(pair), (asHostClashing) => {
      out.replace(Item.AIR);
      host.viewers(asHostClashing, (asViewer) => hud(dp).flash(asViewer, Selector.self(), clash(pair)));
    });
}

/** Lets the held base item open the bench as an editor for itself. */
function carryEditor(
  dp: Datapack,
  mods: Mods,
  bench: Gui<string>,
  carry: BenchCarry,
): void {
  bench.carry(carry.item ?? mods.base.copy(), {
    slot: carry.slot ?? "offhand",
    background: carry.background,
    tag: carry.tag,
    edit: {
      show: "base",
      slots: carry.slots,
      load: (asCart, host, held) => {
        const item = held.who.slot(held.slot);
        const sock = sockets(mods, host);
        for (const mod of mods.all)
          asCart.if(item.has(mods.fitted(mod)), () => sock.at(mod).replace(mod.item));
        carry.load?.(asCart, host, held);
      },
      save: (asCart, host, held) => {
        carry.save?.(asCart, host, held);
        writeBack(dp, mods, asCart, host, held);
      },
    },
  });
}

/** Writes the sockets back to the held item, first sending back the newer mod of a clashing pair. */
function writeBack(
  dp: Datapack,
  mods: Mods,
  asCart: FunctionContext,
  host: GuiHost,
  held: Held,
): void {
  const item = held.who.slot(held.slot);
  const sock = sockets(mods, host);
  const bounce = (mod: ModParts, pair: Pair) => (asCartClashing: FunctionContext) => {
    held.who.inventory.give(mod.item);
    sock.at(mod).replace(Item.AIR);
    hud(dp).flash(asCartClashing, held.who, clash(pair));
    held.who.playSound(SoundEvent.ENTITY_VILLAGER_NO, {
      source: SoundSource.PLAYER,
    });
  };
  for (const pair of mods.conflicts) {
    const [first, second] = pair;
    asCart.if(and(sock.clashing(pair), item.has(mods.fitted(first))), bounce(second, pair));
    asCart.if(sock.clashing(pair), bounce(first, pair));
  }
  for (const mod of mods.all) {
    asCart.if(and(item.lacks(mods.fitted(mod)), sock.filled(mod)), () =>
      item.modify(mod.install),
    );
    asCart.if(and(item.has(mods.fitted(mod)), sock.at(mod).lacks(mod.item)), () =>
      item.modify(mod.remove),
    );
  }
}

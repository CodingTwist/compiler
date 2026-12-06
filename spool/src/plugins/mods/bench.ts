import { and, Detect, Item, ItemEntity, Pos, Selector } from "@helix-mc/helix";
import type { Datapack, FunctionContext, ItemSlot } from "@helix-mc/helix";
import { hud } from "../hud";
import type { Gui, GuiHost, GuiSlot, SocketSlot } from "../gui";
import { clash, loadSockets, sockets, writeBack } from "./sockets";
import type { BenchCarry, BenchOptions, Mods } from "./types";
import { wornEditor } from "./worn";

/**
 * A workbench that fits mods: placed, the base item goes in `base`, mods in their sockets, and the
 * modded item shows in `out`. A modded item put in `base` has its mods moved into their sockets, so
 * they can be swapped. With `carry`, holding the base item opens it as an editor for that item.
 * With `worn`, opening it empty while wearing the base item in that slot edits the worn item.
 * Needs spool's `gui` installed. Returns the gui, for its `placer`.
 */
export function modBench(
  dp: Datapack,
  mods: Mods,
  opts: BenchOptions,
): Gui<string> {
  const name = opts.name ?? "bench";
  const worn =
    opts.worn &&
    wornEditor(dp.group(name), mods, dp.group(name).path.replace(/\//g, "."), opts.base, opts.worn);
  const bench = dp.gui(name, {
    title: opts.title,
    background: opts.background,
    look: opts.look,
    filler: opts.filler,
    slots: benchSlots(mods, opts),
    preview: (asHost, slots, host) => {
      const idle = (asHostIdle: FunctionContext) =>
        preview(dp, mods, asHostIdle, host, slots);
      if (worn) worn.run(asHost, host, idle);
      else idle(asHost);
    },
    onClose: worn?.close,
  });
  if (opts.carry) carryEditor(dp, mods, bench, opts.carry);
  return bench;
}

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
        loadSockets(mods, asCart, host, held);
        carry.load?.(asCart, host, held);
      },
      save: (asCart, host, held) => {
        carry.save?.(asCart, host, held);
        writeBack(dp, mods, asCart, host, held);
      },
    },
  });
}


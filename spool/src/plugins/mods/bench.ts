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
    preview: (ctx, s, host) => preview(dp, mods, ctx, host, s),
  });
  if (opts.carry) carryEditor(dp, mods, bench, opts.carry);
  return bench;
}

/** Each mod's socket in `host`, and checks on what's in them. */
function sockets(mods: Mods, host: GuiHost) {
  const at = (m: ModParts) => host.slot(Slot.container(mods.slotOf(m)));
  const filled = (m: ModParts) => at(m).has(m.item);
  const clashing = ([a, b]: Pair) => and(filled(a), filled(b));
  return { at, filled, clashing };
}

/** The message shown when a clashing pair are both in. */
const clash = ([a, b]: Pair) =>
  Component(`The ${a.def.name} and ${b.def.name} don't fit together`);

/** One socket per mod, then the base, output and strip button. */
function benchSlots(mods: Mods, opts: BenchOptions): Record<string, GuiSlot> {
  const socketSlots = mods.all.map((m): [string, SocketSlot] => [
    m.def.id,
    {
      at: mods.slotOf(m),
      accepts: m.item,
      single: true,
      ...(m.def.ghost !== undefined && { ghost: m.def.ghost }),
    },
  ]);
  return {
    ...Object.fromEntries(socketSlots),
    base: { at: opts.base, accepts: mods.base.copy() },
    out: { at: opts.out, output: true },
    strip: {
      at: opts.strip,
      button: Item.BARRIER.itemName("Remove mods"),
      onClick: (ctx: FunctionContext, host: GuiHost, clicker: Selector) => {
        const sock = sockets(mods, host);
        // Nobody clicked if the button was dropped out, and the mods would go nowhere.
        for (const m of mods.all)
          ctx.if(and(Detect.entity(clicker), sock.filled(m)), (b) => {
            clicker.inventory.give(m.item);
            sock.at(m).replace(Item.AIR);
          });
      },
    },
  };
}

/** Unpacks a modded base item into the sockets, then shows the base with the socketed mods in `out`. */
function preview(
  dp: Datapack,
  mods: Mods,
  ctx: FunctionContext,
  host: GuiHost,
  s: Record<string, ItemSlot>,
): void {
  const sock = sockets(mods, host);
  const base = host.slot(s.base);
  const out = host.slot(s.out);
  for (const m of mods.all)
    ctx.if(base.has(mods.fitted(m)), (b) => {
      // A mod whose socket is already full drops on the bench instead.
      b.if(sock.at(m).has(Item.ANY), (c) => {
        c.summon(
          ItemEntity({ item: m.item.stackNbt(), pickupDelay: 0 }),
          Pos.rel(0, 0.6, 0),
        );
      });
      b.if(sock.at(m).lacks(Item.ANY), () => sock.at(m).replace(m.item));
      base.modify(m.remove);
    });
  out.replace(base);
  for (const m of mods.all) ctx.if(sock.filled(m), () => out.modify(m.install));
  for (const pair of mods.conflicts)
    ctx.if(sock.clashing(pair), (c) => {
      out.replace(Item.AIR);
      host.viewers(c, (v) => hud(dp).flash(v, Selector.self(), clash(pair)));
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
      load: (ctx, host, held) => {
        const item = held.who.slot(held.slot);
        const sock = sockets(mods, host);
        for (const m of mods.all)
          ctx.if(item.has(mods.fitted(m)), () => sock.at(m).replace(m.item));
        carry.load?.(ctx, host, held);
      },
      save: (ctx, host, held) => {
        carry.save?.(ctx, host, held);
        writeBack(dp, mods, ctx, host, held);
      },
    },
  });
}

/** Writes the sockets back to the held item, first sending back the newer mod of a clashing pair. */
function writeBack(
  dp: Datapack,
  mods: Mods,
  ctx: FunctionContext,
  host: GuiHost,
  held: Held,
): void {
  const item = held.who.slot(held.slot);
  const sock = sockets(mods, host);
  const bounce = (m: ModParts, pair: Pair) => (c: FunctionContext) => {
    held.who.inventory.give(m.item);
    sock.at(m).replace(Item.AIR);
    hud(dp).flash(c, held.who, clash(pair));
    c.playsound(SoundEvent.ENTITY_VILLAGER_NO, {
      source: SoundSource.PLAYER,
      to: held.who,
    });
  };
  for (const pair of mods.conflicts) {
    const [a, b] = pair;
    ctx.if(and(sock.clashing(pair), item.has(mods.fitted(a))), bounce(b, pair));
    ctx.if(sock.clashing(pair), bounce(a, pair));
  }
  for (const m of mods.all) {
    ctx.if(and(item.lacks(mods.fitted(m)), sock.filled(m)), () =>
      item.modify(m.install),
    );
    ctx.if(and(item.has(mods.fitted(m)), sock.at(m).lacks(m.item)), () =>
      item.modify(m.remove),
    );
  }
}

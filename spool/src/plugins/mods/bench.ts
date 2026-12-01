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
} from "helix";
import type { Condition, Datapack, FunctionContext } from "helix";
import { hud } from "../hud";
import type { Gui, GuiHost, GuiSlot, SocketSlot } from "../gui";
import type { BenchOptions, ModParts, Mods } from "./types";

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
  const base = mods.base;
  const socketOf = (m: ModParts) => Slot.container(mods.slotOf(m));
  const pairs = mods.conflicts;
  const AIR = () => Item.AIR;
  // Each pair's two mods both sitting in their sockets.
  const bothIn = (host: GuiHost, a: ModParts, b: ModParts): Condition =>
    and(host.slot(socketOf(a)).has(a.item), host.slot(socketOf(b)).has(b.item));
  const clash = (a: ModParts, b: ModParts) =>
    Component(`The ${a.def.name} and ${b.def.name} don't fit together`);

  const slots: Record<string, GuiSlot> = {};
  for (const m of mods.all) {
    const slot: SocketSlot = {
      at: mods.slotOf(m),
      accepts: m.item,
      single: true,
      ...(m.def.ghost !== undefined && { ghost: m.def.ghost }),
    };
    slots[m.def.id] = slot;
  }
  slots.base = { at: opts.base, accepts: base.copy() };
  slots.out = { at: opts.out, output: true };
  slots.strip = {
    at: opts.strip,
    button: Item.BARRIER.itemName("Remove mods"),
    onClick: (ctx: FunctionContext, host: GuiHost, clicker: Selector) => {
      // Nobody clicked if the button was dropped out, and the mods would go nowhere.
      for (const m of mods.all) {
        const socket = host.slot(socketOf(m));
        ctx.if(and(Detect.entity(clicker), socket.has(m.item)), (b) => {
          b.playerGive(clicker, m.item);
          socket.replace(AIR());
        });
      }
    },
  };

  const bench = dp.gui(opts.name ?? "bench", {
    title: opts.title,
    background: opts.background,
    look: opts.look,
    filler: opts.filler,
    slots,
    preview: (ctx, s, host) => {
      const [base, out] = [host.slot(s.base), host.slot(s.out)];
      // A mod whose socket is already full drops on the bench instead.
      for (const m of mods.all) {
        const socket = host.slot(s[m.def.id]);
        ctx.if(base.has(mods.fitted(m)), (b) => {
          b.if(
            socket.has(Item.ANY),
            (c) =>
              void c.summon(
                ItemEntity({ item: m.item.stackNbt(), pickupDelay: 0 }),
                Pos.rel(0, 0.6, 0),
              ),
          );
          b.if(socket.lacks(Item.ANY), () => socket.replace(m.item));
          base.modify(m.remove);
        });
      }
      out.replace(base);
      for (const m of mods.all)
        ctx.if(host.slot(s[m.def.id]).has(m.item), () => out.modify(m.install));
      for (const [a, b] of pairs)
        ctx.if(bothIn(host, a, b), (c) => {
          out.replace(AIR());
          host.viewers(c, (v) =>
            hud(dp).flash(v, Selector.self(), clash(a, b)),
          );
        });
    },
  });

  const carry = opts.carry;
  if (carry)
    bench.carry(carry.item ?? base.copy(), {
      slot: carry.slot ?? "offhand",
      background: carry.background,
      tag: carry.tag,
      edit: {
        show: "base",
        slots: carry.slots,
        load: (ctx, host, held) => {
          const item = held.who.slot(held.slot);
          for (const m of mods.all)
            ctx.if(item.has(mods.fitted(m)), () =>
              host.slot(socketOf(m)).replace(m.item),
            );
          carry.load?.(ctx, host, held);
        },
        save: (ctx, host, held) => {
          carry.save?.(ctx, host, held);
          const item = held.who.slot(held.slot);
          // Of a clashing pair, the one just put in goes back.
          for (const [a, b] of pairs) {
            const bounce = (m: ModParts) => (c: FunctionContext) => {
              c.playerGive(held.who, m.item);
              host.slot(socketOf(m)).replace(AIR());
              hud(dp).flash(c, held.who, clash(a, b));
              c.playsound(SoundEvent.ENTITY_VILLAGER_NO, {
                source: SoundSource.PLAYER,
                to: held.who,
              });
            };
            ctx.if(
              and(bothIn(host, a, b), item.has(mods.fitted(a))),
              bounce(b),
            );
            ctx.if(bothIn(host, a, b), bounce(a));
          }
          // Install what's in a socket and not on the item; remove what's on it and not in its socket.
          for (const m of mods.all) {
            const socket = host.slot(socketOf(m));
            ctx.if(and(item.lacks(mods.fitted(m)), socket.has(m.item)), () =>
              item.modify(m.install),
            );
            ctx.if(and(item.has(mods.fitted(m)), socket.lacks(m.item)), () =>
              item.modify(m.remove),
            );
          }
        },
      },
    });
  return bench;
}

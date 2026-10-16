import { Component, Item, ItemEntity, Pos, Selector, Slot, SoundEvent, SoundSource } from "helix";
import type { Datapack, ExecuteBuilder, FunctionContext } from "helix";
import type { Gui, GuiHost, GuiSlot, SocketSlot } from "../gui";
import type { BenchOptions, ModParts, Mods } from "./types";

/**
 * A workbench that fits mods: placed, the base item goes in `base`, mods in their sockets, and the
 * modded item shows in `out`. A modded item put in `base` has its mods moved into their sockets, so
 * they can be swapped. With `carry`, holding the base item opens it as an editor for that item.
 * Needs spool's `gui` installed. Returns the gui, for its `placer`.
 */
export function modBench<S extends string>(dp: Datapack, mods: Mods<S>, opts: BenchOptions): Gui<string> {
  const { sockets, base } = mods.spec;
  const socketOf = (m: ModParts<S>) => Slot.container(sockets[m.def.socket]);
  const pairs = (mods.spec.conflicts ?? []).map(([a, b]) => [mods.get(a), mods.get(b)] as const);
  // Each pair's two mods both sitting in their sockets.
  const bothIn = (ctx: FunctionContext, host: GuiHost, a: ModParts<S>, b: ModParts<S>): ExecuteBuilder =>
    host.ifItems(host.ifItems(ctx.execute(), socketOf(a), a.item), socketOf(b), b.item);
  const clash = (a: ModParts<S>, b: ModParts<S>) => Component(`The ${a.def.name} and ${b.def.name} don't fit together`);

  const slots: Record<string, GuiSlot> = {};
  for (const socket of Object.keys(sockets) as S[]) {
    const m = mods.all.find((p) => p.def.socket === socket)!;
    const slot: SocketSlot = { at: sockets[socket], accepts: m.item, single: true, ...(m.def.ghost !== undefined && { ghost: m.def.ghost }) };
    slots[socket] = slot;
  }
  slots.base = { at: opts.base, accepts: base.copy() };
  slots.out = { at: opts.out, output: true };
  slots.strip = {
    at: opts.strip,
    button: Item("minecraft:barrier").itemName("Remove mods"),
    onClick: (ctx: FunctionContext, host: GuiHost, clicker: Selector) => {
      // Nobody clicked if the button was dropped out, and the mods would go nowhere.
      for (const m of mods.all) {
        host.ifItems(ctx.execute().ifEntity(clicker), socketOf(m), m.item).run((b) => {
          b.playerGive(clicker, m.item);
          host.set(b, socketOf(m), Item("minecraft:air"));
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
      // A mod whose socket is already full drops on the bench instead.
      for (const m of mods.all)
        host.ifItems(ctx.execute(), s.base, mods.fitted(m)).run((b) => {
          host.ifItems(b.execute(), s[m.def.socket], Item("*")).run((c) => void c.summon(ItemEntity({ item: m.item.stackNbt(), pickupDelay: 0 }), Pos.rel(0, 0.6, 0)));
          host.unlessItems(b.execute(), s[m.def.socket], Item("*")).run((c) => host.set(c, s[m.def.socket], m.item));
          host.modify(b, s.base, m.remove);
        });
      host.copy(ctx, s.out, s.base);
      for (const m of mods.all) host.ifItems(ctx.execute(), s[m.def.socket], m.item).run((b) => host.modify(b, s.out, m.install));
      for (const [a, b] of pairs)
        bothIn(ctx, host, a, b).run((c) => {
          host.set(c, s.out, Item("minecraft:air"));
          host.viewers(c, (v) => v.title().actionbar(Selector.self(), clash(a, b)));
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
          for (const m of mods.all) ctx.execute().ifItems(held.who, held.slot, mods.fitted(m)).run((b) => host.set(b, socketOf(m), m.item));
          carry.load?.(ctx, host, held);
        },
        save: (ctx, host, held) => {
          carry.save?.(ctx, host, held);
          // Of a clashing pair, the one just put in goes back.
          for (const [a, b] of pairs) {
            const bounce = (m: ModParts<S>) => (c: FunctionContext) => {
              c.playerGive(held.who, m.item);
              host.set(c, socketOf(m), Item("minecraft:air"));
              c.title().actionbar(held.who, clash(a, b));
              c.playsound(SoundEvent.ENTITY_VILLAGER_NO, { source: SoundSource.PLAYER, to: held.who });
            };
            bothIn(ctx, host, a, b).ifItems(held.who, held.slot, mods.fitted(a)).run(bounce(b));
            bothIn(ctx, host, a, b).run(bounce(a));
          }
          // Install what's in a socket and not on the item; remove what's on it and not in its socket.
          for (const m of mods.all) {
            const has = () => ctx.execute().ifItems(held.who, held.slot, mods.fitted(m));
            const hasNot = () => ctx.execute().unlessItems(held.who, held.slot, mods.fitted(m));
            host.ifItems(hasNot(), socketOf(m), m.item).run((b) => b.item().modifyEntity(held.who, held.slot, m.install));
            host.unlessItems(has(), socketOf(m), m.item).run((b) => b.item().modifyEntity(held.who, held.slot, m.remove));
          }
        },
      },
    });
  return bench;
}

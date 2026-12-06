import { and, Component, Item, Slot, SoundEvent, SoundSource } from "@helix-mc/helix";
import type { Condition, Datapack, FunctionContext, ItemSlotRef } from "@helix-mc/helix";
import { hud } from "../hud";
import type { GuiHost, Held } from "../gui";
import type { ModParts, Mods } from "./types";

export type Pair = readonly [ModParts, ModParts];

/** Fills each mod's socket in `host` with its mod item if `held` has the mod. The sockets start empty. */
export function loadSockets(
  mods: Mods,
  asHost: FunctionContext,
  host: GuiHost,
  held: Held,
): void {
  const item = held.who.slot(held.slot);
  const sock = sockets(mods, host);
  for (const mod of mods.all)
    asHost.if(item.has(mods.fitted(mod)), () => sock.at(mod).replace(mod.item));
}

/** Each mod's socket, and checks on what's in it. */
export interface Sockets {
  at(mod: ModParts): ItemSlotRef;
  filled(mod: ModParts): Condition;
  clashing(pair: Pair): Condition;
}

/** Each mod's socket in `host`. */
export function sockets(mods: Mods, host: GuiHost): Sockets {
  const at = (mod: ModParts) => host.slot(Slot.container(mods.slotOf(mod)));
  const filled = (mod: ModParts) => at(mod).has(mod.item);
  const clashing = ([first, second]: Pair) => and(filled(first), filled(second));
  return { at, filled, clashing };
}

/** The message shown when a clashing pair are both in. */
export const clash = ([first, second]: Pair) =>
  Component(`The ${first.def.name} and ${second.def.name} don't fit together`);

/** Writes the sockets back to the held item, first sending back the newer mod of a clashing pair. */
export function writeBack(
  dp: Datapack,
  mods: Mods,
  asHost: FunctionContext,
  host: GuiHost,
  held: Held,
): void {
  const item = held.who.slot(held.slot);
  const sock = sockets(mods, host);
  const bounce = (mod: ModParts, pair: Pair) => (asHostClashing: FunctionContext) => {
    held.who.inventory.give(mod.item);
    sock.at(mod).replace(Item.AIR);
    hud(dp).flash(asHostClashing, held.who, clash(pair));
    held.who.playSound(SoundEvent.ENTITY_VILLAGER_NO, {
      source: SoundSource.PLAYER,
    });
  };
  for (const pair of mods.conflicts) {
    const [first, second] = pair;
    asHost.if(and(sock.clashing(pair), item.has(mods.fitted(first))), bounce(second, pair));
    asHost.if(sock.clashing(pair), bounce(first, pair));
  }
  for (const mod of mods.all) {
    asHost.if(and(item.lacks(mods.fitted(mod)), sock.filled(mod)), () =>
      item.modify(mod.install),
    );
    asHost.if(and(item.has(mods.fitted(mod)), sock.at(mod).lacks(mod.item)), () =>
      item.modify(mod.remove),
    );
  }
}

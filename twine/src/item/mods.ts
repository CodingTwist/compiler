import { Selector } from "helix";
import type { Datapack, FunctionContext, Item } from "helix";
import { installKit } from "spool";
import { gui } from "spool/plugins/gui";
import { handSwap } from "spool/plugins/hand_swap";
import { modBench, type BenchOptions, type Mods } from "spool/plugins/mods";
import { raycast } from "spool/plugins/raycast";

/**
 * Registers an item's F-tap gesture, the bench that fits its mods, and `give_mods` / `give_bench`.
 * Returns the bench's placer.
 *
 * The carried bench only opens for players whose item stayed in the off hand, when the item
 * also has `tap`.
 */
export function registerTapAndBench(
  dp: Datapack,
  item: Item,
  name: string,
  opts: { tap?: (ctx: FunctionContext) => void; bench?: BenchOptions },
  mods: Mods | undefined,
): Item | undefined {
  const tag = opts.tap && handSwap(dp, name, { item, onTap: opts.tap }).tag;
  if (!mods) return undefined;
  dp.public("give_mods").build((ctx) => mods.all.forEach((m) => ctx.playerGive(Selector.self(), m.item)));
  const bench = opts.bench;
  if (!bench) return undefined;
  installKit([raycast, gui]);
  const carry = bench.carry && { ...(tag && { tag }), ...bench.carry };
  const placer = modBench(dp, mods, { ...bench, carry }).placer;
  dp.public("give_bench").build((ctx) => ctx.playerGive(Selector.self(), placer));
  return placer;
}

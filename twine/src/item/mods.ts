import { Selector } from "helix";
import type { Datapack, Item } from "helix";
import { installKit } from "spool";
import { gui } from "spool/plugins/gui";
import { handSwap } from "spool/plugins/hand_swap";
import { modBench, type BenchOptions, type Mods, type ModsSpec } from "spool/plugins/mods";
import { raycast } from "spool/plugins/raycast";
import type { ItemBehaviour } from "./module";

/** The mods an item takes, and the bench that fits them. */
export interface ItemMods {
  readonly spec: Omit<ModsSpec, "base">;
  readonly bench?: BenchOptions;
}

/**
 * Registers an item's F-tap gesture and the bench that fits its mods. Call after the mods are
 * defined, since the tap body is built here and may check them.
 *
 * The carried bench only opens for players whose item stayed in the off hand, when the item
 * also has `onTap`.
 */
export function registerTapAndBench(
  dp: Datapack,
  item: Item,
  slug: string,
  opts: { mods?: ItemMods; tap?: ItemBehaviour; give: boolean },
  mods: Mods | undefined,
): void {
  const tag = opts.tap && handSwap(dp, slug, { item, onTap: opts.tap }).tag;
  if (!mods) return;
  const bench = opts.mods?.bench;
  if (bench) {
    installKit([raycast, gui]);
    const carry = bench.carry && { ...(tag && { tag }), ...bench.carry };
    const placer = modBench(dp, mods, { ...bench, carry }).placer;
    if (opts.give) dp.public("give_bench").build((ctx) => ctx.playerGive(Selector.self(), placer));
  }
  if (opts.give) dp.public("give_mods").build((ctx) => mods.all.forEach((m) => ctx.playerGive(Selector.self(), m.item)));
}

/**
 * Hides every minecart's body in the resource pack, and draws normal carts again through their
 * display block, so a pack can use invisible carts (spool's carried GUIs do).
 *
 *   hideCarts(dp);   // safe to call more than once; gui's carry() calls it
 *
 * Tag a cart `HIDDEN` to keep it invisible.
 * Each cart type shows a jigsaw state whose model is the body plus that cart's usual block, so
 * five jigsaw orientations look like carts; jigsaws only appear in creative structure building.
 * Every texture is copied from the client jar when the resource pack is written. Also blanks the
 * chest minecart's name, which a carried GUI's title would otherwise show.
 */
import type { Datapack } from "@helix-mc/helix";
import { redrawCarts } from "./redraw";

/** On a cart that stays invisible. */
export const HIDDEN = "hidden_carts.hidden";

const done = new WeakSet<Datapack>();

/** Registers the hidden cart textures and the redraw of normal carts. Safe to call more than once. */
export function hideCarts(dp: Datapack): void {
  // Every call, so each module that hides carts counts as a user of the redraw tick.
  const home = dp.root.plugin("hidden_carts");
  if (done.has(dp.root)) return;
  done.add(dp.root);
  const minecart = { texture: "minecraft:entity/minecart/minecart" };
  dp.root.vanillaTexture("minecraft:entity/minecart/minecart", minecart, {
    opacity: 0,
  });
  // The redrawn body reads this copy, since the original is now blank.
  dp.root.vanillaTexture("block/minecart", minecart);
  // The chest is drawn from a block model, which can only use block-atlas textures.
  dp.root.resourceFile("atlases", "minecraft:blocks", {
    sources: [
      { type: "minecraft:single", resource: "minecraft:entity/chest/normal" },
    ],
  });
  dp.root.resourceFile("lang", "en_us", {
    "entity.minecraft.chest_minecart": "",
  });
  redrawCarts(home, HIDDEN);
}

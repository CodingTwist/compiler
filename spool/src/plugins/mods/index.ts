/**
 * Mods for an item: each mod is an item that installs an enchantment, fitted at a workbench.
 *
 *   installKit([raycast, gui]);
 *   const mods = defineMods(dp, {
 *     base: Item.CROSSBOW,
 *     sockets: { sight: 2, barrel: 12 },
 *     mods: [{ id: "scope", socket: "sight", look: "minecraft:spyglass", name: "Scope", lore: "...", effects: {...} }, ...],
 *     conflicts: [["scope", "split"]],
 *   });
 *   const bench = modBench(dp, mods, { title: "Gunsmith", filler, base: 11, out: 15, strip: 24, carry: {} });
 *   mods.fitted(mods.get("scope"))   // matches a crossbow with the Scope on
 *   mods.stack("scope")              // a crossbow with the Scope on, to give or sell
 *
 * A mod one item shares with others: `defineMod(dp, def, { supportedItems })` once, then each
 * item's `modSet({ base, slots: [{ part, at }], conflicts })`, which `modBench` takes the same way.
 *
 * A mod with no `effects` is a marker the pack checks with `fitted`. One mod item per socket.
 * Enchantments and modifiers are named `<prefix>_<id>` (default prefix `mod`), so give each item its own prefix.
 */
export { defineMod, defineMods, modSet } from "./define";
export { modBench } from "./bench";
export type {
  BenchCarry,
  BenchOptions,
  ModDef,
  ModParts,
  Mods,
  ModSetSpec,
  ModsSpec,
  SocketedModDef,
} from "./types";

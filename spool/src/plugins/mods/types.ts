import type { Enchantment, EnchantmentEffects, FunctionContext, Item, ItemModel, ItemModifierRef, ModelRef } from "helix";
import type { ButtonSlot, GuiHost, Held, SocketSlot } from "../gui";

/** One mod: the item that goes in its socket and the enchantment it installs. */
export interface ModDef<S extends string = string> {
  readonly id: string;
  readonly socket: S;
  /** What the mod item looks like (a vanilla item model). */
  readonly look: string;
  readonly name: string;
  readonly lore: string;
  /** Leave out for a mod the pack checks for itself with {@link Mods.fitted}. */
  readonly effects?: EnchantmentEffects;
  /** Its socket's faded icon; see {@link SocketSlot.ghost}. */
  readonly ghost?: string | false;
}

/** What {@link defineMods} is built from. */
export interface ModsSpec<S extends string = string> {
  /** The item the mods go on, matched as given: mark it (e.g. `customData`) if plain copies shouldn't take mods. */
  readonly base: Item;
  /** Each socket's slot in the bench. */
  readonly sockets: Record<S, number>;
  readonly mods: readonly ModDef<S>[];
  /** Starts each mod's enchantment and modifier names (default `mod`), so two items' mods can't share one. */
  readonly prefix?: string;
  /** Pairs of mod ids that can't be on one item together. */
  readonly conflicts?: readonly (readonly [string, string])[];
}

/** A mod's registered pieces. */
export interface ModParts<S extends string = string> {
  readonly def: ModDef<S>;
  readonly item: Item;
  readonly enchantment: Enchantment;
  readonly install: ItemModifierRef;
  readonly remove: ItemModifierRef;
}

/** The handle {@link defineMods} returns. */
export interface Mods<S extends string = string> {
  readonly spec: ModsSpec<S>;
  readonly all: readonly ModParts<S>[];
  /** The mod with this id. Throws if there isn't one. */
  get(id: string): ModParts<S>;
  /** Matches the base item with `m` installed. A fresh item each call. */
  fitted(m: ModParts<S>): Item;
  /** The base item with these mods installed, as the bench leaves it: for gives and shops. Throws on a clashing pair. */
  stack(...ids: string[]): Item;
  /** One item-model layer per mod, drawn only while it's installed. */
  overlays(model: (m: ModParts<S>) => ItemModel): ItemModel[];
}

/** Options for {@link modBench}. */
export interface BenchOptions {
  /** The gui's name (default `bench`). */
  readonly name?: string;
  readonly title: string;
  readonly background?: string;
  /** The item model the bench item and the placed bench show. */
  readonly look?: ModelRef;
  /** The locked item in unused slots; pass a fresh item. */
  readonly filler: Item;
  /** Slots for the item being modded, the modded result, and the button that takes mods off. */
  readonly base: number;
  readonly out: number;
  readonly strip: number;
  /** Makes the base item, held in the off hand, open the bench as an editor for itself. */
  readonly carry?: BenchCarry;
}

/** The carried bench: mods sit in their sockets, and the caller can add its own slots. */
export interface BenchCarry {
  /** What the held item must match (default the base item). */
  readonly item?: Item;
  readonly slot?: "mainhand" | "offhand";
  /** Only players with this tag carry it. */
  readonly tag?: string;
  readonly background?: string;
  readonly slots?: Record<string, SocketSlot | ButtonSlot>;
  /** Runs after the mods are put in their sockets. */
  load?(ctx: FunctionContext, host: GuiHost, held: Held): void;
  /** Runs before the sockets are written back to the item. */
  save?(ctx: FunctionContext, host: GuiHost, held: Held): void;
}

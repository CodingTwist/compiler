import type {
  Enchantment,
  EnchantmentEffects,
  FunctionContext,
  Item,
  ItemModel,
  ItemModifierRef,
  ModelRef,
} from "@helix-mc/helix";
import type { ItemSlot } from "@helix-mc/helix";
import type { ButtonSlot, GuiHost, Held, SocketSlot } from "../gui";

/** One mod: the item that installs it and the enchantment it installs, whatever item it goes on. */
export interface ModDef {
  readonly id: string;
  /** What the mod item looks like (a vanilla item model). */
  readonly look: string;
  readonly name: string;
  readonly lore: string;
  /** Leave out for a mod the pack checks for itself with {@link Mods.fitted}. */
  readonly effects?: EnchantmentEffects;
  /** Its socket's faded icon; see {@link SocketSlot.ghost}. */
  readonly ghost?: string | false;
}

/** A mod in one of {@link ModsSpec}'s sockets. */
export interface SocketedModDef<S extends string = string> extends ModDef {
  readonly socket: S;
}

/** What {@link defineMods} is built from: one item and the mods only it takes. */
export interface ModsSpec<S extends string = string> {
  /** The item the mods go on, matched as given: mark it (e.g. `customData`) if plain copies shouldn't take mods. */
  readonly base: Item;
  /** Each socket's slot in the bench. */
  readonly sockets: Record<S, number>;
  readonly mods: readonly SocketedModDef<S>[];
  /** Starts each mod's enchantment and modifier names (default `mod`), so two items' mods can't share one. */
  readonly prefix?: string;
  /** Pairs of mod ids that can't be on one item together. */
  readonly conflicts?: readonly (readonly [string, string])[];
}

/** A mod's registered pieces, from {@link defineMod}. */
export interface ModParts {
  readonly def: ModDef;
  readonly item: Item;
  readonly enchantment: Enchantment;
  readonly install: ItemModifierRef;
  readonly remove: ItemModifierRef;
}

/** What {@link modSet} is built from: the mods one item takes, and the bench slot each sits in. */
export interface ModSetSpec {
  /** The item the mods go on, matched as given. */
  readonly base: Item;
  readonly slots: readonly { readonly part: ModParts; readonly at: number }[];
  /** Pairs of mod ids that can't be on this item together. */
  readonly conflicts?: readonly (readonly [string, string])[];
}

/** One item's mods, from {@link modSet} or {@link defineMods}. */
export interface Mods {
  readonly base: Item;
  readonly all: readonly ModParts[];
  /** Pairs that can't be on the item together. */
  readonly conflicts: readonly (readonly [ModParts, ModParts])[];
  /** The mod with this id. Throws if there isn't one. */
  get(id: string): ModParts;
  /** The bench slot `mod` sits in. */
  slotOf(mod: ModParts): number;
  /** Matches the base item with `mod` installed. A fresh item each call. */
  fitted(mod: ModParts): Item;
  /** The base item with these mods installed, as the bench leaves it: for gives and shops. Throws on a clashing pair. */
  stack(...ids: string[]): Item;
  /** One item-model layer per mod, drawn only while it's installed. */
  overlays(model: (mod: ModParts) => ItemModel): ItemModel[];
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
  /** The armour slot the base item is worn in, so the bench can edit it without it coming off. */
  readonly worn?: ItemSlot;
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
  load?(asCart: FunctionContext, host: GuiHost, held: Held): void;
  /** Runs before the sockets are written back to the item. */
  save?(asCart: FunctionContext, host: GuiHost, held: Held): void;
}

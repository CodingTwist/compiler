import type { Datapack, FunctionContext, FunctionRef, Item, Selector } from "helix";
import type { BenchOptions, Mods, ModsSpec } from "spool/plugins/mods";
import type { DatapackModule, ModuleMetadata } from "../core/module.interface";

/** What {@link CustomItem} is declared with: a module's metadata plus the item. */
export interface CustomItemMeta extends ModuleMetadata {
  /** The item. A function when it needs the pack, e.g. for a `dp.model` handle. */
  item: Item | ((dp: Datapack) => Item);
  /** Matches the item by all its components, not just its base id: for two items on one base, like a custom lantern. */
  exact?: boolean;
  /** Its mods. Enchantments are named `<prefix>_<id>`, the prefix defaulting to `name`. */
  mods?: Omit<ModsSpec, "base">;
  /** A workbench that fits the mods. Use {@link ItemHooks.bench} when it needs parts made in the pack. */
  bench?: BenchOptions;
}

/**
 * What a {@link CustomItem} class may implement: a module's lifecycle, plus item behaviours.
 *
 * Each behaviour gets the item's parts, e.g. to check `item.fitted("fire")`.
 */
export interface ItemHooks extends DatapackModule {
  /** Runs as the player when they use the item (`minecraft:using_item`): food, bow, shield... For others use {@link onRightClick}. */
  onUse?(ctx: FunctionContext, item: ItemParts): void;
  /** Runs as the player when they damage an entity holding the item. */
  onAttack?(ctx: FunctionContext, item: ItemParts): void;
  /** Runs every tick as and at each player holding the item. */
  onHeldTick?(ctx: FunctionContext, item: ItemParts): void;
  /** Runs as and at the holder on right-click, via the `used:<item>` statistic. Costs a tick command and an objective. */
  onRightClick?(ctx: FunctionContext, item: ItemParts): void;
  /** Runs as the player when they tap F; the item flips straight back. Sneak + F leaves it in the off hand. */
  onTap?(ctx: FunctionContext, item: ItemParts): void;
  /** The bench's options, for a bench built from parts made here. Runs before `register`. */
  bench?(dp: Datapack, mods: Mods): BenchOptions;
}

/** A class decorated with {@link CustomItem}. */
export interface ItemClass {
  new (): ItemHooks;
}

/** An item's registered pieces, from {@link itemOf}: for gives, shops and checks. */
export interface ItemParts {
  /** The item. A fresh copy each read, since items change in place. */
  readonly item: Item;
  /** The item with these mods installed. Throws on an unknown or clashing mod. */
  stack(...modIds: string[]): Item;
  /** The item that installs mod `id`. */
  mod(id: string): Item;
  /** Matches the item with mod `id` installed. */
  fitted(id: string): Item;
  /** The bench's placer, if it has one. */
  readonly bench?: Item;
  /** The public `<name>/give` function. */
  readonly give: FunctionRef;
  /** Players holding the item. A fresh selector each call. */
  holders(): Selector;
  /** Its mods, if it has any. */
  readonly mods?: Mods;
}

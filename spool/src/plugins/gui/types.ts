import type {
  Condition,
  FunctionContext,
  Item,
  ItemSlot,
  ModelRef,
  Selector,
  TellrawPart,
} from "@helix-mc/helix";
import type { GuiHost } from "./host";

/** A slot the player puts items into; anything `accepts` doesn't match is pushed back out. */
export interface SocketSlot {
  readonly at: number;
  readonly accepts: Item;
  /**
   * The faded icon behind the empty slot, as a vanilla texture like `minecraft:item/arrow`.
   * Defaults to the icon of `accepts`'s item model or id; `false` draws none. Baked from the
   * client jar when the resource pack is written.
   */
  readonly ghost?: string | false;
  /** Holds one item: the rest of a stack put in goes back out. */
  readonly single?: boolean;
  /**
   * While this fails, the socket holds the GUI's `locked` item and pushes anything else out.
   * Checked every tick as the GUI's marker, at the barrel, so a score on `@s` is cheap.
   */
  readonly open?: Condition;
}

/**
 * A slot holding a locked item that acts as a button.
 *
 * `onClick` runs at the GUI, with `host` to reach its slots. `clicker` is the player who took the
 * button; it matches nobody if the button was dropped out of the menu.
 */
export interface ButtonSlot {
  readonly at: number;
  readonly button: Item;
  onClick(asHost: FunctionContext, host: GuiHost, clicker: Selector): void;
}

/** The slot the result appears in; taking it uses one item from each socket. */
export interface OutputSlot {
  readonly at: number;
  readonly output: true;
}

export type GuiSlot = SocketSlot | ButtonSlot | OutputSlot;

/** What {@link Gui} is built from. Every slot not named in `slots` holds `filler`. */
export interface GuiSpec<K extends string> {
  /** The barrel's name, shown as the menu title. */
  readonly title: string | TellrawPart;
  /**
   * A 176x72 texture drawn behind the menu, like `my_pack:gui/bench.png`. Its right column must
   * not be fully transparent, since a font glyph is only as wide as its last opaque column.
   */
  readonly background?: string;
  /** The item model the placer and the placed barrel show, like a `dp.itemDefinition` ref. */
  readonly look?: ModelRef;
  /** The ghost icons' opacity, 0-1 (default 0.4). */
  readonly ghostOpacity?: number;
  /** The locked item in unused slots. Gets this GUI's `custom_data`, so pass a fresh item. */
  readonly filler: Item;
  /** What a socket whose `open` fails holds. Like `filler`, a fresh item; it must differ from `filler`. */
  readonly locked?: Item;
  /** Makes the barrel an editor for the item put in one socket; see {@link BarrelEdit}. No output slot then. */
  readonly edit?: BarrelEdit<K>;
  readonly slots: Record<K, GuiSlot>;
  /**
   * Writes the output slot from the sockets, run each tick while open. Leave it empty for no
   * result. Read and write slots through `host`, since the GUI may be a barrel or a minecart.
   */
  preview?(
    asHost: FunctionContext,
    slots: Record<K, ItemSlot>,
    host: GuiHost,
  ): void;
  /** Runs after the result is taken and the sockets are used up. */
  onTake?(asHost: FunctionContext, host: GuiHost): void;
  /** Runs once as a placed barrel closes or breaks, before its marker goes. */
  onClose?(asHost: FunctionContext, host: GuiHost): void;
}

/**
 * A barrel that edits the item in its `show` socket in place: the other sockets stand for what
 * the item holds. Closing the barrel gives the item back to a player who had it open.
 * Every body runs as the GUI's marker at the barrel; read and write slots through `host`.
 */
export interface BarrelEdit<K extends string> {
  /** The socket the edited item goes in. */
  readonly show: K;
  /** Fills the sockets from the item, as it arrives. The sockets are empty. */
  load(asHost: FunctionContext, host: GuiHost): void;
  /** Writes the sockets onto the item; runs every tick it's there, and once as the barrel closes. */
  save(asHost: FunctionContext, host: GuiHost): void;
  /**
   * Empties what `item` stores. Runs on a dropped copy as the barrel breaks, since its sockets
   * spill beside it and would otherwise be doubled. `item` is the item entity's `contents`.
   */
  unload(asItem: FunctionContext, item: Held): void;
  /** Runs after the item leaves (taken, swapped or given back), once the sockets are cleared. */
  onLeave?(asHost: FunctionContext, host: GuiHost): void;
}

/** The handle `dp.gui(...)` returns. */
export interface Gui<K extends string> {
  /** A barrel item that places this GUI: named, and filled with its filler and buttons. */
  readonly placer: Item;
  /** Each named slot as a `container.<n>` slot. */
  readonly slots: Record<K, ItemSlot>;
  /** Sets this GUI's barrel down at the current position, replacing what's there. */
  place(asCaller: FunctionContext): void;
  /**
   * Makes `item` open this GUI anywhere: right-click while holding it. `item` is matched as given,
   * so mark it yourself (e.g. `customData`) if other copies shouldn't open it. Call once.
   */
  carry(item: Item, opts?: CarryOptions<K>): Item;
}

/** Options for {@link Gui.carry}. */
export interface CarryOptions<K extends string = string> {
  /** Where `item` must be held (default `mainhand`); `offhand` lets the main hand keep its use. */
  readonly slot?: "mainhand" | "offhand";
  /** Opens only on a sneaking right-click, so `item` keeps its own use. */
  readonly sneak?: boolean;
  /** Only players with this tag carry the GUI, so the caller can hold it back while `item` is passing through. */
  readonly tag?: string;
  /** Edits the held item in place instead of crafting a new one; see {@link CarryEdit}. */
  readonly edit?: CarryEdit<K>;
  /** The carried menu's title, if it differs from the barrel's. */
  readonly title?: string | TellrawPart;
  /** The carried menu's background, if it differs from the barrel's. */
  readonly background?: string;
}

/** The held item, as an entity and slot for `item` commands. */
export interface Held {
  readonly who: Selector;
  readonly slot: ItemSlot;
}

/**
 * Turns a carried GUI into an editor for the item that opens it. The menu drops the output and
 * buttons for its own `slots`: `show` holds a locked copy of the item, and the sockets stand for
 * what's on it.
 */
export interface CarryEdit<K extends string> {
  /** The socket that shows the held item. */
  readonly show: K;
  /** Slots only the carried menu has, in slots the barrel fills or uses for output and buttons. */
  readonly slots?: Record<string, SocketSlot | ButtonSlot>;
  /** Fills the sockets from `held` as the menu opens. Runs as the cart. */
  load(asCart: FunctionContext, host: GuiHost, held: Held): void;
  /**
   * Writes the sockets onto `held`. Runs as the cart every tick it's held, and once on an item
   * swapped into the menu before it's pushed out, so whatever left the sockets also leaves it.
   */
  save(asCart: FunctionContext, host: GuiHost, held: Held): void;
}

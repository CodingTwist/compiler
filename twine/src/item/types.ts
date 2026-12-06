import type { BuildEnv } from "../core/module.interface";
import type {
  TextComponent,
  EnchantmentEffects,
  FunctionRef,
  Item,
  ItemClassRef,
  ItemLike,
  ItemModel,
  ItemSlot,
  Model,
  ModelRef,
  RecipeDef,
  Selector,
} from "@helix-mc/helix";
import type { BenchCarry, ModParts, Mods } from "@helix-mc/spool/plugins/mods";

/** What every item declaration has. */
interface ItemDeclaration {
  /** Stable id: its module name, function folder, and give function `<name>/give`. */
  name: string;
  /** Build environments it's in, e.g. `["dev"]`. Omit for all. */
  env?: BuildEnv[];
  /** Its rarity: vanilla's `rarity` component, plus a lore line naming it in that colour. */
  rarity?: Rarity;
  /** Its page in the admin item menu (`/function <ns>:items`). Defaults to "Other". */
  group?: string;
  /** More menu pages it shows on, one per tag. */
  tags?: string[];
  /** `false` keeps it out of the menu, e.g. for a filler item. */
  menu?: false;
}

/** What every {@link CustomItem} declares, whatever its item. */
interface CustomItemCommon extends ItemDeclaration {
  /** Its model, registered as `<name>` (a `Model`, or an item definition) and attached to the item. */
  model?: Model | ItemModel | ModelRef;
  /** A recipe that makes it, given the item. Registered as `<name>`. */
  recipe?: (self: Item) => RecipeDef;
  /**
   * A shapeless recipe from exactly these items, custom ones included: a craft from other items
   * on the same base is undone. Registered as `<name>`.
   */
  craft?: { from: ItemLike[]; count?: number };
  /** The upgrades it takes, by the bench slot each sits in. */
  upgrades?: Record<number, ItemClassRef>;
  /** Pairs of upgrades that can't be on it together. */
  conflicts?: readonly (readonly [ItemClassRef, ItemClassRef])[];
  /**
   * Versions of it by key, each made from the finished item: `{ 2: (i) => i.customData({ lv: 2 }) }`.
   * Each gets `<name>/<key>/give`; reach one with `itemOf(X).variant(key)`.
   */
  variants?: Record<string | number, (self: Item) => Item>;
  /**
   * Crafting recipes between variants, by the variant made: `{ 2: { from: 1, with: [Item.IRON_INGOT] } }`
   * crafts variant 2 from variant 1 and an iron ingot. A craft from anything else is undone.
   */
  variantRecipes?: Record<
    string | number,
    { from: string | number; with: ItemLike[] }
  >;
}

/** Vanilla's item rarities, lowest first. */
export type Rarity = "common" | "uncommon" | "rare" | "epic";

/**
 * What {@link CustomItem} declares: an `item`, or a `look` and `label` for an item vanilla does
 * nothing with.
 *
 * It gets the id `custom_data: { smithed: { id: "<ns>:<name>" } }` and is matched by it, unless
 * `vanilla` is set.
 */
export type CustomItemMeta = CustomItemCommon &
  (
    | {
        item: Item;
        /** Any vanilla `item` counts as this one: no id is added, so it matches by its components. */
        vanilla?: true;
        look?: never;
        label?: never;
      }
    | {
        /** The vanilla item it's drawn as, e.g. `Item.ANCIENT_DEBRIS`. */
        look: Item;
        label: TextComponent;
        item?: never;
        vanilla?: never;
      }
  );

/** One variant's pieces, from {@link ItemParts.variant}. */
export type VariantParts = Pick<ItemParts, "item" | "give" | "holders">;

/** What {@link Upgrade} declares: an item that installs an enchantment on the items that take it. */
export interface UpgradeMeta extends ItemDeclaration {
  /** What the upgrade item looks like (a vanilla item model). */
  look: string;
  label: string;
  lore: string;
  /** Leave out for an upgrade the pack checks for itself with `fitted`. */
  effects?: EnchantmentEffects;
  /** Its socket's faded icon in the bench; `false` for none. */
  ghost?: string | false;
}

/** What {@link Bench} declares: a workbench that fits `for`'s upgrades. */
export interface BenchMeta extends ItemDeclaration {
  for: ItemClassRef;
  title: string;
  background?: string;
  /** The model the placer and the placed bench show. */
  look?: ModelRef;
  /** The locked item in unused slots. */
  filler: ItemLike;
  /** Slots for the item being upgraded, the result, and the button that takes upgrades off. */
  base: number;
  out: number;
  strip: number;
  /** Opens the bench from the held item. A module's `@BenchCarry` adds slots and hooks. */
  carry?: Pick<BenchCarry, "item" | "slot" | "background" | "tag">;
  /** The armour slot `for` is worn in, so opening the bench edits the worn item without it coming off. */
  worn?: ItemSlot;
  /** A recipe that makes the placer, given it. Registered as `<name>`. */
  recipe?: (self: Item) => RecipeDef;
}

/** An item's registered pieces, from {@link itemOf}. */
export interface ItemParts {
  /** The item. A fresh copy each read, since items change in place. */
  readonly item: Item;
  /** The public `<name>/give` function. */
  readonly give: FunctionRef;
  /** Players holding the item. A fresh selector each call. */
  holders(): Selector;
  /** The upgrades it takes; a bench's are its item's. Throws for an item that takes none. */
  readonly mods: Mods;
  /** For an upgrade: what it installs. Throws for anything else. */
  readonly mod: ModParts;
  /** The variant under `key`. Throws for a key it doesn't have. */
  variant(key: string | number): VariantParts;
}

// `ItemValue`: an item the IR renders per version and per use, plus the `Item` factory.
import { ITEM_IDS } from "../../../versions/data/ids";
import { withMembers } from "../members";
import { LoweredValue } from "../value";
import { ItemBuilder } from "./builder";
import { baseId, type TextComponent } from "./state";
import { normalizeId } from "../../../versions/registry";

/**
 * An item: id plus its name, model, enchantments, lore and components.
 *
 * Pass the same object to `give` and to predicates; it renders per version (components on
 * 1.20.5+, NBT before) and per use (stack string or predicate JSON).
 *
 *   const excalibur = Item.DIAMOND_SWORD
 *     .named("Excalibur").enchant("sharpness", 5).modelData(1234);
 *
 *   Selector.nearest().inventory.give(excalibur);           // give ...[components] 1
 *   asCaller.if(predicateCheck(dp.predicate("excalibur",         // if predicate ... run ...
 *     Predicate.matchTool(excalibur))), ...);
 */
export class ItemValue extends ItemBuilder {
  /** The normalized item id with no data/components (`minecraft:diamond`, `#minecraft:planks`). */
  baseId(): string {
    return baseId(this.state);
  }

  /** A new item with only this one's id, dropping its data. */
  bare(): ItemValue {
    return new ItemValue(this.baseId());
  }

  /** The `item_model` id set with {@link model}, if any (`minecraft:spyglass`). */
  modelId(): string | undefined {
    const model = this.state.itemModel;
    return typeof model === "string" ? normalizeId(model) : model?.id;
  }

  /** A separate copy, so setting it up for one use leaves this item as it was. */
  copy(): ItemValue {
    const item = new ItemValue(this.state.id);
    const state = this.state;
    Object.assign(item.state, state, {
      enchantments: [...state.enchantments],
      lore: [...state.lore],
      canPlaceOn: [...state.canPlaceOn],
      hiddenTooltips: [...state.hiddenTooltips],
      extraComponents: [...state.extraComponents],
      vanilla: [...state.vanilla],
      removed: [...state.removed],
      subPredicates: [...state.subPredicates],
      present: [...state.present],
      container: state.container && [...state.container],
    });
    return item;
  }

  /** The name it shows: its custom name, else its item name, if either is set. */
  displayName(): TextComponent | undefined {
    return this.state.customName ?? this.state.itemName;
  }

  /** The count set via {@link count}, if any. */
  getCount(): number | undefined {
    return this.state.count;
  }

  /**
   * This item as an item-stack NBT compound, for use inside `Nbt({ Item: ... })`.
   *
   * `match: true` gives what an entity's stored stack is tested against with `nbt=`: no count,
   * and for a {@link matchByData} item only its id and `custom_data`, since NBT tests match
   * compounds partially but lists exactly.
   */
  stackNbt(opts: { match?: boolean } = {}): ItemStackNbt {
    return new ItemStackNbt(this, opts.match ?? false);
  }
}

/**
 * An item as an item-stack NBT compound, as stored in item frames, containers and dropped
 * items. `count`/`components` on 1.20.5+, `Count`/`tag` before.
 */
export class ItemStackNbt extends LoweredValue {
  constructor(
    readonly item: ItemValue,
    /** Render only what an `nbt=` test should check; see {@link ItemValue.stackNbt}. */
    readonly match = false,
  ) {
    super();
  }
}

/**
 * An item passed where a command takes an item predicate, so its sub-predicates render too.
 * @internal
 */
export class ItemPredicateArg extends LoweredValue {
  constructor(readonly item: ItemValue) {
    super();
  }
}

export type Item = ItemValue;

/** Items: a generated member like `Item.DIAMOND`, `Item.ANY`, `Item.tag(...)`, or `Item.of(id)`. */
export const Item = withMembers(
  {
    /** An item tag, e.g. `Item.tag(ITEM_TAGS.PLANKS)`. */
    tag: (id: string): ItemValue =>
      new ItemValue(id.startsWith("#") ? id : `#${id}`),
    /** An item by id, for modded items or ids read from data; use `Item.X` for vanilla ones. */
    of: (id: string): ItemValue => new ItemValue(id),
  },
  { ...ITEM_IDS, ANY: "*" },
  (id) => new ItemValue(id),
);

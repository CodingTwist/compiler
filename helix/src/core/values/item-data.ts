// `ItemData`: one typed schema for an item's `custom_data`, for predicates, modifiers, paths and models.
import { NbtPath, plainSnbt } from "./nbt/path";
import type { ItemValue } from "./item";
import { LootFunction } from "./loot-function";
import { CONDITION_PROPERTIES, ItemModel } from "./item-model";
import {
  NbtNum,
  type NbtInput,
  type PlainNbt,
} from "./nbt";
import type { ItemSlot } from "./enums";
import type { Selector } from "../frontend/nodes/selector";
import type { Pos } from "./pos";
import { HeldData } from "../frontend/nodes/data-view/held";
import { asItem, type ItemLike } from "./item/like";

/** A partial match on `T`: any of its fields, and a list matches when it holds these elements. */
export type DataMatch<T> = T extends readonly (infer U)[]
  ? DataMatch<U>[]
  : T extends NbtNum
    ? T
    : T extends object
      ? { [K in keyof T]?: DataMatch<T[K]> }
      : T;

/**
 * An item's `custom_data`, typed by `T`, so a wrong key or value fails to compile.
 *
 *   const Bow = ItemData<{ pick?: number }>(Item.CROSSBOW);
 *   Bow.is({ pick: 1 })                               // item predicate
 *   Bow.set({ pick: 1 })                              // loot function for an item modifier
 *   Bow.on(Path.Player.held(Slot.MAINHAND), "pick")   // path on a holder
 *   Bow.model({ pick: 1 }, picked)                    // item-model condition
 *   Bow.switchModel("pick", [0, 1, 2], (k) => ...)    // a model per value
 *   Bow.in(Selector.self(), Slot.MAINHAND)            // the held item, to check and edit
 */
export class ItemDataSchema<T extends object> {
  constructor(readonly item: ItemValue) {}

  /** The item, when its `custom_data` holds `match`. A copy, so the base item is left as it was. */
  is(match: DataMatch<T>): ItemValue {
    return this.item.copy().subPredicate("custom_data", match);
  }

  /** Merges `data` into the stack's `custom_data`. */
  set(data: Partial<T>): LootFunction {
    return LootFunction.setCustomData(data as NbtInput);
  }

  /**
   * `key` inside `custom_data`, as for storage that `copy_custom_data` reads from.
   * @internal
   */
  key(key: keyof T & string): NbtPath {
    return NbtPath("").child(key);
  }

  /**
   * `key` in the `custom_data` of the item at `item`, e.g. `Path.Player.held(Slot.OFFHAND)`.
   * @internal
   */
  on(item: NbtPath, key: keyof T & string): NbtPath {
    return item.child("components").child("minecraft:custom_data").child(key);
  }

  /** The item in `who`'s `slot`, or a container block's, to check and edit. See {@link HeldData}. */
  in(who: Selector | Pos, slot: ItemSlot): HeldData<T> {
    return new HeldData(this, who, slot);
  }

  /** Draws `onTrue` when the stack's `custom_data` holds `match`, `onFalse` otherwise. */
  model(
    match: DataMatch<T>,
    onTrue: ItemModel,
    onFalse: ItemModel = ItemModel.empty(),
  ): ItemModel {
    return ItemModel.condition(
      CONDITION_PROPERTIES.COMPONENT,
      onTrue,
      onFalse,
      {
        predicate: "minecraft:custom_data",
        value: plainSnbt(match as PlainNbt),
      },
    );
  }

  /**
   * Draws `model(value)` for the value of `key` the stack holds, out of `values`.
   * The first value also draws for a stack without `key`, since a model condition can't see a missing key.
   */
  switchModel<K extends keyof T & string>(
    key: K,
    values: readonly NonNullable<T[K]>[],
    model: (value: NonNullable<T[K]>) => ItemModel,
  ): ItemModel {
    const [first, ...rest] = values;
    if (first === undefined)
      throw new Error("ItemData.switchModel: needs at least one value");
    return rest.reduceRight(
      (fallback, value) =>
        this.model({ [key]: value } as DataMatch<T>, model(value), fallback),
      model(first),
    );
  }
}

/** A typed `custom_data` schema on `item`. See {@link ItemDataSchema}. */
export const ItemData = <T extends object>(item: ItemLike): ItemDataSchema<T> =>
  new ItemDataSchema<T>(asItem(item));

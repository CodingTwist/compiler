import { Storage } from "../../../values/storage";
import type { DataMatch, ItemDataSchema } from "../../../values/item-data";
import { LootFunction } from "../../../values/loot-function";
import { Byte } from "../../../values/nbt";
import { NbtPath } from "../../../values/nbt/path";
import { PosValue, type Pos } from "../../../values/pos";
import { Path, type EquipmentSlot } from "../../../values/paths";
import { Slot, type ItemSlot } from "../../../values/enums";
import { DataComponentType } from "../../../values/resource.generated";
import type { Detector } from "../../detect";
import type { FunctionContext } from "../../context";
import { emitInto, ItemSlotRef } from "../item-slot";
import type { Selector } from "../selector";
import { dataView, type DataView } from "./types";
import { NbtView } from "./view";

/** Where `edit`/`view` read an item's `custom_data` to. One slot, so edits can't nest. */
const SCRATCH = new Storage("helix:item_data");
const ROOT = NbtPath("data");
let editing = false;

const EQUIPMENT: readonly string[] = [
  Slot.MAINHAND,
  Slot.OFFHAND,
  Slot.HEAD,
  Slot.CHEST,
  Slot.LEGS,
  Slot.FEET,
];

/**
 * An item in an entity's or container block's slot, with its `custom_data` typed by `T`. From `ItemData(...).in(who, slot)`.
 * Reading the data (`view`, `edit`, `component`) needs a player's equipment slot or a block's
 * `container.<n>`; `write` works on any slot.
 *
 *   const bow = Crossbow.in(Selector.self(), Slot.MAINHAND);
 *   asCaller.if(bow.is({ pick: 1 }), () => ...);
 *   bow.switch("pick", [0, 1, 2], (k) => ...);
 *   bow.edit((data) => data.mag.slot(7).take(1));
 */
export class HeldData<T extends object> extends ItemSlotRef {
  constructor(
    readonly schema: ItemDataSchema<T>,
    readonly who: Selector | Pos,
    slot: ItemSlot,
  ) {
    super(who, slot);
  }

  /** Holds when the item is the schema's item and its data holds `match`. */
  is(match: DataMatch<T>): Detector {
    return this.has(this.schema.is(match));
  }

  /**
   * Runs `body` for the value of `key` the item holds, out of `values`.
   * The first value also runs for an item without `key`, since an item check can't see a missing key.
   */
  switch<K extends keyof T & string>(
    key: K,
    values: readonly NonNullable<T[K]>[],
    body: (value: NonNullable<T[K]>, asCaller: FunctionContext) => void,
  ): void {
    const asAmbient = emitInto(undefined, "HeldData.switch");
    const [first, ...rest] = values;
    if (first === undefined)
      throw new Error("HeldData.switch: needs at least one value");
    if (!rest.length) return body(first, asAmbient);
    asAmbient
      .cases(
        rest.map(
          (value) =>
            [
              this.is({ [key]: value } as DataMatch<T>),
              (asCaller: FunctionContext) => body(value, asCaller),
            ] as const,
        ),
      )
      .else((asCaller) => body(first, asCaller));
  }

  /** Merges `data` into the item's `custom_data`. */
  set(data: Partial<T>): this {
    return this.apply(this.schema.set(data));
  }

  /** The item's `type` component, read from the player's NBT. */
  component(type: DataComponentType): NbtView {
    const target =
      this.who instanceof PosValue
        ? { kind: "block" as const, locator: this.who }
        : { kind: "entity" as const, locator: this.who };
    return new NbtView(
      target,
      this.itemPath().child("components").child(type.render()),
    );
  }

  /** Prints the item's `type` component, `custom_data` by default, in `to`'s chat, for debugging. */
  show(
    to: Selector,
    type: DataComponentType = DataComponentType.CUSTOM_DATA,
  ): void {
    to.sendMessage(this.component(type).ref());
  }

  /** Reads the item's data for `body`, without writing it back. */
  view(body: (data: DataView<T>) => void): void {
    this.read();
    body(dataView<T>({ kind: "storage", locator: SCRATCH }, ROOT));
  }

  /**
   * Reads the item's data, runs `body` on it, then writes back every key `body` touched.
   * A key removed whole isn't removed from the item.
   */
  edit(body: (data: DataView<T>) => void): void {
    this.read();
    this.writeBack(body);
  }

  /**
   * Like {@link edit}, but starts from empty data instead of the item's: for keys `body` fills
   * in whole. Works on any slot.
   */
  write(body: (data: DataView<T>) => void): void {
    emitInto(undefined, "HeldData").storage(SCRATCH).remove(ROOT);
    this.writeBack(body);
  }

  private writeBack(body: (data: DataView<T>) => void): void {
    if (editing)
      throw new Error(
        "HeldData.edit: edits can't nest; finish one before starting another",
      );
    const touched = new Set<string>();
    editing = true;
    try {
      body(dataView<T>({ kind: "storage", locator: SCRATCH }, ROOT, touched));
    } finally {
      editing = false;
    }
    if (touched.size)
      this.apply(
        LootFunction.copyCustomData(
          SCRATCH,
          [...touched].map((key) => [ROOT.child(key), NbtPath("").child(key)]),
        ),
      );
  }

  private itemPath(): NbtPath {
    if (this.who instanceof PosValue) {
      const index = /^container\.(\d+)$/.exec(this.slot)?.[1];
      if (index === undefined)
        throw new Error(
          `HeldData: can't read the item in a block's ${this.slot}; only container.<n> has a known path`,
        );
      return NbtPath("Items").where({ Slot: Byte(Number(index)) });
    }
    if (!EQUIPMENT.includes(this.slot))
      throw new Error(
        `HeldData: can't read the item in ${this.slot}; only a player's equipment slots have a known path`,
      );
    return Path.Player.held(this.slot as EquipmentSlot);
  }

  /** Copies `custom_data` to the scratch storage, cleared first so an item without any reads as empty. */
  private read(): void {
    const scratch = emitInto(undefined, "HeldData").storage(SCRATCH);
    scratch.remove(ROOT);
    const asAmbient = emitInto(undefined, "HeldData");
    const holder =
      this.who instanceof PosValue ? asAmbient.block(this.who) : this.who.data;
    scratch.set(
      ROOT,
      holder.atPath(
        this.itemPath().child("components").child("minecraft:custom_data"),
      ),
    );
  }
}

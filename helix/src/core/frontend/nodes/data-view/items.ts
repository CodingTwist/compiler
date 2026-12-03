import { Byte, type NbtInput, type NbtNum } from "../../../values/nbt";
import { SlottedStack } from "../../../values/block-entity-nbt/fields";
import { emitInto } from "../item-slot";
import { NbtView } from "./view";
import { ListView } from "./list";
import { asItem, type ItemLike } from "../../../values/item/like";

/** One stack in an item list, as a container's `Items` holds it: the stack plus its `Slot`. */
export interface StoredStack {
  readonly Slot: NbtNum;
  readonly id: string;
  readonly count: number;
  readonly components?: Record<string, unknown>;
}

/**
 * The stack at one `Slot` of an {@link ItemListView}.
 *
 *   list.slot(3).take(1)                    // one fewer; the stack goes at 0
 *   list.slot(3).put(Item.ARROW, 1)
 */
export class StackView extends NbtView {
  constructor(
    private readonly list: ItemListView,
    readonly at: number,
  ) {
    super(list.target, list.path.where({ Slot: Byte(at) }));
  }

  /** The stack's count. */
  get count(): NbtView {
    return new NbtView(this.target, this.path.child("count"));
  }

  /** Takes `n` from the stack, removing it once it's empty. Does nothing to a missing stack. */
  take(count = 1): this {
    const left = this.count.get();
    left.remove(count);
    this.count.set(left);
    this.whenAtMost(left, 0, () => this.remove());
    return this;
  }

  /** Adds `n` of `item` to the stack, starting a new one in this slot if there's none. */
  put(item: ItemLike, count = 1): this {
    emitInto(undefined, "StackView")
      .if(this.exists(), () => this.count.add(count))
      .else(() =>
        this.list.append(
          new SlottedStack({
            slot: this.at,
            item: asItem(item).copy().count(count),
          }),
        ),
      );
    return this;
  }
}

/**
 * A list of item stacks keyed by `Slot`: a container's `Items`, or a copy kept in item or
 * storage data.
 *
 *   cart.data.items().append(bow.mag)    // every stack in the bow's list
 */
export class ItemListView extends ListView<StoredStack> {
  /** The stack at `at`. */
  slot(at: number): StackView {
    return new StackView(this, at);
  }

  /** Adds a stack (any view of one, like `list.index(0)`), or every stack of another list, at the end. */
  override append(stacks: NbtInput | NbtView): this {
    return super.append(stacks instanceof ItemListView ? stacks.all() : stacks);
  }

  /** Empties the list. */
  clear(): this {
    return this.set([]);
  }
}

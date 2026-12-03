import { CommandValue } from "./value";
import { ItemValue } from "./item";
import { normalizeId } from "../../versions/registry";
import { LootFunction, NumberProvider } from "./loot-function";
import { asItem, type ItemLike } from "./item/like";

/** Per-entry options shared by item/tag/loot-table entries. */
export interface EntryOpts {
  /** Selection weight within the pool (default 1). */
  weight?: number;
  /** Functions applied only to this entry's stack. */
  functions?: LootFunction[];
}

/** One loot-pool entry; the IR renders it per version. */
export type LootEntry =
  | { kind: "item"; item: ItemValue; opts: EntryOpts }
  | { kind: "loot_table"; id: string; opts: EntryOpts }
  | { kind: "empty"; weight: number };

/** Fluent loot pool: how many rolls, which entries, and pool-wide functions. */
export class LootPool {
  rollsValue: NumberProvider = 1;
  readonly entriesList: LootEntry[] = [];
  readonly functionsList: LootFunction[] = [];

  /** Number of times this pool is rolled (exact or a `{min,max}` range). */
  rolls(rolls: NumberProvider): this {
    this.rollsValue = rolls;
    return this;
  }

  /**
   * Add a `minecraft:item` entry. Adds `set_count` / `set_components` from the item
   * automatically, before any `opts.functions`.
   */
  item(item: ItemLike, opts?: EntryOpts): this {
    this.entriesList.push({
      kind: "item",
      item: asItem(item),
      opts: opts ?? {},
    });
    return this;
  }

  /** Add a nested-loot-table entry. */
  lootTable(ref: string | LootTableRef, opts?: EntryOpts): this {
    const id = ref instanceof LootTableRef ? ref.id : normalizeId(ref);
    this.entriesList.push({ kind: "loot_table", id, opts: opts ?? {} });
    return this;
  }

  /** Add an empty (nothing) entry with `weight`. */
  empty(weight?: number): this {
    this.entriesList.push({ kind: "empty", weight: weight ?? 1 });
    return this;
  }

  /** A function applied to every entry rolled from this pool. */
  func(fn: LootFunction): this {
    this.functionsList.push(fn);
    return this;
  }
}

/**
 * A loot table, registered with `Datapack.lootTable`. Item entries use the same items you
 * give.
 *
 *   dp.lootTable("chests/reward",
 *     new LootTableDef("chest").pool(
 *       new LootPool().rolls(1).item(Item.DIAMOND.count(3))));
 */
export class LootTableDef {
  readonly pools: LootPool[] = [];
  readonly functionsList: LootFunction[] = [];

  /**
   * @param type loot context type (`chest`, `block`, `entity`...). Omit for an untyped table.
   */
  constructor(readonly type?: string) {}

  /** Add a pool (build it with {@link LootPool}). */
  pool(pool: LootPool): this {
    this.pools.push(pool);
    return this;
  }

  /** A function applied to the whole table's output. */
  func(fn: LootFunction): this {
    this.functionsList.push(fn);
    return this;
  }
}

/** A reference to a registered loot table (`<ns>:name`), usable in commands/entries. */
export class LootTableRef implements CommandValue {
  constructor(readonly id: string) {}
  render(): string {
    return this.id;
  }
}

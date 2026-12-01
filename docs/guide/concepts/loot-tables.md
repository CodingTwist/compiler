# Loot tables

A [`LootTableDef`](/api/helix/classes/LootTableDef) is a list of
[`LootPool`](/api/helix/classes/LootPool)s with weighted entries.

```ts
dp.lootTable(
  "chests/reward",
  new LootTableDef("chest").pool(new LootPool().item(Item.DIAMOND)),
);
```

## Make a table

An item's count and components become loot functions for you.

```ts compile
import { Datapack, v26_2, Item, LootTableDef, LootPool } from "@helix-mc/helix";

const dp = new Datapack("loot", v26_2);

dp.lootTable(
  "chests/reward",
  new LootTableDef("chest").pool(
    new LootPool()
      .rolls(1)
      .item(Item.DIAMOND.count(3), { weight: 1 })
      .item(Item.GOLDEN_APPLE.named("Prize"), { weight: 3 })
      .empty(2),
  ),
);
```

`dp.lootTable` returns a ref for `/loot`, `set_loot` or `pool.lootTable(ref)`.

## Add loot functions

`.func(...)` on a pool or entry adds a function. `LootFunction.of` takes any vanilla one,
typed from the game schema.

```ts
LootFunction.of("set_name", { name: text("Boss Loot"), target: "item_name" });
LootFunction.of("apply_bonus", {
  enchantment: Enchantment.FORTUNE,
  formula: "ore_drops",
});
```

`LootFunction.raw(id, fields)` takes a non-vanilla function as JSON.

## See also

- [Items](./items)
- [Predicates](./predicates): loot conditions

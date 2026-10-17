# Loot tables & advancements

Two more [data resources](/guide/concepts/data-resources), both built from typed value trees
and registered with the `dp.<kind>(name, def) → ref` pattern. They pair up naturally:
advancements are the cheapest way to _detect_ a player event, and loot tables are a clean way
to _hand out_ items - and both reuse the same [`Item`](/guide/concepts/items-and-nbt) you'd
`give`, so a dropped or granted item is defined exactly once.

## Loot tables

A [`LootTableDef`](/api/helix/classes/LootTableDef) is a list of
[`LootPool`](/api/helix/classes/LootPool)s; each pool has a roll count and weighted entries.
An **item entry reuses an `Item`** - if that item carries a count or components, the matching
`set_count` / `set_components` functions are added for you, so the loot output matches the
give form by construction.

```ts compile
import { Datapack, v26_2, Item, LootTableDef, LootPool } from "helix";

const dp = new Datapack("loot", v26_2);

dp.lootTable(
  "chests/reward",
  new LootTableDef("chest").pool(
    new LootPool()
      .rolls(1)
      .item(Item.DIAMOND.count(3), { weight: 1 })
      .item(Item.GOLDEN_APPLE.named("Prize"), { weight: 3 })
      .empty(2), // a chance to roll nothing
  ),
);
```

`dp.lootTable` returns a `LootTableRef` you reference from `/loot … loot <ref>`, a container's
`set_loot`, or a nested loot entry (`pool.lootTable(ref)`) - by handle, never by id string.
Pool entries also take pool-wide and per-entry `func(...)` loot functions.

## Advancements as event handlers

The common use of an [`AdvancementDef`](/api/helix/classes/AdvancementDef) here isn't a
player-facing achievement - it's a **hidden trigger**: no display, one criterion, a reward
function that runs your behaviour and then revokes the advancement to re-arm it. That gives
you an event handler firing once per occurrence, for events selectors can't catch (using an
item, hurting an entity, …).

[`Trigger`](/api/helix/classes/Trigger) builds the criterion from typed concepts -
`Trigger.usingItem(item)` and `Trigger.playerHurtEntity(item)` reuse the item's own predicate
form, so "fired while holding this" matches the exact item you granted:

```ts compile
import {
  Datapack,
  v26_2,
  Selector,
  Item,
  Enchantment,
  AdvancementDef,
  Trigger,
} from "helix";

const dp = new Datapack("wand", v26_2);

const wand = Item.STICK.named("Wand").enchant(Enchantment.KNOCKBACK, 1);

// Register the advancement; its reward points at the function id below.
const wandAdv = dp.advancement(
  "wand/on_use",
  new AdvancementDef()
    .criterion("used", Trigger.usingItem(wand))
    .reward("wand:wand/on_use"),
);

// The reward function: do the effect, then re-arm by revoking the advancement.
const onUse = dp.createFunction("wand/on_use");
onUse.build((ctx) => {
  ctx.tellraw(Selector.self(), "✦ zap ✦");
  ctx.advancement().revokeOnly(Selector.self(), wandAdv);
});
```

`dp.advancement` returns an `Advancement` handle (`wandAdv`), which is exactly what the reward
function revokes to re-arm - the id (`wand:wand/on_use`), the reward target, and the revoke
target are one value, not three strings you keep in sync.

## Going further

Every vanilla trigger is typed through `Trigger.of(id, conditions)`, generated from the game's
schema, so a trigger with no shortcut still checks its condition names and values:

```ts
Trigger.of("bred_animals", { child: { type: EntityType.MULE } });
Trigger.of("fishing_rod_hooked", { rod: Item.FISHING_ROD, entity: { type: EntityType.COD } });
```

Fields renamed between versions (`recipe_id` → `recipes` in 26.3) are written per target
version. `Trigger.raw(id, conditions)` takes a non-vanilla trigger with already-built JSON.

Loot functions and conditions work the same way: `LootFunction.of(id, args)` and
`Predicate.of(id, args)` take any vanilla one, typed from the same schema, and the shortcuts
(`LootFunction.setCount`, `Predicate.weather`, …) are built on them. A function's `condition`
is written as a `conditions` list before 26.3.

```ts
LootFunction.of("set_name", { name: text("Boss Loot"), target: "item_name" });
LootFunction.of("apply_bonus", { enchantment: Enchantment.FORTUNE, formula: "ore_drops" });
Predicate.of("weather_check", { raining: true });
```

`LootFunction.raw(id, fields)` takes a non-vanilla function with already-built JSON. For the check-side counterparts - matching an item, an entity's state, a location -
see [`Predicate`](/guide/concepts/data-resources); for the item definitions both sides share,
[Items & NBT](/guide/concepts/items-and-nbt).

# Supply drop

A function that drops a chest and fills it from one of three loot tiers, picked at random by weight.

| Technique      | Where                                                                                         |
| -------------- | --------------------------------------------------------------------------------------------- |
| Loot tables    | `loot.ts`: three `LootTableDef`s; rare and epic nest the tier below with `lootTable(...)`     |
| Random rolls   | `loot.ts`: `rolls({ min, max })` renders as a uniform number provider for the target version  |
| Weighted pick  | `main.ts`: `asCaller.pick` rolls once and runs one case: 6 : 3 : 1                            |
| Items in loot  | `loot.ts`: named, enchanted items become `set_components` in the table, the same as in `give` |
| Inline effects | `main.ts`: the epic case adds particles and a broadcast alongside the loot                    |

```ts compile
import { Selector, Pos, Block, Particle, text, Color } from "@helix-mc/helix";
import { dp } from "./pack";
import { common, rare, epic } from "./loot";

// Drops a chest above the player and fills it from a random tier: 6 : 3 : 1.
dp.public("drop").build((asCaller) => {
  const spot = Pos.rel(0, 1, 0);
  asCaller.setblock(spot, Block.CHEST);
  asCaller.pick([
    [6, (asCallerCase) => asCallerCase.loot().insertLoot(spot, common)],
    [3, (asCallerCase) => asCallerCase.loot().insertLoot(spot, rare)],
    [
      1,
      (asCallerCase) => {
        asCallerCase.loot().insertLoot(spot, epic);
        asCallerCase.particle(Particle.TOTEM_OF_UNDYING, {
          at: spot,
          spread: [0.5, 1, 0.5],
          count: 40,
        });
        Selector.allPlayers().sendMessage(
          text("An epic supply drop has landed!").color(Color.GOLD).bold(),
        );
      },
    ],
  ]);
});
// @filename: pack.ts
import { Datapack, v26_3 } from "@helix-mc/helix";

export const dp = new Datapack("drops", v26_3);
// @filename: loot.ts
import {
  Item,
  Enchantment,
  LootTableDef,
  LootPool,
  LootFunction,
  text,
  Color,
} from "@helix-mc/helix";
import { dp } from "./pack";

// Three tiers of chest loot; rare and epic roll the tier below too.
export const common = dp.lootTable(
  "tier/common",
  new LootTableDef("chest").pool(
    new LootPool()
      .rolls({ min: 3, max: 5 })
      .item(Item.BREAD.count(4), { weight: 4 })
      .item(Item.ARROW.count(16), { weight: 3 })
      .item(Item.IRON_INGOT, { weight: 2 })
      .empty(2),
  ),
);

export const rare = dp.lootTable(
  "tier/rare",
  new LootTableDef("chest")
    .pool(new LootPool().rolls(2).lootTable(common))
    .pool(
      new LootPool()
        .rolls(1)
        .item(Item.DIAMOND.count(2), { weight: 2 })
        .item(Item.IRON_SWORD, {
          functions: [LootFunction.enchantWithLevels(20)],
        }),
    ),
);

export const epic = dp.lootTable(
  "tier/epic",
  new LootTableDef("chest")
    .pool(new LootPool().rolls(1).lootTable(rare))
    .pool(
      new LootPool()
        .rolls(1)
        .item(
          Item.NETHERITE_SWORD.named(text("Dropbreaker").color(Color.GOLD))
            .enchant(Enchantment.SHARPNESS, 5)
            .lore("Fell from the sky"),
        ),
    ),
);
```

::: tip Try it
Run `/function drops:drop`.
:::

# Predicates

A [`Predicate`](/api/helix/classes/Predicate) is a reusable condition file the game checks
itself, cheaper than a large `nbt={...}` in a selector.

```ts
const sneaking = dp.predicate(
  "sneaking",
  Predicate.entity({ flags: { is_sneaking: true } }),
);
```

| Builder                                           | Checks                  |
| ------------------------------------------------- | ----------------------- |
| `Predicate.entity({...})`                         | entity state and NBT    |
| `Predicate.scores({...})`                         | scores                  |
| `Predicate.holding(item, slot?)`                  | an equipment slot       |
| `Predicate.matchTool(item)`                       | the tool (loot context) |
| `Predicate.blockState` / `.location` / `.weather` | world state             |
| `Predicate.randomChance(p)`                       | a random roll           |
| `.and` / `.or` / `.not`                           | combinations            |
| `Predicate.of(id, args)`                          | any vanilla condition   |

## Make and use one

Use the ref in `Selector.predicate(ref)` or `asCaller.if(predicateCheck(ref), ...)`.
On 1.20.5+, `execute().ifPredicate(p)` and `Detect.predicate(p)` also take a `Predicate`
directly and write it inline, with no file. Selectors can't, so `Selector.predicate` needs a ref.

```ts compile
import {
  Datapack,
  v26_2,
  Selector,
  Predicate,
  Nbt,
  Short,
} from "@helix-mc/helix";

const dp = new Datapack("checks", v26_2);

const focused = dp.predicate(
  "focused",
  Predicate.entity({
    flags: { is_sneaking: true },
    nbt: Nbt({ SleepTimer: Short(0) }),
  }).and(Predicate.scores({ combo: { min: 3 } })),
);

dp.createFunction("reward").build((asCaller) => {
  Selector.allPlayers().predicate(focused).sendMessage("focused bonus!");
});
```

## Check what a player holds

`Predicate.holding` takes the same `Item` you gave, so it always matches it.

```ts compile
import {
  Datapack,
  v26_2,
  Selector,
  Item,
  Enchantment,
  Predicate,
} from "@helix-mc/helix";

const dp = new Datapack("checks", v26_2);
const wand = Item.STICK.named("Wand").enchant(Enchantment.KNOCKBACK, 1);
const holdingWand = dp.predicate("holding_wand", Predicate.holding(wand));

dp.createFunction("cast").build((asCaller) => {
  Selector.allPlayers().predicate(holdingWand).sendMessage("you feel a spark");
});
```

## See also

- [Conditions](./conditions)
- [Data resources](./data-resources)

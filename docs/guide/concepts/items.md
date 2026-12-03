# Items

An [`Item`](/api/helix/type-aliases/Item) is defined once and works in `give`, predicates
and loot tables for every version.

```ts
const excalibur = Item.DIAMOND_SWORD.named("Excalibur").enchant(
  Enchantment.SHARPNESS,
  5,
);
```

| Method                | Sets                                              |
| --------------------- | ------------------------------------------------- |
| `.named(name)`        | `custom_name` (string or styled text)             |
| `.lore(...lines)`     | `lore` lines                                      |
| `.enchant(id, level)` | one enchantment (repeatable)                      |
| `.count(n)`           | stack size                                        |
| `.model(ref)`         | `item_model` (from [`dp.model`](./models))        |
| `.modelData(n)`       | raw `custom_model_data`                           |
| `.set(id, value)`     | any vanilla component, typed from the game schema |

`Item.tag(...)` makes an item tag.

## Give an item

```ts compile
import { Datapack, v26_2, Selector, Item, Enchantment } from "@helix-mc/helix";

const dp = new Datapack("loot", v26_2);

dp.createFunction("grant").build((asCaller) => {
  const excalibur = Item.DIAMOND_SWORD.named({
    text: "Excalibur",
    color: "aqua",
    italic: false,
  })
    .enchant(Enchantment.SHARPNESS, 5)
    .lore("Pulled from the stone");

  Selector.nearest().inventory.give(excalibur);
});
```

## Set any component

```ts
Item.STICK.set("max_damage", 5).set("rarity", "epic");
```

::: warning
A component the target version lacks fails the build.
:::

## Check for an item

Pass the same item to [`Predicate.holding`](./predicates) or
[`Trigger.usingItem`](./player-events), and it matches what you gave.

## See also

- [NBT](./nbt)
- [Loot tables](./loot-tables)
- [Resource-pack models](./models)

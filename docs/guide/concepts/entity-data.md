# Entity data

Each entity has a typed factory (`Tnt`, `Villager`, `Pillager`...) with camelCase fields.
helix picks the vanilla key and suffix, and drops fields the target version doesn't have.

```ts
Tnt({ fuse: 40, blockState: Block.SAND }).render(v1_20_1); // {Fuse:40s}
```

## Summon with data

The factory names the entity, so `asCaller.summon(data, pos)` needs no entity type.

```ts compile
import {
  Datapack,
  v26_2,
  Pos,
  Pillager,
  Item,
  Enchantment,
} from "@helix-mc/helix";

const dp = new Datapack("mobs", v26_2);

dp.createFunction("battery").build((asCaller) => {
  asCaller.summon(
    Pillager({
      persistenceRequired: true,
      tags: ["artillery"],
      equipment: {
        mainhand: Item.CROSSBOW.enchant(Enchantment.QUICK_CHARGE, 3),
        head: Item.IRON_HELMET,
      },
    }),
    Pos.rel(0, 0, 12),
  );
});
```

Fields take value objects: an equipment slot takes an `Item`, `blockState` takes a `Block`.

## Run commands on the new entity

Pass a body as the third argument; it runs as and at the new entity.

```ts
asCaller.summon(
  Interaction({ tags: ["box"] }),
  Pos.rel(0, 1, 0),
  (asSummoned) => asSummoned.say("spawned"),
);
```

## Read and write fields

`sel.data.as(Factory)` names the entity's fields with the same camelCase keys. Each field is
a typed view: helix picks the key for the target version and the number suffix from the
schema, and a misspelt field is a type error.

```ts
const display = Selector.self().data.as(ItemDisplay);
display.transformation.translation.index(1).set(-2.025);
// data modify entity @s transformation.translation[1] set value -2.025f
display.startInterpolation.set(0);
```

Block entities work the same way: `asCaller.block(pos).as(Chest).items`.

Views are what other APIs take wherever they point at NBT:

| API                                        | Does                                                |
| ------------------------------------------ | --------------------------------------------------- |
| `view.set(x)` / `.append(x)` / `.remove()` | `data modify ... set\|append` / `data remove`       |
| `holder.mergeAll(view)`                    | merges a stored compound into the holder            |
| `.ifData(view)` / `.storeResult(view)`     | [execute](./execute) guard and store                |
| `scoreVec.set(view, { scale })`            | reads a list into a [score vector](./score-vectors) |
| `Fixed.read(view)` / `.store(view)`        | reads or writes a [fixed](./fixed) value            |

`view.exists()` is a condition for `asCaller.if(...)`. Raw path strings aren't public: if a
field is missing, add it to the schema.

## Read several values at once

Every entity read saves all of the entity's NBT, even for one number. That takes about 0.3 ms,
even on a marker, and more on a player. To read more than one value, copy the entity once with
`sel.snapshot(storage)` and read the values from the copy, which costs almost nothing.

```ts
const body = Selector.self().snapshot(dp.storage("body"));
// data modify storage <ns>:body entity set from entity @s
const pos = body.pos.get(Unit.MM);
// execute store result score ... run data get storage <ns>:body entity.Pos[0] 1000 (x3)
yaw.set(body.rotation.yaw);
```

The snapshot has the same `pos`, `motion` and `rotation` views as a selector. Only reads work on it:
teleporting or rotating a snapshot throws.

::: tip
A snapshot is a copy taken at one moment. Take a new one after the entity moves, and give each
entity its own storage when you read two of them in turn.
:::

`helix report` warns `repeated-nbt-read` when tick code reads one entity twice with nothing in
between that could change it.

## Missing fields or entities

A missing field belongs in `helix/scripts/gen-entity-nbt.mjs`. For an unmodelled entity use
[`defineEntityNbt`](/api/helix/functions/defineEntityNbt).

## See also

- [NBT](./nbt)
- [Helpers](./helpers)

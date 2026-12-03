# Entity data

Each entity has a typed factory (`Tnt`, `Villager`, `Pillager`...) with camelCase fields.
helix picks the vanilla key and suffix, and drops fields the target version doesn't have.

```ts
Tnt({ fuse: 40, blockState: Block.SAND }).render(v1_20_1); // {Fuse:40s}
```

## Summon with data

The factory names the entity, so `ctx.summon(data, pos)` needs no entity type.

```ts compile
import { Datapack, v26_2, Pos, Pillager, Item, Enchantment } from "@helix-mc/helix";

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
asCaller.summon(Interaction({ tags: ["box"] }), Pos.rel(0, 1, 0), (asSummoned) =>
  asSummoned.say("spawned"),
);
```

## Missing fields or entities

A missing field belongs in `helix/scripts/gen-entity-nbt.mjs`. For an unmodelled entity use
[`defineEntityNbt`](/api/helix/functions/defineEntityNbt).

## See also

- [NBT](./nbt)
- [Helpers](./helpers)

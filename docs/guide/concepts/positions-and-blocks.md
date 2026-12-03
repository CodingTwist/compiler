# Positions & blocks

A [`Pos`](/api/helix/type-aliases/Pos) is a coordinate and a
[`Block`](/api/helix/type-aliases/Block) is a block id with optional state and data. Pass
them to any command that takes one.

| Position             | Renders  |
| -------------------- | -------- |
| `Pos(10, 4, 5)`      | `10 4 5` |
| `Pos.rel(0, 1, 0)`   | `~ ~1 ~` |
| `Pos.local(0, 0, 2)` | `^ ^ ^2` |
| `Pos.here()`         | `~ ~ ~`  |

| Block                          | Renders                           |
| ------------------------------ | --------------------------------- |
| `Block.FURNACE.state({ ... })` | `minecraft:furnace[facing=north]` |
| `Block.CHEST.data(nbt)`        | `minecraft:chest{...}`            |
| `Block.tag(BLOCK_TAGS.LOGS)`   | `#minecraft:logs`                 |

## Place blocks

`.offset(dx, dy, dz)` shifts a position; `.center()` adds 0.5 on each axis.

```ts compile
import { Datapack, v26_2, Pos, Block } from "@helix-mc/helix";

const dp = new Datapack("world", v26_2);

dp.createFunction("place").build((asCaller) => {
  asCaller.setblock(Pos(0, 64, 0), Block.STONE);
  asCaller.setblock(Pos.rel(0, 1, 0), Block.GLOWSTONE);
  asCaller.setblock(Pos(0, 64, 0).offset(0, 2, 0), Block.DIAMOND_BLOCK);
});
```

## Fill an area

`asCaller.fill(from, to, block)` fills solid; `asCaller.fill().<mode>(...)` picks a mode.

```ts compile
import {
  Datapack,
  v26_2,
  Pos,
  Block,
  BLOCK_TAGS,
  Furnace,
  text,
} from "@helix-mc/helix";

const dp = new Datapack("world", v26_2);

dp.createFunction("build_room").build((asCaller) => {
  asCaller.fill().hollow(Pos(0, 64, 0), Pos(6, 68, 6), Block.STONE_BRICKS);
  asCaller.setblock(
    Pos(3, 65, 0),
    Block.FURNACE.state({ facing: "north" }).data(
      Furnace({ customName: text("Forge") }),
    ),
  );
  asCaller
    .fill()
    .replace(
      Pos(1, 65, 1),
      Pos(5, 67, 5),
      Block.TORCH,
      Block.tag(BLOCK_TAGS.AIR),
    );
});
```

::: tip
Use `BLOCK_TAGS` constants, not `"#minecraft:..."` strings.
:::

## See also

- [Execute chains](/guide/concepts/execute): `.positioned`, `.ifBlock`
- [Items](/guide/concepts/items)

# Loops

`ctx.repeat` runs a body a fixed number of times; `ctx.while` runs it while a condition
holds.

```ts
ctx.repeat(3, (c, i) => c.tellraw(Selector.allPlayers(), [i]));
```

| Loop                                   | Runs                                   |
| -------------------------------------- | -------------------------------------- |
| `ctx.repeat(n, (ctx, i) => …)`         | `n` times, `i` from 0                  |
| `ctx.while(cond, body, { advance? })`  | while `cond` holds; `.else` after      |
| `list.forEach((ctx, el) => …)`         | once per element of a storage list     |

::: warning
Loops need `return run` (1.20.2+). Each is a recursive function, so
`maxCommandChainLength` caps passes per tick.
:::

## Step a ray

`advance` moves the context each pass. `.else` runs where the loop stopped.

```ts compile
import { Datapack, v26_2, Detect, Pos, Block, BLOCK_TAGS } from "helix";

const dp = new Datapack("flow", v26_2);

dp.createFunction("look").build((ctx) => {
  ctx
    .while(Detect.block(Pos.here(), Block.tag(BLOCK_TAGS.AIR)), () => {}, {
      advance: (e) => e.positioned(Pos.local(0, 0, 0.5)),
    })
    .else((c) => c.say("hit"));
});
```

## Loop over a storage list

`forEach` walks a copy, so the body can change the list.

```ts
const game = StorageData<{ players: { name: string; hp: number }[] }>(dp.storage("game"));
game.players.forEach((c, p) => c.if(p.hp.missing(), () => p.hp.set(20)));
```

## See also

- [Conditions](./conditions)
- [Random & delays](./random-and-delays)

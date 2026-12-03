# Loops

`asCaller.repeat` runs a body a fixed number of times; `asCaller.while` runs it while a condition
holds.

```ts
asCaller.repeat(3, (_asCallerLoop, i) =>
  Selector.allPlayers().sendMessage([i]),
);
```

| Loop                                             | Runs                                                    |
| ------------------------------------------------ | ------------------------------------------------------- |
| `asCaller.repeat(n, (asCaller, i) => ...)`       | `n` times, `i` from 0                                   |
| `asCaller.repeat(n, body, { unroll: true })`     | `n` copies in place, `i` a number                       |
| `asCaller.while(cond, body, { advance?, max? })` | while `cond` holds, at most `max` passes; `.else` after |
| `list.forEach((asCaller, el) => ...)`            | once per element of a storage list                      |

::: warning
A loop that stays a loop needs `return run` (1.20.2+), and `maxCommandChainLength` caps its
passes per tick. Unrolled loops need neither.
:::

## When helix unrolls

helix writes a loop out in place when the pass count is fixed and the copies fit in 64 lines:

| Loop                                      | Unrolled to                                                          |
| ----------------------------------------- | -------------------------------------------------------------------- |
| `asCaller.repeat(3, body)`                | the body 3 times, `i` set before each copy only if the body reads it |
| `asCaller.repeat(20, longBody)`           | 20 calls to the body's function                                      |
| `asCaller.while(cond, body, { max: 10 })` | 10 `execute if <cond> run ...` copies, no counter                    |

It stays a loop when `n` is a score, the body has a `return`, or a `while` has `advance`,
`.else` or an `or()` condition. A `while` with no `.else` is one function that calls itself:
the body, then `execute <advance> if <cond> run return run function <self>`. Turn unrolling off
with `optimize: { unroll: false }`.

## Unroll with a compile-time `i`

`{ unroll: true }` always writes the body out `n` times, and makes `i` a plain number, so it can go
into text, positions or paths.

```ts compile
import { Datapack, v26_2, Selector } from "@helix-mc/helix";

const dp = new Datapack("flow", v26_2);

dp.createFunction("count").build((asCaller) => {
  asCaller.repeat(
    3,
    (_asCallerLoop, i) => Selector.allPlayers().sendMessage([`pass ${i}`]),
    {
      unroll: true,
    },
  );
});
```

::: tip
`n` must be a number, not a score. A `return` in the body ends the whole function, not the loop.
:::

## Step a ray

`advance` moves the context each pass. `.else` runs where the loop stopped.

```ts compile
import {
  Datapack,
  v26_2,
  Detect,
  Pos,
  Block,
  BLOCK_TAGS,
} from "@helix-mc/helix";

const dp = new Datapack("flow", v26_2);

dp.createFunction("look").build((asCaller) => {
  asCaller
    .while(Detect.block(Pos.here(), Block.tag(BLOCK_TAGS.AIR)), () => {}, {
      advance: (e) => e.positioned(Pos.local(0, 0, 0.5)),
    })
    .else((asCallerElse) => asCallerElse.say("hit"));
});
```

## Cap a loop

`max` stops after that many passes. With no `advance` or `.else`, a small cap unrolls.

```ts compile
import { Datapack, v26_2 } from "@helix-mc/helix";

const dp = new Datapack("flow", v26_2);
const applied = dp.objective("solver").score("#applied");

dp.createFunction("solve").build((asCaller) => {
  applied.set(1);
  asCaller.while(applied.equal(1), () => applied.set(0), { max: 4 });
});
```

::: tip
`helix report` flags a function that calls itself behind an `if` as `hand-rolled-loop`: write it
as `asCaller.while` or `asCaller.repeat` so helix can pick the cheapest form.
:::

## Loop over a storage list

`forEach` walks a copy, so the body can change the list.

```ts
const game = StorageData<{ players: { name: string; hp: number }[] }>(
  dp.storage("game"),
);
game.players.forEach((asCaller, player) =>
  asCaller.if(player.hp.missing(), () => player.hp.set(20)),
);
```

## See also

- [Conditions](./conditions)
- [Random & delays](./random-and-delays)

# Random & delays

`ctx.pick` runs one of several bodies at random; `ctx.wait` and `dp.after` run a body
later.

```ts
asCaller.pick([
  [3, (asCaller) => asCaller.say("common")],
  [1, (asCaller) => asCaller.say("rare")],
]);
```

| Call                         | Does                                         |
| ---------------------------- | -------------------------------------------- |
| `ctx.pick([[w, body], ...])` | runs one body, chance proportional to `w`    |
| `ctx.wait(time, body)`       | runs `body` later, as and at the same entity |
| `dp.after(ctx, time, body)`  | runs `body` later, as the server             |

## Delay per entity

Each entity waits on its own timer.

```ts
asCaller.wait(Time.seconds(2), (asCallerLater) => asCallerLater.particle(Particle.FLAME, Pos.here()));
```

::: warning
Locals don't carry across a wait, and an entity that's gone by then never runs it.
:::

## See also

- [Loops](./loops)
- [Math and `/compute`](./math-and-compute): random values inside a formula

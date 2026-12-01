# Objectives

An [`Objective`](/api/helix/classes/Objective) is a scoreboard objective. `dp.objective(name)`
returns the same object every time, so modules can share one.

```ts
const game = dp.objective("game"); // dummy
const home = dp.objective("home", "trigger");
```

| Kind                        | Changed by                            |
| --------------------------- | ------------------------------------- |
| `"dummy"` (default)         | your commands only                    |
| `"trigger"`                 | the player, via `/trigger`            |
| `` `minecraft.${string}` `` | a vanilla statistic                   |

Redeclaring a name with a different kind throws.

## Read and write scores

`obj.score(holder)` takes a [`Selector`](/guide/concepts/selectors) or a
[`ScoreTarget`](/api/helix/classes/ScoreTargetValue) fake player like `#round` (use `#` to
hide it from the sidebar).

```ts compile
import { Datapack, v26_2, ScoreTarget, Selector } from "helix";

const dp = new Datapack("game", v26_2);
const game = dp.objective("game");

dp.createFunction("load").build(() => {
  game.score(ScoreTarget("#round")).set(0);
});

dp.createFunction("tick").build(() => {
  game.score(Selector.allPlayers()).add(1);
});
```

::: tip
`dp.objective` creates it at load. A `new Objective(...)` isn't registered; call
`obj.init()` in a load function.
:::

## Let players set a score

Enable a trigger objective per player, read it next tick, then enable it again.

```ts compile
import { Datapack, v26_2, Selector } from "helix";

const dp = new Datapack("menu", v26_2);
const home = dp.objective("home", "trigger");

dp.createFunction("setup").build(() => {
  home.score(Selector.allPlayers()).enable();
});

dp.createFunction("poll").build((ctx) => {
  ctx.if(home.score(Selector.self()).greaterThan(0), (c) => {
    c.tellraw(Selector.self(), "teleporting home...");
  });
});
```

## Detect right-clicks

An objective on [`usedStatCriteria(item)`](/api/helix/functions/usedStatCriteria) counts
uses of that item. Reset it each tick; `>= 1` means it was used.

::: tip
For player events, an [advancement trigger](/guide/concepts/player-events) costs
nothing when idle.
:::

## See also

- [Scores](/guide/concepts/scores)
- [Score vectors](/guide/concepts/score-vectors)
- [Fixed-point numbers](/guide/concepts/fixed)

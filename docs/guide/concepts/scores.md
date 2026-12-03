# Scores

A [`Score`](/api/helix/classes/Score) is one scoreboard cell: an objective plus a holder.

```ts
const game = dp.objective("game");
const total = game.score(ScoreTarget("total"));
```

| Method                                                                        | Emits                                     |
| ----------------------------------------------------------------------------- | ----------------------------------------- |
| `.set(n)` `.add(n)` `.remove(n)` `.reset()`                                   | `scoreboard players set/add/remove ... n` |
| `.assign` `.plus` `.minus` `.times` `.divide` `.modulo` `.min` `.max` `.swap` | `scoreboard players operation ...`        |
| `.equal` `.greaterThan` `.lessThan`                                           | nothing; returns a condition              |

## Change a score

Use `add`/`set` with a number and `plus`/`times`/... with another score. Calls emit into the
callback you're inside, so there's no `ctx` to pass.

```ts compile
import { Datapack, v26_2, ScoreTarget } from "@helix-mc/helix";

const dp = new Datapack("scores", v26_2);
const game = dp.objective("game");

const tick = dp.createFunction("tick");
tick.build((asServer) => {
  const score = game.score(ScoreTarget("score"));
  const bonus = game.score(ScoreTarget("bonus"));

  score.add(1);
  score.plus(bonus);
});
```

::: tip
Operation verbs chain (`acc.times(k).plus(delta)`), one command each. For a formula with
nested terms, use [`` math`...` ``](/guide/concepts/math-and-compute).
:::

## Branch on a score

Comparisons return a condition for [`asCaller.if`](/guide/concepts/conditions). They take a
number or another score.

```ts compile
import { Datapack, v26_2, ScoreTarget } from "@helix-mc/helix";

const dp = new Datapack("scores", v26_2);
const game = dp.objective("game");

const tick = dp.createFunction("tick");
tick.build((asServer) => {
  const score = game.score(ScoreTarget("score"));
  asServer.if(score.greaterThan(100), () => {
    score.set(0);
  });
});
```

## Store a condition, a count or a command's result

```ts compile
import {
  Datapack,
  v26_2,
  Detect,
  Selector,
  ScoreTarget,
} from "@helix-mc/helix";

const dp = new Datapack("gameplay", v26_2);
const game = dp.objective("game");

dp.createFunction("poll").build(() => {
  const players = Selector.allPlayers().tag("in_game");
  game.score(ScoreTarget("#any")).set(Detect.entity(players));
  game.score(ScoreTarget("#count")).setCount(Detect.entity(players));
  game
    .score(ScoreTarget("#time"))
    .setResult((asStoring) => asStoring.time().queryGametime());
});
```

| Verb                     | Stores                                                   |
| ------------------------ | -------------------------------------------------------- |
| `score.set(condition)`   | 1 when the condition holds, else 0                       |
| `score.setCount(check)`  | how many entities or items an entity/items check matches |
| `score.setResult(body)`  | the result of the command `body` runs                    |
| `score.setSuccess(body)` | 1 if that command succeeds, else 0                       |
| `view.setResult(body)`   | a command's result, into NBT                             |

To write a score into NBT, use `view.set(score)`; to put it on a boss bar, `Bossbar(id).value.set(score)`.

## See also

- [Math and `/compute`](/guide/concepts/math-and-compute): whole formulas
- [Score vectors](/guide/concepts/score-vectors): three scores as one vector
- [Fixed-point numbers](/guide/concepts/fixed): fractions on top of a score
- [Conditions](/guide/concepts/conditions)

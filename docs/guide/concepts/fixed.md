# Fixed-point numbers

[`Fixed`](/api/helix/classes/Fixed) stores a fraction in a score as `value × scale` and
keeps the scale right through multiply and divide.

```ts
const x = new Fixed(work.score(ScoreTarget("x")), 1000); // three decimal places
```

| Method                      | Does                                   | Scale      |
| --------------------------- | -------------------------------------- | ---------- |
| `.assign` / `.add` / `.sub` | copy / `+=` / `-=` at the same scale   | unchanged  |
| `.mul(other)`               | fixed-point multiply                   | rebalanced |
| `.divide(divisor)`          | divide without losing the fraction     | rebalanced |
| `.gain(k)` / `.reduce(k)`   | multiply / divide by a plain number    | unchanged  |
| `.negate()`                 | `*= -1`                                | unchanged  |
| `.clamp(lo, hi)`            | clamp into `[lo, hi]`                  | unchanged  |

## Divide without losing precision

`.divide` multiplies by the scale first, so a small value over a large one doesn't floor
to zero.

```ts compile
import { Datapack, v26_2, ScoreTarget, Fixed } from "helix";

const dp = new Datapack("physics", v26_2);
const work = dp.objective("work");
const scaleScore = work.score(ScoreTarget("#scale"));

dp.createFunction("setup").build(() => {
  scaleScore.set(1000);
});

dp.createFunction("tick").build(() => {
  const dist = new Fixed(work.score(ScoreTarget("dist")), 1000, scaleScore);
  const time = new Fixed(work.score(ScoreTarget("time")), 1000, scaleScore);

  dist.divide(time);
});
```

::: tip
The third argument is a score holding the scale, set once at load. It saves one command
per `mul`/`divide` below 26.3; it's optional.
:::

## Fixed or float math?

26.3+ float ops in [`math`](/guide/concepts/math-and-compute) only keep decimals inside
one formula; the result still truncates into a score. Use `Fixed` for fractions you store
between ticks.

## See also

- [Scores](/guide/concepts/scores)
- [Score vectors](/guide/concepts/score-vectors)
- [Math and `/compute`](/guide/concepts/math-and-compute)

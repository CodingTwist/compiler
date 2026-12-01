# Fixed-point numbers

A scaled score stores a fraction as an integer: `.scaled(Unit.MM)` keeps three decimal
places, and you read and write it in real units.

```ts
const speed = work.score(ScoreTarget("speed")).scaled(Unit.MM); // millimetres: 1000 per block
speed.set(0.5); // stored as 500
```

| `Unit`                                                    | Per real unit      | For                 |
| --------------------------------------------------------- | ------------------ | ------------------- |
| `DM` / `CM` / `MM`                                        | 10 / 100 / 1000    | lengths, per block  |
| `THOUSANDTHS` / `TEN_THOUSANDTHS` / `HUNDRED_THOUSANDTHS` | 1000 / 10^4 / 10^5 | values with no unit |

Any other number works too, e.g. `.scaled(100)`.

| Write                           | Does                                          |
| ------------------------------- | --------------------------------------------- |
| `speed.set(1.25)` / `.add(0.5)` | set / add a real value                        |
| ``math`${a} / ${b}`.into(out)`` | any formula in real units, rounded into `out` |
| ``math`${v} * 0.98`.into(v)``   | literals are real values too                  |
| `speed.atLeast(2)`              | compare against real values                   |

## Divide without losing precision

Scales are converted for you, so a small value over a large one doesn't floor to zero.

```ts compile
import { Datapack, v26_3, ScoreTarget, Unit, math } from "@helix-mc/helix";

const dp = new Datapack("physics", v26_3);
const work = dp.objective("work");
const dist = work.score(ScoreTarget("dist")).scaled(Unit.MM);
const time = work.score(ScoreTarget("time")).scaled(Unit.MM);
const speed = work.score(ScoreTarget("speed")).scaled(Unit.MM);

dp.createFunction("tick").build(() => {
  math`${dist} / ${time}`.into(speed);
});
```

::: tip
Same-scale `+ - min max abs` stays scoreboard maths. Anything else runs through
`/compute`, so it needs 26.3.
:::

## Below 26.3: `Fixed`

[`Fixed`](/api/helix/classes/Fixed) does the same job with scoreboard operations only.

```ts
const dist = new Fixed(work.score(ScoreTarget("dist")), 1000);
dist.divide(time); // multiplies by the scale first
```

| Method                      | Does                                  |
| --------------------------- | ------------------------------------- |
| `.assign` / `.add` / `.sub` | copy / `+=` / `-=` at the same scale  |
| `.mul(other)` / `.divide()` | multiply / divide, scale kept         |
| `.gain(k)` / `.reduce(k)`   | multiply / divide by a unitless score |
| `.negate()` / `.clamp()`    | `*= -1` / clamp into `[lo, hi]`       |

Pass a third argument, a score set to the scale at load, to save one command per
`mul`/`divide`.

## See also

- [Scores](/guide/concepts/scores)
- [Score vectors](/guide/concepts/score-vectors)
- [Math and `/compute`](/guide/concepts/math-and-compute)

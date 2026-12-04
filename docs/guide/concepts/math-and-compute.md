# Math and `/compute`

`` math`...` `` writes a formula over scores and compiles it to one `/compute` on 26.3+, or a
chain of scoreboard operations below that.

```ts
math`-${dot} + min((${distSq} - ${ropeLenSq}) / ${DIV}, ${MAX})`.into(coef);
```

`${}` holes take a `Score`, `ScoreVec3`, number, another `math` expression, or a
`ContextInt`/`ContextFloat` value. `.into(dest)` emits it.

| Ops                                                                         | Versions |
| --------------------------------------------------------------------------- | -------- |
| `+ - * / %`, unary `-`, `min` `max` `abs` `dot`/`·` `len2` `vec`            | all      |
| `sqrt` `sin` `cos` `pow` `avg` `round` `floor` `ceil` `len`, `0.5` literals | 26.3+    |
| `ContextInt`/`ContextFloat` holes (`uniform`, `storage`, `conditional`...)  | 26.3+    |

Using a 26.3+ op on an older target fails the build, naming the op and version.

## Write a formula

```ts compile
import { Datapack, v26_2, ScoreTarget, math } from "@helix-mc/helix";

const dp = new Datapack("pythagoras-demo", v26_2);
const stats = dp.objective("stats");

const tick = dp.createFunction("tick");
tick.build((asServer) => {
  const a = stats.score(ScoreTarget("a"));
  const b = stats.score(ScoreTarget("b"));

  math`${a} * ${a} + ${b} * ${b}`.into(stats.score(ScoreTarget("hyp_sq")));
});
```

::: warning
Integer `/` floors toward -infinity and `%` is floor-modulo, like the scoreboard. In a float
formula `%` truncates instead, so `-5 % 2` is `-1`.
:::

## Get decimals

Float ops and fractional literals make the formula float. It truncates once, when it lands
in the score, so scale inside the formula to keep decimals.

```ts compile
import { Datapack, v26_3, ScoreTarget, ScoreVec3, math } from "@helix-mc/helix";

const dp = new Datapack("sqrt-demo", v26_3);
const phys = dp.objective("phys");
const cell = (name) => phys.score(ScoreTarget(name));

const tick = dp.createFunction("tick");
tick.build((asServer) => {
  const vel = new ScoreVec3(cell("vx"), cell("vy"), cell("vz"));

  math`round(len(${vel}))`.into(cell("speed"));
  math`len(${vel}) * 100`.into(cell("speed_centi")); // two decimal places
});
```

::: tip
`${a} / 2` floors; `${a} / 2.0` divides for real. `len(a, b)` takes scalar legs too.
:::

## Work with vectors

`ScoreVec3` holes apply per axis. `dot`/`·` and `len2` give a scalar; `vec(x, y, z)` builds
a vector.

```ts compile
import { Datapack, v26_2, ScoreTarget, ScoreVec3, math } from "@helix-mc/helix";

const dp = new Datapack("math-vec-demo", v26_2);
const phys = dp.objective("phys");
const cell = (name) => phys.score(ScoreTarget(name));

const tick = dp.createFunction("tick");
tick.build((asServer) => {
  const vel = new ScoreVec3(cell("vx"), cell("vy"), cell("vz"));
  const gravity = cell("gravity");

  math`vec(${vel.x}, ${vel.y} + ${gravity}, ${vel.z})`.into(vel);
  math`len2(${vel})`.into(cell("speedSq"));
});
```

## Work with long lists

`math.sum`, `math.max`, `math.min` and `math.dot` take a list of any length and build one flat
formula, so a 128-term dot product is one `/compute`.

```ts
math.dot(inputs, weights).into(out); // weights can be plain numbers
math.max(scores).into(best);
```

## Use random, storage or conditional values

`ContextInt` and `ContextFloat` build values a formula can't spell. Drop them in as holes;
it's still one command.

```ts compile
import {
  Datapack,
  v26_3,
  ScoreTarget,
  Selector,
  ContextFloat,
  math,
} from "@helix-mc/helix";

const dp = new Datapack("ballistics-demo", v26_3);
const shot = dp.objective("shot");

const tick = dp.createFunction("tick");
tick.build((asServer) => {
  const t = shot.score(Selector.self());
  const spread = ContextFloat.uniform(-0.01, 0.01);

  math`(0.5 * 0.05 * pow(${t}, 2) + ${spread}) * 1000`.into(
    shot.score(ScoreTarget("drop")),
  );
});
```

## Write into entity or block data

`.into()` only takes scores. For other targets, pass `.provider` (int) or `.floatProvider`
(float) to `asCaller.compute()`.

```ts compile
import {
  Datapack,
  v26_3,
  ScoreTarget,
  ScoreVec3,
  Selector,
  math,
} from "@helix-mc/helix";

const dp = new Datapack("compute-dest-demo", v26_3);
const phys = dp.objective("phys");
const cell = (name) => phys.score(ScoreTarget(name));

const tick = dp.createFunction("tick");
tick.build((asServer) => {
  const vel = new ScoreVec3(cell("vx"), cell("vy"), cell("vz"));
  asServer
    .compute()
    .entityFloat(Selector.self(), math`len(${vel}) * 0.05`.floatProvider);
});
```

| `asCaller.compute()`                                  | Writes to               |
| ----------------------------------------------------- | ----------------------- |
| `defaultFloat(p, scale?)` / `defaultInteger(p)`       | the context's objective |
| `entityFloat(t, p, scale?)` / `entityInteger(t, p)`   | entity data             |
| `blockFloat(pos, p, scale?)` / `blockInteger(pos, p)` | block data              |

`asCaller.compute()` is 26.3+ only, and both provider getters are scalar-only.

## See also

- [Scores](/guide/concepts/scores)
- [Score vectors](/guide/concepts/score-vectors)
- [Fixed-point numbers](/guide/concepts/fixed)

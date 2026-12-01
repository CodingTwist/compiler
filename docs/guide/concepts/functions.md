# Functions & macros

`dp.fn` defines a function that takes and returns scores; `dp.macro` takes values that a
score can't hold.

```ts
const clamp = dp.fn("clamp", (_ctx, v, hi) => v.min(hi));
ctx.invoke(clamp, [hp, 20], hp);
```

| Call                                      | Does                                           |
| ----------------------------------------- | ---------------------------------------------- |
| `dp.fn(name, (ctx, ...params) => result)` | function with score parameters and result      |
| `dp.macro(name, (ctx, args) => ...)`        | macro function with typed arguments            |
| `ctx.invoke(fn, args, into?)`             | calls it; stores the result in `into`          |
| `dp.createFunction(name).build(...)`        | a plain function with no parameters            |

## Return a score

The argument count is checked at build time.

```ts compile
import { Datapack, v26_2, Selector } from "helix";

const dp = new Datapack("flow", v26_2);
const hp = dp.objective("hp").score(Selector.self());

const clamp = dp.fn("clamp", (_ctx, v, hi) => v.min(hi));
dp.createFunction("heal").build((ctx) => {
  hp.add(5);
  ctx.invoke(clamp, [hp, 20], hp);
});
```

## Use a value as a coordinate

Macro args are checked against the body's type. Constants pass inline; scores go through
storage.

```ts
const mark = dp.macro("mark", (ctx, a: { dist: number }) => {
  ctx.setblock(Pos.local(0, 0, a.dist), Block.GLOWSTONE); // $setblock ^ ^ ^$(dist) ...
});
ctx.invoke(mark, { dist: range });
```

::: tip
Macro lines are re-parsed on every call. Prefer `dp.fn` where scores will do.
:::

## See also

- [Locals](./locals)
- [Conditions](./conditions)

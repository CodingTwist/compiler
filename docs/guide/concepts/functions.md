# Functions & macros

`dp.fn` defines a function that takes and returns scores; `dp.macro` takes values that a
score can't hold.

```ts
const clamp = dp.fn("clamp", (_asCaller, value, max) => value.min(max));
asCaller.invoke(clamp, [hp, 20], hp);
```

| Call                                           | Does                                      |
| ---------------------------------------------- | ----------------------------------------- |
| `dp.fn(name, (asCaller, ...params) => result)` | function with score parameters and result |
| `dp.macro(name, (asCaller, args) => ...)`      | macro function with typed arguments       |
| `asCaller.invoke(fn, args, into?)`             | calls it; stores the result in `into`     |
| `dp.createFunction(name).build(...)`           | a plain function with no parameters       |

## Return a score

The argument count is checked at build time.

```ts compile
import { Datapack, v26_2, Selector } from "@helix-mc/helix";

const dp = new Datapack("flow", v26_2);
const hp = dp.objective("hp").score(Selector.self());

const clamp = dp.fn("clamp", (_asCaller, value, max) => value.min(max));
dp.createFunction("heal").build((asCaller) => {
  hp.add(5);
  asCaller.invoke(clamp, [hp, 20], hp);
});
```

## Use a value as a coordinate

Macro args are checked against the body's type. Constants pass inline; scores go through
storage.

```ts
const mark = dp.macro("mark", (asMacro, args: { dist: number }) => {
  asMacro.setblock(Pos.local(0, 0, args.dist), Block.GLOWSTONE); // $setblock ^ ^ ^$(dist) ...
});
asCaller.invoke(mark, { dist: range });
```

::: tip
Macro lines are re-parsed on every call. Prefer `dp.fn` where scores will do.
:::

## See also

- [Locals](./locals)
- [Conditions](./conditions)

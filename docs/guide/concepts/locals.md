# Locals

`asCaller.let(init?)` returns a scratch [`Score`](./scores) for the current function, so you
never pick holder names.

```ts
const distSq = asCaller.let(math`${x} * ${x} + ${z} * ${z}`);
```

`init` can be a number, a score or a `` math`...` `` expression.

## Use a local

```ts compile
import { Datapack, v26_2, Selector, math } from "@helix-mc/helix";

const dp = new Datapack("flow", v26_2);
const x = dp.objective("x").score(Selector.self());
const z = dp.objective("z").score(Selector.self());

dp.createFunction("tick").build((asServer) => {
  const distSq = asServer.let(math`${x} * ${x} + ${z} * ${z}`);
  asServer.if(distSq.lessThan(100), (asServerIf) => asServerIf.say("close"));
});
```

::: warning
A recursive call reuses the caller's locals, and locals don't carry across
[`asCaller.wait`](./random-and-delays).
:::

## Pass a value into a summon

A local is a fake player, so it stays readable inside a body that runs as another entity.

```ts
const me = asCaller.let(owner.score(asCaller.self));
asCaller.summon(Interaction({}), Pos.here(), (asSummoned) =>
  owner.score(asSummoned.self).assign(me),
);
```

## See also

- [Scores](./scores)
- [Functions & macros](./functions)

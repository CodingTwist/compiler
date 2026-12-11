# Best practices

Pack code reads as game logic; helix picks the commands.

```ts
const hand = Selector.self().slot(Slot.MAINHAND);
asPlayer.if(hand.has(Item.CROSSBOW), (asPlayerArmed) =>
  asPlayerArmed.say("armed"),
);
```

| Do                                                       | Instead of                                       |
| -------------------------------------------------------- | ------------------------------------------------ |
| `asCaller.if(cond, body).elif(...).else(...)`            | a raw `execute if ... run` chain for a condition |
| `asCaller.if(...).else(...)` or `asCaller.cases(...)`    | `returnRun` standing in for if/else              |
| `sel.slot(slot).has(item)`, `slot.replace(otherSlot)`    | `whenItems`, `ifItems` chains                    |
| `and(a, b)` `or(a, b)` `not(a)`                          | nested `execute` clauses                         |
| `Item.DIAMOND`, `Item.tag(ITEM_TAGS.PLANKS)`, `Item.ANY` | id strings like `"minecraft:diamond"`            |
| `Block.tag(BLOCK_TAGS.AIR)`                              | `"#minecraft:air"`                               |
| `Gamemode.SURVIVAL`, `Color.GOLD`                        | bare strings                                     |
| an inline `ItemModifier`                                 | an item modifier registered and used once        |
| a [`Trigger`](./concepts/player-events) advancement      | a tick poll for something a player does          |

`Item.of(id)` is for modded items or ids read from data only.

## What plumbing is

Plumbing is code that spells out the commands instead of saying what happens in the game.
Both lines below emit `execute if score @s hp matches ..4 run say low`:

```ts
// Plumbing: you write the execute chain.
asPlayer
  .execute()
  .ifScoreMatches(hp, Range.atMost(4))
  .run((asPlayerLow) => asPlayerLow.say("low"));

// Game logic: you write the rule, helix writes the chain.
asPlayer.if(hp.atMost(4), (asPlayerLow) => asPlayerLow.say("low"));
```

Prefer game logic. It reads like the rule it implements, it takes `.elif`/`.else` and
`and`/`or`/`not`, and helix can pick a cheaper form for it as the compiler improves. A
plumbing chain is emitted exactly as written.

`helix report` warns `plumbing` on the author line that makes one of these calls:

| Call                                        | Use instead                                             |
| ------------------------------------------- | ------------------------------------------------------- |
| `execute()` with one condition, then `.run` | `asCaller.if(cond, body)`                               |
| `.returnRun(body)`                          | `.if(...).elif(...).else(...)` or `asCaller.cases(...)` |
| `whenItems`, `ifItems`, `unlessItems`       | `sel.slot(slot).has(item)` or `.lacks(item)`            |
| `ifItemsBlock`, `unlessItemsBlock`          | `pos.slot(slot).has(item)` or `.lacks(item)`            |

These are plumbing too, though the report doesn't catch them yet:

- copying storage by hand instead of an [`ItemData`](/api/helix/functions/ItemData) or data view
- a score round trip to change an NBT value
- an `ItemModifier` registered with `dp` and used once: pass it inline

::: tip
Raw chains are fine where they are the point: a ported datapack, `store` maths into NBT,
or an early exit. Mark those with [`allow`](#silence-a-deliberate-warning).
:::

If the verb you need doesn't exist, add it to helix rather than writing the chain.

## Before and after

Each pair emits the same commands unless noted. The second reads as game logic and has no
[plumbing](#what-plumbing-is).

### A condition

::: danger Avoid

```ts
asPlayer
  .execute()
  .ifScoreMatches(hp, Range.atMost(4))
  .run((asPlayerLow) => asPlayerLow.say("low"));
```

:::

::: tip Prefer

```ts
asPlayer.if(hp.atMost(4), (asPlayerLow) => asPlayerLow.say("low"));
```

:::

### If/else

::: danger Avoid

```ts
asPlayer
  .execute()
  .ifScoreMatches(hp, Range.atMost(4))
  .returnRun((asPlayerLow) => asPlayerLow.say("low"));
asPlayer.say("ok");
```

:::

::: tip Prefer

```ts
asPlayer
  .if(hp.atMost(4), (asPlayerLow) => asPlayerLow.say("low"))
  .else((asPlayerOk) => asPlayerOk.say("ok"));
```

:::

### Several conditions

::: danger Avoid

```ts
asPlayer
  .execute()
  .ifScoreMatches(hp, Range.atMost(4))
  .unlessEntity(nearbyPlayers)
  .run((asPlayerAlone) => asPlayerAlone.say("fleeing"));
```

:::

::: tip Prefer

```ts
asPlayer.if(
  and(hp.atMost(4), not(Detect.entity(nearbyPlayers))),
  (asPlayerAlone) => asPlayerAlone.say("fleeing"),
);
```

:::

### An item in a slot

::: danger Avoid

```ts
asPlayer.whenItems(Selector.self(), Slot.MAINHAND, Item.BOW, (asPlayerBow) =>
  asPlayerBow.say("bow"),
);
```

:::

::: tip Prefer

```ts
const hand = Selector.self().slot(Slot.MAINHAND);
asPlayer.if(hand.has(Item.BOW), (asPlayerBow) => asPlayerBow.say("bow"));
```

:::

### Ids and enums

::: danger Avoid

```ts
Selector.self().inventory.give(Item.of("minecraft:diamond"));
Selector.self().gamemode.set("creative");
```

:::

::: tip Prefer

```ts
Selector.self().inventory.give(Item.DIAMOND);
Selector.self().gamemode.set(Gamemode.CREATIVE);
```

:::

### Something a player does

The poll scans every player every tick. The event runs nothing until a player eats one.

::: danger Avoid

```ts
const eaten = dp.objective("eaten", "minecraft.used:minecraft.chorus_fruit");

dp.tick(() => {
  Selector.allPlayers()
    .score(eaten, Range.atLeast(1))
    .forEach(() => {
      eaten.score(Selector.self()).set(0);
      Selector.self().sendMessage("whoosh");
    });
});
```

:::

::: tip Prefer

```ts
dp.event("eat_chorus", Trigger.consumeItem(Item.CHORUS_FRUIT), () => {
  Selector.self().sendMessage("whoosh");
});
```

:::

### Names

::: danger Avoid

```ts
dp.createFunction("heal").build((ctx) => {
  ctx.if(hp.atMost(4), (c) => c.say("low"));
});
```

:::

::: tip Prefer

```ts
dp.createFunction("heal").build((asCaller) => {
  asCaller.if(hp.atMost(4), (asCallerLow) => asCallerLow.say("low"));
});
```

:::

## Silence a deliberate warning

`allow` marks a lint as intended, with a reason. It covers the function and what it calls.

```ts
asServer.allow("plumbing", "early exit, not an if/else");
dp.allowNbtRead("mace/tick", "landing check, airborne only");
```

::: tip
An `allow` naming a function that no longer exists shows up as stale in the report.
:::

## Read the report

`helix report` lists worst-case commands per tick and these lints:

| Rule                   | Flags                                                    |
| ---------------------- | -------------------------------------------------------- |
| `plumbing`             | a low-level verb where a game-logic one exists           |
| `nbt-read` `nbt-write` | NBT access in a tick-reachable function                  |
| `repeated-nbt-read`    | one entity read twice in a row; use `sel.snapshot`       |
| `poll-trigger`         | a tick poll an advancement trigger could replace         |
| `repeated-selector`    | the same selector checked again in one function          |
| `fold-into-selector`   | a condition that could be a selector argument            |
| `redundant-as`         | `execute as X run <cmd> @s` where `<cmd>` takes X itself |
| `missing-type`         | an `@e` selector with no `type=`                         |
| `vacuous-execute`      | an `execute` with no clauses                             |
| `constant-condition`   | a condition that is always true or false                 |
| `group-execute`        | lines sharing a prefix that could be one call            |
| `macro-score-set`      | a macro used only to set a score                         |
| `duplicate-function`   | two functions with the same body                         |
| `hand-rolled-loop`     | a loop built by hand instead of `repeat`/`while`         |
| `chain-limit`          | a function that can pass the 65,536 command limit        |
| `leaky-item`           | a custom item built on a base with vanilla uses          |

Turn on [`debug.sources`](./build-options#find-the-line-behind-a-command) to see the TS line
behind each warning.

## Name things

| Value                 | Name                                         |
| --------------------- | -------------------------------------------- |
| a function context    | `as<Who>[<Case>]`: `asCaller`, `asPlayerBow` |
| anything else         | what it is: `hand`, `track`, `toFrog`        |
| counters, coordinates | `i`, `j`, `x`, `y`, `z` may be one letter    |

Never `ctx`, `c` or `b`. Leave unused parameters out. Helix throws if a body writes to an
outer context.

## See also

- [Conditions](./concepts/conditions)
- [Player events](./concepts/player-events)
- [Execute chains](./concepts/execute)
- [Build options](./build-options)

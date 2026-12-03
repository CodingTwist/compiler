# Execute chains

`asCaller.execute()` builds a raw `execute ... run ...` chain, one clause per method in call order.

::: tip
Prefer `asCaller.if`, `sel.forEach` and the other [helpers](/guide/concepts/helpers). Use
`asCaller.execute()` for ported packs or `store` maths.
:::

| Context                                       | Clause                         |
| --------------------------------------------- | ------------------------------ |
| `.as(sel)` / `.at(sel)`                       | `as` / `at`                    |
| `.positioned(pos)` / `.positionedAs(sel)`     | `positioned` / `positioned as` |
| `.rotatedAs(sel)`                             | `rotated as`                   |
| `.facing(pos)` / `.facingEntity(sel, anchor)` | `facing` / `facing entity`     |
| `.anchored(EntityAnchor.EYES)`                | `anchored`                     |
| `.in(dim)` / `.align(axes)`                   | `in` / `align`                 |
| `.on(relation, where?)`                       | `on` (+ `if entity <where>`)   |

| Aim and placement                     | Clauses                                    |
| ------------------------------------- | ------------------------------------------ |
| `.level()`                            | `rotated ~ 0`                              |
| `.ahead(blocks)`                      | `positioned ^ ^ ^<blocks>`                 |
| `.eyes()`                             | `anchored eyes positioned ^ ^ ^`           |
| `.blockCenter(y?)`                    | `align xyz positioned ~0.5 ~<y> ~0.5`      |
| `.turnToward(target, { maxDegrees })` | turns the level heading, at most that much |
| `.ifFacing(target, { degrees })`      | passes when facing within that angle       |
| `.ifRotationMatches({ degrees })`     | passes when the run faces like `@s`        |

| Guard (each has an `unless...` twin) | Clause                  |
| ------------------------------------ | ----------------------- |
| `.ifEntity(sel)`                     | `if entity`             |
| `.ifBlock(pos, block)`               | `if block`              |
| `.ifScoreMatches(score, range)`      | `if score ... matches`  |
| `.ifScore(a, op, b)`                 | `if score ... <op> ...` |
| `.ifPredicate(ref)`                  | `if predicate`          |
| `.ifItems(sel, slot, item)`          | `if items entity`       |
| `.ifData(view)`                      | `if data ...`           |

| Store                                                           | Clause                                         |
| --------------------------------------------------------------- | ---------------------------------------------- |
| `.storeResultScore(score)` / `.storeSuccessScore(score)`        | `store result\|success score`                  |
| `.storeResult(view, { type?, scale? })` / `.storeSuccess(view)` | `store result\|success entity\|storage\|block` |

## Chain clauses

A one-command body inlines into `run`; a longer one becomes its own function.

```ts compile
import { Datapack, v26_2, Selector, Pos, Block, Range } from "@helix-mc/helix";

const dp = new Datapack("gameplay", v26_2);
const game = dp.objective("game");

dp.createFunction("standing_on_gold").build((asCaller) => {
  asCaller
    .execute()
    .as(Selector.allPlayers())
    .at(Selector.self())
    .ifBlock(Pos.rel(0, -1, 0), Block.GOLD_BLOCK)
    .ifScoreMatches(game.score(Selector.self()), new Range(1, undefined))
    .run((asTarget) => asTarget.say("standing on gold"));
});
```

## Turn toward a target

`turnToward` eases the heading round instead of snapping, and `ifFacing` checks it is lined up.
Run both as and at the entity.

```ts compile
import { Datapack, v26_2, Selector, Pos } from "@helix-mc/helix";

const dp = new Datapack("gameplay", v26_2);
const nearest = () => Selector.allPlayers().limit(1);

dp.createFunction("guard_tick").build((asGuard) => {
  asGuard
    .execute()
    .turnToward(nearest(), { maxDegrees: 10 })
    .run((asGuardTurned) =>
      asGuardTurned.self.pos.set(Pos.here(), { rotation: Pos.rel(0, 0) }),
    );
  asGuard
    .execute()
    .ifFacing(nearest(), { degrees: 5 })
    .run((asGuardAimed) => asGuardAimed.say("got you"));
});
```

## Store a result

```ts compile
import { Datapack, v26_2, Selector, ScoreTarget } from "@helix-mc/helix";

const dp = new Datapack("gameplay", v26_2);
const game = dp.objective("game");

dp.createFunction("count").build((asCaller) => {
  asCaller
    .execute()
    .storeResultScore(game.score(ScoreTarget("#players")))
    .run((asCallerStoring) => asCallerStoring.say("counting"));
});
```

## See also

- [Helpers](/guide/concepts/helpers)
- [Conditions](/guide/concepts/conditions)

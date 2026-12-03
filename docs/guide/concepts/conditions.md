# Conditions

`asCaller.if(condition, body)` runs `body` when the condition holds. Chain `.elif` and `.else`.

```ts
asCaller
  .if(hp.atMost(4), (asCallerIf) => asCallerIf.say("low"))
  .else((asCallerElse) => asCallerElse.say("ok"));
```

| Condition                                                                          | Checks                      |
| ---------------------------------------------------------------------------------- | --------------------------- |
| `score.equal(n)` `.greaterThan` `.lessThan` `.atLeast` `.atMost` `.matches(range)` | a score against a number    |
| `a.greaterThan(b)` (both scores)                                                   | two scores                  |
| `Detect.entity(sel)` / `Detect.noEntity(sel)`                                      | an entity exists / doesn't  |
| `Detect.block(pos, block)`                                                         | a block at a position       |
| `Detect.predicate(ref)`                                                            | a [predicate](./predicates) |
| `and(a, b)` `or(a, b)` `not(a)`                                                    | combinations                |

## Branch

Only one branch runs, even if a body changes the scores its condition read.

```ts compile
import {
  Datapack,
  v26_2,
  Detect,
  Selector,
  Range,
  and,
  or,
} from "@helix-mc/helix";

const dp = new Datapack("flow", v26_2);
const hp = dp.objective("hp").score(Selector.self());
const shield = dp.objective("shield").score(Selector.self());

dp.createFunction("tick").build((asServer) => {
  const nobodyNear = Detect.noEntity(
    Selector.allPlayers().distance(new Range(undefined, 8)),
  );

  asServer
    .if(and(hp.atMost(4), nobodyNear), (asServerIf) =>
      asServerIf.say("fleeing"),
    )
    .elif(or(hp.lessThan(shield), shield.equal(0)), (asServerElif) =>
      asServerElif.say("guarding"),
    )
    .else((asServerElse) => asServerElse.say("attacking"));
});
```

## Match many values

`asCaller.cases([[cond, body], ...])` is a flat `elif` chain. `asCaller.dispatchScore(score, ranges)`
picks a body by a score's value, using a binary search past 8 cases.

## See also

- [Locals](./locals)
- [Loops](./loops)
- [Helpers](./helpers)

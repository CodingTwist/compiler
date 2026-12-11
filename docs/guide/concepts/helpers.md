# Helpers

Verbs that replace common hand-written `execute` chains, tags and score round trips.

## Entities

| Helper                                                                                                   | Instead of                                                         | Emits                                                        |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------ |
| `asCaller.summon(entity, pos, body)`                                                                     | summoning with a `x.new` tag, then `as @e[tag=x.new]`              | `execute positioned ... summon ... run`, with the NBT merged |
| `sel.forEach(body)`                                                                                      | `execute as <sel> at @s run ...`                                   | the same, in one line or one child function                  |
| `sel.on(Relation.PASSENGERS, body)`                                                                      | `execute as <sel> on passengers run ...`                           | the same, with `as` dropped for `asCaller.self`              |
| `sel.killWithPassengers()`                                                                               | killing each layer of riders by hand                               | a function that kills riders first, all the way down         |
| `asCaller.ref(target, (asCaller, ref) => ...)`                                                           | tagging an entity so another context can find it                   | `tag add`, the body, `tag remove`                            |
| `asCaller.summonIf(cond, display)`                                                                       | `execute unless entity ... run summon ...`                         | one guarded line                                             |
| `asCaller.whenEntity(sel, body)`                                                                         | an `if entity` on every line                                       | one guarded line per command                                 |
| `asCaller.whenPlayerNear(pos, r, body)`                                                                  | `execute positioned ... if entity @a[distance=..r]`                | one guarded line per command                                 |
| `asCaller.atEntity(sel, body, align?)`                                                                   | `execute at <sel> [align] run ...`                                 | the same                                                     |
| `sel.slot(s)`, `sel.attribute(a)`, `sel.postEffects`                                                     | `item replace`, `attribute ... modifier`, `/posteffect`            | the matching command                                         |
| `sel.inventory.give(item, n)`, `.has(item)`, `.clear(item?, n?)`                                         | `give`, `if items ... container.*`, `clear`                        | the matching command                                         |
| `sel.inventory.giveLoot(table)`, `.giveKill(victim)`, `.giveMine(pos, tool?)`                            | `loot give ... loot/kill/mine`                                     | the matching command                                         |
| `sel.sendMessage(text)`                                                                                  | `tellraw`                                                          | the same                                                     |
| `sel.tags.add(t)`, `.remove(t)`, `.has(t)`                                                               | `tag add`, `tag remove`, `if entity <sel>[tag=t]`                  | the matching command                                         |
| `sel.effects.give(e, s?, amp?, hide?)`, `.giveInfinite(...)`, `.clear(e?)`, `.has(e)` (`@s` only)        | `effect give`, `effect clear`, inline `if predicate`               | the matching command                                         |
| `sel.gamemode.set(m)`, `.is(m)`                                                                          | `gamemode`, `if entity <sel>[gamemode=m]`                          | the matching command                                         |
| `sel.advancements.grant(a, c?)`, `.revoke(a, c?)`, `.has(a)`                                             | `advancement grant/revoke ... only`                                | the matching command                                         |
| `sel.recipes.give(r?)`, `.take(r?)`                                                                      | `recipe give/take` (`*` when left out)                             | the matching command                                         |
| `sel.xp.addLevels(n)`, `.addPoints(n)`, `.setLevels(n)`, `.setPoints(n)`, `.getLevels()`, `.getPoints()` | `experience add/set/query`                                         | the matching command                                         |
| `sel.team.join(t)`, `.leave()`, `.is(t)`; `t` from `dp.team(name, opts)` or `Team.of(name)`              | `team join`, `team leave`, `if entity <sel>[team=t]`               | the matching command                                         |
| `sel.data`                                                                                               | `data get/merge/modify/remove entity`                              | the matching command                                         |
| `sel.sendActionbar(text)`, `sel.sendTitle(title, sub?, times?)`, `sel.showDialog(d)`                     | `title actionbar`, `title times`/`subtitle`/`title`, `dialog show` | the same                                                     |

The summon body runs as and at the new entity. Copy caller values into a local first.

::: warning
NBT is merged after spawning, so `passengers` can't be used with a body.
:::

```ts compile
import {
  Datapack,
  v26_3,
  Interaction,
  Pos,
  Relation,
  Selector,
  EntityType,
} from "@helix-mc/helix";

const dp = new Datapack("helpers", v26_3);
const owner = dp.objective("owner");

dp.createFunction("place").build((asCaller) => {
  const me = asCaller.let(owner.score(asCaller.self)); // a fake player, so the body still sees it
  asCaller.summon(
    Interaction({ tags: ["box"] }),
    Pos.rel(0, 1, 0),
    (asSummoned) => {
      owner.score(asSummoned.self).assign(me);
    },
  );
  Selector.allEntities()
    .type(EntityType.ARMOR_STAND)
    .tag("seat")
    .on(Relation.PASSENGERS, (p) => p.say("still riding"));
});
```

## Scores and NBT

| Helper                                     | Instead of                                                       | Emits                                                                                         |
| ------------------------------------------ | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `score.countDown()`                        | `asCaller.if(cd.atLeast(1), () => cd.remove(1))`                 | `execute if score ... matches 1.. run ... remove`                                             |
| `sel.pos.y.get(Unit.MM)`, `sel.pos.get(k)` | `execute store result score ... run data get entity ... <scale>` | the same, into new locals (a `ScoreVec3` for `pos`)                                           |
| `sel.snapshot(storage).pos.get(k)`         | several reads of one entity, each saving all its NBT             | one copy into storage, then storage reads ([more](./entity-data#read-several-values-at-once)) |
| `score.set(sel.rotation.yaw)`              | the same read into a score you already have                      | the same, at the score's scale                                                                |
| `sel.motion.x.set(score, { scale? })`      | `execute store result entity ... <type> <1/scale> run ... get`   | the same, as the view's number type                                                           |
| `view.set(score, type?)`                   | a store chain into storage, an entity or a block                 | the same; a scaled score is stored as a double                                                |
| `StorageData<T>(storage).a.b.set(...)`     | hand-typed NBT paths                                             | `data modify ...`, with the path checked by `T`                                               |
| `list.forEach((c, el) => ...)`             | copying a list and looping over its head by hand                 | a copy in `helix:each` and a `while` loop                                                     |
| `asCaller.let(init?)`                      | picking a fake-player holder name                                | a slot on `helix.var`                                                                         |

## Control flow and time

| Helper                                                   | Instead of                                            | Emits                                                                      |
| -------------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------- |
| `asCaller.if(cond, ...).elif(...).else(...)`             | `return run` chains, or a flag score per branch       | one `execute` per branch                                                   |
| `asCaller.cases([[cond, body], ...])`                    | a long `elif` chain                                   | the same as `if`/`elif`                                                    |
| `asCaller.dispatchScore(score, ranges)`                  | one `if score ... matches` per value                  | a binary search past 8 cases                                               |
| `asCaller.repeat(n, body)`, `asCaller.while(cond, body)` | a recursive function by hand                          | a recursive function, or copies in place when the count is fixed and small |
| `asCaller.pick([[weight, body], ...])`                   | `random value` into a score, then ranges              | one roll and a dispatch                                                    |
| `asCaller.wait(time, body)`                              | a schedule plus a tag and a due-tick score per entity | `schedule ... append`, with each entity waking on its own tick             |
| `dp.after(asCaller, time, body)`                         | naming a function just to schedule it                 | `schedule function ... append`, run as the server                          |
| `dp.fn(name, (asCaller, ...args) => result)`             | copying arguments into fixed score names              | a function with score parameters                                           |

## See also

- [Conditions](./conditions)
- [Execute chains](./execute)

# Examples

Small, complete packs written against helix's public API, for reviewing how the authoring
API reads. Build them all and read the output beside the source:

```sh
npx tsx examples/build.ts   # writes out/examples/<name>/
```

| File              | What it is                                                               |
| ----------------- | ------------------------------------------------------------------------ |
| `01-hello.ts`     | Join greeting with styled, clickable text                                |
| `02-scores.ts`    | Kill-streak tracker: objectives, if/elif, `math`, locals, a trigger menu |
| `03-functions.ts` | Self-closing door and a raycast: `schedule`, loops, `dp.fn`, `dp.macro`  |
| `04-world.ts`     | Arena builder: fill/setblock, typed TNT NBT, execute chains              |
| `05-events.ts`    | Custom item, recipe, loot table, predicate, `dp.event` trigger           |
| `06-versions.ts`  | One source built for 1.20.4 and 26.3 (`/compute` vs scoreboard ops)      |
| `07-physics.ts`   | Marker under gravity in real block units (`scaled`, `ScoreVec3`)         |

## Things found while writing these

Bugs:

- `RecipeDef` results drop item components. `05-events` crafts a plain golden apple, not
  the named "Healing Apple" (`ir/lower/recipe` only writes `ingredientId`).
- `buildDatapack(dp)` skips the load/objective setup that `writeDatapack` adds, so
  objectives are never created in its output. The docs call it "the in-memory form" of a
  write.
- `ctx.tellraw(sel, [someSelector, ...])` type-checks but throws at build time
  (`Unknown TellrawPart type: Selector`). It needs `selectorText(sel)`.
- `ctx.if(Selector...)` fails with `Unsupported condition: type(entityType){...}`,
  which prints a function body as the error message. It needs `Detect.entity(sel)`.

Rough edges:

- `ctx.fill(a, b, block).hollow()` doesn't work; it's `ctx.fill().hollow(a, b, block)`.
  The "args then mode" shape a reader expects is a type error.
- `effect().give(sel, effect, 10, 1)` takes bare seconds and amplifier (`05-events`).
- `summon` can't run commands as the new entity, so `07-physics` tags it "fresh" to find it.
- `schedule().function_(dp.idOf(fn), ...)` takes an id, not the `FunctionRef`, and the
  method has a trailing underscore.
- `fn.build(...)` returns `void`, so a function can't be declared and built in one
  statement (`const f = dp.createFunction("f").build(...)`).
- Every pack gets a `load` + empty `init_objectives` even with no objectives (`04-world`).
- In `02-scores`, one `say` in the elif chain stays a separate function while its
  siblings are inlined.
- Locals of a private `dp.fn` are named after the full path
  (`#zzzprivate/math/clamp.0`).

# CLAUDE.md

Guidance for working in this repo. Keep it current when architecture or conventions change.

See [PHILOSOPHY.md](PHILOSOPHY.md) for the governing design principles (typed concepts
not strings, Frontend/IR separation, IR purity). This file covers _how the code is
wired_; that one covers _why_.

## What this is

A TypeScript compiler for Minecraft datapacks. You author a pack in fluent TS; it compiles
**AST -> IR -> `.mcfunction` files + tag JSON**, targeting a specific Minecraft **VersionProfile** so
the same source emits correct, different output across versions (folder names, pack format, command
grammar, registry membership).

`helix` is the **core**, and its defining stance is that it is **un-opinionated**: it
provides _mechanism_ (typed values, commands, codegen for a version), never _policy_. It
ships no "convenient" way to do anything - no bundled gameplay patterns, no opinions about
how a pack is composed. Anything that picks a convention belongs in a layer above. When a
feature feels like a shortcut or a best-practice rather than a primitive, it does **not**
go here.

Two sibling packages live beside it under `/home/sam/compiler` and consume its built
`dist/` via `file:../helix` (symlinked in their `node_modules`). Each owns the opinions
helix refuses to:

- **`spool`** - opt-in convenience plugins built on helix's _public_ API. Composed
  shortcuts live here, not in core.
- **`twine`** - the opinionated framework: an NestJS-style module/area/lifecycle system
  that dictates how a whole pack is composed.

Each sibling has its own `CLAUDE.md`; read that for how to work in it. The rule of thumb:
if you're about to add something _helpful_ to helix, it probably belongs in `spool` or
`twine` instead.

**Consequence:** after changing helix source you must `npm run build` here before consumers
see new types/behaviour - a stale dist silently hides breaking type changes.

## Commands

- `npm run build` - `node scripts/versions.mjs sync && tsc && node scripts/copy-data.mjs` (tsc is TypeScript 7, the `typescript-7` alias; TS 5 stays only for TypeDoc). It never
  clears `dist/`: after a file becomes a folder (or is renamed), delete the old `.js`/`.d.ts` by
  hand or it shadows the new folder for consumers.
- `npm test` / `npx vitest run` - vitest (`pretest` runs `versions.mjs sync` first)
- `npm run gen:commands` - regenerate `src/core/commands/*` + `values/resource.generated.ts` from
  version data (see landmines below)
- `npm run gen:entity-nbt` - regenerate `values/entities.generated.ts` (a typed NBT concept per
  entity - `Tnt`, `Zombie`, ...) + `values/entity-versions.generated.ts` (the `since`/`until`
  gate table) from **vanilla-mcdoc**, cached in gitignored `scripts/.cache/`. Both outputs are
  committed, so a normal build needs no network; re-run it when a Minecraft version lands.
  Curated fields the parser can't infer (`blockState` -> `BlockValue`) live in the script's
  `OVERRIDES`; `entities.ts` keeps only the raw-NBT warning. A field mcdoc marks
  `#[id="<registry>"]` takes helix's **typed concept** for that registry
  (`AttributeInstance({ id: Attribute.MAX_HEALTH })`, not an id string) - the pairing is
  read off `resource.generated.ts` and `sound.ts` (`scripts/nbt-concepts.mjs`, shared with
  `gen:block-entity-nbt`), so a registry with no concept stays a string. Keys mcdoc doesn't mark
  (`LootTable`, `DeathLootTable`) are listed in `UNMARKED` there.
- `npm run gen:triggers` - regenerate `values/advancement/triggers.generated.ts` (every vanilla
  advancement trigger: a typed `TriggerConditions` map behind `Trigger.of(id, conditions)` and the
  `TRIGGERS` field table) from vanilla-mcdoc. Each mcdoc field type maps to one lowering kind in
  the script's `kindOf` (lowered in `ir/lower/advancement/conditions.ts`); an unmapped type throws.
  Keys renamed at a version become one field with `was`. Things gone before the oldest supported
  version are dropped. All three generators share `scripts/mcdoc.mjs` (parser, fetch, and the
  `DV` gate table, which they merge into). Spyglass doesn't check trigger conditions, so
  `proof/tests/live/triggers.test.ts` loads every trigger on the real server instead.
- `npm run gen:schemas` - regenerate `values/schema/vanilla.generated.ts`: every loot function
  (`LootFunction.of`), loot condition (`Predicate.of`) and item component (`Item.set`), typed. Unlike
  the regex generators it reads mcdoc through Spyglass's resolved symbol table
  (`scripts/mcdoc-symbols.mjs`, cached in `~/.cache/helix-mcdoc`), and `scripts/mcdoc-ts.mjs`
  compiles any mcdoc type to a TS type plus a runtime `Shape`; `ir/lower/schema/` walks the shape
  per version (union arms gated by version, dispatch on a key, renamed keys via `was`). Where mcdoc
  reaches a type helix already models (item predicate, text, condition, loot function), `DOMAINS` in
  the script hands it off to that lowerer. An unknown mcdoc construct throws. Item classes in the
  arguments are resolved when they're given (`values/schema/resolve.ts`), since twine only resolves
  them while mounting. `proof/tests/live/schemas.test.ts` loads every one on 26.3: there a bad item
  modifier or predicate stops the server starting, and a bad `give` drops its function.

## The pack contract (`src/config.ts`)

`defineConfig`, `definePack` and the config types stay here because every `helix.config.ts`
imports them from `"helix"`. The `helix` command that reads them is its own package,
[`../cli`](../cli/CLAUDE.md), and reaches helix through `helix` and `helix/internal` only.

## Architecture

- **No `src/core/ast/` folder.** Every node lives **with its handler** in `src/core/commands/<cmd>.ts`.
  The only shared node vocabulary - base classes (`ASTNode`, `ExpressionNode`, `CommandNodeBase`,
  `CommandPart`, `FunctionNode`, `Range`) - lives in **`src/core/ir/node.ts`**. The `SelectorNode`
  value node lives in `commands/selector.ts`; the score _expression_ nodes (`ScoreCompareNode`,
  `ScoreRangeNode`, conditions with no command of their own) live in `commands/if/`.
- **`src/core/frontend/`** - the author-facing fluent API.
  - `context/` - only `base.ts` (`ContextBase`: emit/call/child-function plumbing; no version) and
    `index.ts` (`FunctionContext extends ContextBase`). **No command methods live here.** Every
    `ctx.<command>()` - sugar (`say`, `tellraw`, score ops, `if`, `give`, `random`, `trigger`) and
    vanilla alike - is a `FunctionContext.prototype` augmentation in its own `commands/<cmd>.ts`,
    installed via `import "../commands"` (done by the frontend barrel).
  - `nodes/*.ts` - builder/value classes (Selector, Text, Score, tellraw parts, `NbtRef`).
  - `values/` lives under `src/core/values/` - domain value types (`Pos`, `Block`, `Nbt`, `Item`,
    `Id`, `Path`). They are input only and never read the version.
- **`src/core/ir/lower/`** - every per-version decision about a value: `renderValue` (one
  command token), plus the data-resource lowerers (`advancementJson`, `predicateJson`,
  `lootTableJson`, `recipeJson`, `biomeJson`, `lowerNbt`, `textJson`, ...). Handlers render
  arguments with `renderArg(x, ctx.version)`, which `render.ts` installs through
  `setArgRenderer` (a direct import from `ir/commandhandler` would cycle through
  `commands/`). Values must not import from here; commands and codegen may. A value
  with version-dependent output is a `LoweredValue`; `CommandValue.render()` (no version)
  is only for values that read the same everywhere.
- **`src/core/ir/`** - codegen infrastructure: `commandhandler.ts` (`CommandHandler` base,
  `CodegenContext`, `Dispatcher`, and the shared `TreeCommandHandler` every mechanical command
  renders through), `command-builder/`, `command-validator.ts`, `generate.ts`
  (`generateFunction`/`generateSingleNode` - leaf, no barrel import), `datapack/`.
- **`src/core/commands/`** - **the single home for every command's node + builder + handler.** All
  registered through the generated `createCommandHandlers()` in `index.ts`:
  1. **Generated** (~51 files): the 1:1 vanilla-command mirror, produced by `scripts/gen-commands.mjs`
     from the Brigadier command tree. Each file is just a `<Cmd>Builder` + a
     `FunctionContext.prototype` augmentation - there is **no node or handler class per command**:
     they all emit a plain `TreeCommandNode(<cmd>)`, which the dispatcher renders with the one
     shared `TreeCommandHandler`. Server-console commands (ban/op/kick/save/publish/profiling/chat)
     are skipped entirely - see `CONSOLE_ONLY` in the generator.
  2. **Sugar / semantic** (hand-written): `say`, `tellraw`, `give`, `trigger`, `random`,
     `function`, `scoreboard` (the whole score family in one file), `if`, `execute` (the general
     chain, plus the `atEntity`/`whenItems` sugar), `execute_as`, `entity_guard`, `near_guard`,
     `selector`, `data_op`, `native`. These are NOT 1:1 vanilla commands - their nodes are emitted
     by the frontend mixins. Registered via the generator's `EXTRA_HANDLERS` list, never regenerated.
  3. **`score-expr`** - the one handler that picks a _backend_. `math\`...\``(frontend/nodes/math/,
jsep-parsed infix -> the`ExprNode`tree in`frontend/nodes/expr.ts`) emits one `ScoreExprNode`per destination slot; the handler lowers it to a single`/compute`on 26.3+ and to the
equivalent`scoreboard players operation`chain below it. Both lowerings live in`score-expr/`
(`toProvider`/`toScoreOps`) so an op is written once, not once per version. `COMPUTE_ONLY_OPS`
in expr.ts (`sqrt`, `sin`, `cos`, `pow`, `avg`, `round`, `floor`, `ceil`, `len`) and the
`provider`leaf kind (a`ContextInt`/`ContextFloat`tree interpolated as a`${}`hole - how`uniform`/`storage`/`conditional`reach a formula) and a **non-integer`lit`**
have no scoreboard lowering: `toScoreOps`calls`reject()`for all three, naming the target
version. Deliberate - they're in the
formula syntax, and a pre-26.3 target is an author error caught at build time.`FLOAT_OPS`,
a `ContextFloatProvider`leaf and a fractional literal are the three things that put a node on`/compute`'s float side; `toProvider`propagates float-ness up the tree
and inserts`from_int`/`from_float` at the boundaries only, so an int-only formula renders
exactly as before and a float one truncates once, at the destination (`toFloatProvider`is the
variant that skips that last truncation, behind`MathExpr.provider`/`.floatProvider`for a
non-score`/compute`destination). `into(view)` takes a number `NbtView` too: the node carries a
`store` clause (`NbtView.storeClause`), so 26.3 writes `execute store result <view> ... run
compute` with no score between, and the chain fallback stores from a `let()` scratch. `Fixed`and`ScoreVec3.dot`route through it, so every pack gets`/compute`on 26.3 without opting in.
Temps are`#\_t<depth>`fake players on the destination's own objective - a **reserved prefix**.
  **Scaled slots:**`score.scaled(k)`/`ScoreVec3.scaled(k)`store`k`units per real unit;
 `emitScoreExpr`rewrites through`score-expr/units.ts`so formulas, literals,`set`and
  compares use real values. Same-scale`+ - min max abs` stays integer; anything else goes
     float and rounds at the destination. Scoreboard ops across scales throw.
- **Function macros.** `dp.macro(name, (ctx, args: A) => ...)` builds a macro function: `args` is
  a Proxy whose fields are `$(name)` placeholders (`values/macro.ts`), typed by `A`;
  `CodegenContext.emit` prefixes any line containing `$(` with `$`, so every handler gets macro
  lines right without knowing about them (`generateRunTarget` strips the `$` when inlining a
  body so the prefix ends up on the composed `execute ... run` line, and the validator skips a
  leading `$`). `ctx.invoke(fn, { ... })` (`commands/macro.ts`) type-checks args against `A`;
  constants go inline, and any `Score` arg stages everything in storage `helix:macro args`
  first. There's no untyped `Macro()`/`callWith` any more. Number args reach handlers as
  placeholder objects, so a handler doing arithmetic on one breaks (`Pos` renders them, but
  `offset` throws).
- **Run-clause peepholes** (`ir/generate.ts`): `generateRunTarget` inlines a one-line body, and
  `runClause` splices a body that is itself an `execute` chain into the parent's clauses
  (`execute A run execute B run c` -> `execute A B run c`). An empty body renders `""` and the
  `execute`/`if` handlers drop the whole line, unless a `store` clause needs its result.
- **if/elif/else** (`commands/if/handler.ts`): a lone `if` folds into one `execute` chain. With
  `elif`/`else` the whole chain becomes a private `<then>_chain` function of `execute if <cond> run
return run <body>` lines ending in the `else` body, so exactly one branch runs and no condition is
  checked after a body changed it. Bodies that fork or `return` stay function calls under `return
run`. With 16+ branches that each test one score with disjoint ranges, `split.ts` makes the
  chain function a binary search over the ranges (halves in `<then>_split_<n>` functions, at most
  8 branches each, every one ending in the `else` line); `optimize.splitChains: false` keeps it
  flat. Versions without `return run` (1.20.1) record the branch number in a local: every
  condition sets it unless an earlier one did, then each body runs under its number.
- **Outer-context guard** (`frontend/context/base.ts`): `emit`/`call` throw while one of the
  context's own branches is being built (`isBuildingInside`, from the `runInContext` stack),
  since the command would land before the branch and always run. Write to the branch's context.
- **Locals** (`commands/local.ts`): `ctx.let(init?)` returns a Score `#<root fn>.<n>` on
  `helix.var`. Child bodies share their root's counter via `FunctionNode.root`, so any code that
  makes a scratch `FunctionNode` must set `root`. The objective is declared at load only if some
  function used a local. Not safe under recursion.
- **Refs** (`commands/ref.ts`): `ctx.ref(target, (c, ref) => ...)` tags `target` with
  `helix.ref.<root fn>.<n>` around the body, and `ref()` finds it again under any `execute as`.
  Inline, no child function: the tag comes off `@s` (or `@e[tag=...]` for other selectors) after the
  body, so a bare `return` in the body leaves it on. `ref()` copies the target's `type=`.
- **Loops** (`commands/loop/`): `ctx.while(cond, body, { advance, max }).else(exit)` and
  `ctx.repeat(n, body)` both go through `buildLoop` (`build.ts`) into one `LoopNode`, whose
  handler (`node.ts`) picks the form at codegen, once `.else` is known:
  - **Unrolled** (`unroll.ts`): a number `repeat`, or a `while` with `max` and no `advance`/`else`/`or`,
    whose body has no `return`/macro/native line and whose copies fit 64 lines. `repeat` copies
    set `i` only if the body may read it; `while` copies are `execute if <cond> run <body>`.
    Needs no `return run`. `optimize.unroll: false` turns it off.
  - **Self-calling pass** (no `else`, one condition chain): `execute if cond run function pass`,
    the pass ending `execute <advance> if <cond> run return run function pass`.
  - **Pass + exit** (with `else`): the loop function is the if handler's branch lines, the pass
    recursing into it. Needs `return run`; throws on 1.20.1.
    `advance` is resolved once into clauses, since a Detector may mutate its selectors.
- **Entity verbs** (`commands/summon.ts`, `frontend/nodes/selector/selector.ts`): `ctx.summon(e,
pos, body)` is `execute summon` plus a `data merge` of the NBT, so it throws on `passengers`.
  `sel.forEach`/`sel.on`/`sel.killWithPassengers` live on the `Selector` class, not in an augmenting
  file: an `export *` of a file augmenting `./selector` broke spool's own `Selector` augmentation.
  `killWithPassengers` recurses by emitting its own body node (`b.emit(c.fn)`).
- **Pick and wait** (`commands/random.ts`, `commands/wait.ts`): `ctx.pick([[w, body], ...])` rolls
  `random value` into a local and `dispatchScore`s on it inside an `execute run` child, so a case's
  `return run` ends only the pick (an `execute` with no clauses renders as its bare body).
  `ctx.wait(time, body)` stores the due gametime in a per-site objective `helix.wait.<root>.<n>`
  on `@s`, tags it, and schedules a `wake` function (`append`) that runs `body` as/at each tagged
  entity whose due time has passed; with no `@s` it schedules `body` plainly. Per-site objectives
  go in the root's `FunctionNode.objectives`, declared at load like locals. `WaitNode` only
  writes the scheduled functions, since no call reaches them.
- **Function names and groups** (`ir/datapack/functions.ts`, `core.ts`, `group.ts`, `private-fn.ts`):
  every function has a name. `dp.createFunction(name)` is private, `dp.public(name)` is public
  (run by hand). `dp.group("door")` returns a Proxy view of the pack whose functions go under
  `door/`; reads see the view's `path`, writes land on the root, and `dp.group` caches one view per
  path. Prototype methods (spool plugins) run with the view as `this`, so their output nests under
  the caller. Plugin state caches must key on `dp.root`. `layout` (`split` default:
  `zzzprivate/door/slide`; `beside`: `door/zzz/slide`) decides where private names go, fixed at
  creation. Top-level `load`/`tick` are always public. Control-flow children
  (`if_0`/`exec_0`/`group_0`) nest under their parent's resolved name. helix's own helpers live in
  `dp.root.group("helix")` (`clock`, `init_objectives`). `functionAt(name)` / `functionRef(name)`
  take an already-resolved output name. `dp.plugin(name)` is the group for shared plugin code:
  everything in it, public or not, goes in `zzzplugin/<name>/`, and `public` names are kept in
  `publicNames` so the inliner leaves them alone.
- **Score functions** (`dp.fn` in `ir/datapack/functions.ts`, `ctx.invoke` in
  `commands/function.ts`): params are the callee's first locals, counted from `body.length`; a
  returned score becomes `return run scoreboard players get`, stored by the caller with
  `execute store result score`. A result needs `return run`, so it throws on 1.20.1.
- **Conditions** (`commands/if/normalize.ts`): `ctx.if` takes score nodes, `Detector`s, and
  `and`/`or`/`not` of them. Detectors run once in `ctx.if` to record their clauses. `toChains`
  flattens everything to OR-of-AND clause chains, pushing `not` down to `unless` (forking or store
  clauses can't be negated). One chain folds like before; an `or` goes through the `_chain`
  function, one `return run` line per chain, so the body runs once. `and` puts a chain that moves
  position last so it can't shift the other guards.
- **Item stand-ins** (`values/item/like.ts`): every public parameter that takes an item takes
  `ItemLike` (an `Item`, or a class a framework registered with `provideItem(cls, resolve)`, as
  twine's `@CustomItem` does) and calls `asItem` once at the boundary. Generated commands resolve
  it in `argPart` (and the generator wraps item predicates in `asItem`). A new item parameter must
  do the same. Typed as any class, since a decorator can't mark one; `asItem` throws for a class
  nothing provided.
- **Item slots and NBT views** (`frontend/nodes/item-slot.ts`, `frontend/nodes/data-view/`):
  `entity.slot(slot)` / `pos.slot(slot)` and `ItemData(...).in(who | pos, slot)` (a block's `container.<n>` reads `Items[{Slot:nb}]`) give detectors (`has`/`lacks`/`is`) and
  ambient verbs (`modify`/`enchant`/`set`, `replace(item | otherSlot)`); `ExecuteBuilder.when(detector)` puts one in a `store` chain; an unregistered `ItemModifier` renders inline in the
  command (1.20.5+). `edit`/`view` copy the item's `custom_data` to storage `helix:item_data data`,
  run the body on typed `DataView`s, and `edit` copies back the touched keys with an inline
  `copy_custom_data` (`write` skips the read, for any slot). One scratch: nested edits throw at
  build, but a function called from an edit body at runtime can still clobber it. `StorageData<T>(id)`
  is the same view over storage. Compound fields are typed views of their own (`fields()` in
  `view.ts` proxies unknown keys to `child`), and other array fields are `ListView<E>`s with
  typed `index` and `forEach` (walks a copy in `helix:each`, through `ctx.while`). `held.show(to, type?)` tellraws the item's `custom_data` (or another component) for debugging. `StoredStack[]` fields and `e.data.items()` are
  `ItemListView`s (`slot(at).take/put`, `append`); any view takes `index`/`all`/`where`/`append`, on storage, entity or block NBT. `ctx.cases([[cond, body], ...])` is `if` + `elif`s.
  `held.switch(key, values, body)` / `schema.switchModel(key, values, model)` branch on one key; the
  first value is the fallback, since neither an item check nor a model condition sees a missing key.
- **Typed NBT paths** (`frontend/nodes/data-view/types.ts` `schemaView`, `values/nbt/path.ts`):
  `holder.as(Factory)` (any entity or block-entity factory, which carries its `schema`) gives
  `DataView`s whose keys are the schema's camelCase fields. A path segment keeps its `FieldSpec`,
  so `renderValue` picks the key per version (`renamed`/`since`/`until`, via `keyFor` in
  `ir/lower/nbt/fields.ts`); `num` comes from the encoder, so `set(2)` on a float field writes `2.0f`.
  Typed compounds descend through `nested()`'s attached schema. mcdoc `#[canonical]` union members
  are followed by the generator (display `transformation` is typed that way). `NbtPath(...)` and
  `Path.*` are **internal** (`helix/internal`): every public API takes a view instead
  (`ifData(view)`, `storeResult(view)`, `ScoreVec3.set(view, { scale })`, `Fixed.read(view)`,
  `mergeAll(view)`); the raw path verbs on `NbtHolder`/`ExecuteBuilder` and `ctx.data()` are
  `@internal`. Free-form storage uses `StorageData<T>` / `holder.fields<T>()`.
- **Inlining** (`codegen/inline/`, end of `buildDatapack`): `single-command.ts`: a _private_
  (`zzzprivate/`, `zzz/` or `zzzplugin/`, and not in `publicNames`) function with one command is spliced into its `function` / `execute ... run function`
  / `return run function` call sites, and dropped if nothing else names it (tags, JSON,
  `schedule`, `if function`). Skipped: macro or `return` bodies, `store` callers, functions
  with a `dp.allow`, and forking bodies (`as`/`at`/`on`/`summon`) under `return run`, which
  stops after the first branch. Public functions are never touched. Dropped names go in
  `dp.inlined` so a rebuild doesn't regenerate them.
  `single-call.ts` then splices a private function named exactly once, by a bare `function`
  line, into that caller (whole body, line info and sources), skipping macro bodies and callers
  that are `load`/`tick` tag members. A `return` body is spliced only when its call is the
  caller's last line and nothing reads the caller's result (`store`, `return run function`);
  that runs first too, before the one-command pass, so an if/elif chain that ends a function
  becomes that function's own lines instead of a `_chain` file behind a one-line wrapper. Both skip `dp.keep(fn)` functions (`keptNames`);
  `rules.ts` holds what they share.
- **Line info** (`ir/line-info.ts`): every emitted line carries a `LineInfo` (its shareable
  leading clauses, its `Effect` on entities, the functions it calls, whether it `return`s),
  kept in `dp.lineInfo` beside `dp.files`. Handlers fill it from typed values
  (`SelectorNode.picksOne()`/`picksRandomly()`/`isBareSelf()`, `NbtPath.within`, `Relation`),
  never by reading text. `ctx.emit(line)` without info is unknown and blocks every pass;
  inlining and grouping keep it up to date.
- **Execute-prefix grouping** (`codegen/group/`, right after inlining): consecutive lines
  sharing leading context clauses (`at`/`as`/`positioned`/`rotated`/`facing`/`in`/`align`/
  `anchored`/`on`) become `execute <prefix> run function <fn>/zzz/group_<n>`, read entirely from
  `dp.lineInfo`. Only when sound: every prefix selector picks one entity, never randomly, and
  tests no scores/NBT/predicates; no `return`/macro lines; and no line before the last can
  change what the prefix resolves to. That last check (`group/touch.ts`) reads each line's text,
  following calls, as typed changes (`tag:<name>`, kills, summons with their tags, moves, edits)
  and splits only where one could change a shared selector's tags, fields or existence, with
  types from `type=`, `@a`, the `as` before `@s`, or `tagTypes`. Forks (`on passengers`,
  multi-entity `as`/`at`) group whole per entity, which reorders work across entities;
  `optimize.reorderForks` (default on) accepts that, and `false` brings back the old rule:
  forked lines must be `local` (touch only `@s`), or `placed` for `at`/`positioned as`. A line
  whose `as @e[A,B]` narrows the run's `as @e[A]` joins as `... if entity @s[B]` (only tag/type/
  team/name/player/rotation args, no `limit`/`sort`); if it ends up alone it keeps its original
  text (`Line.original`). Needs >=3 lines, or >=2 when the prefix scans or forks. Runs declined as
  unsafe still show up as the `group-execute` lint.
- **Function dedupe** (`codegen/dedupe.ts`, right after grouping): private functions with
  identical text share the first one's file; calls (and `LineInfo.calls`) are repointed and the
  rest dropped, repeated until nothing changes. Functions named from JSON or a tag, or kept by
  `keepsFile`, keep their own file. Debug comments make bodies differ, so dev builds merge less.
- **Selector type inference** (`codegen/infer-types.ts`, last pass): an `@e`/`@n` with no
  `type=` gets one when its required tags resolve to a single type. A tag resolves when typed
  selectors, `summon ... {Tags:[...]}` and `tag <typed sel> add` only ever pair it with that type.
  `tag @s add T`, a second type, or `data merge/modify entity ... Tags` leave it unresolved, and any
  macro line that tags gives up on the whole pack. Entities tagged outside the pack's commands
  (world save, structures, other packs) are assumed to be the same type; if one isn't, it stops
  matching, so turn the pass off.
- **Interned `/compute` reads** (`codegen/intern-reads.ts`, after type inference): a rendered
  score read (`from_int` of a `score`, or a bare `score`) used at least twice across the pack's
  `compute` lines is written once to `data/<ns>/context_float_provider|context_int_provider/zzz/<n>.json`
  and each use becomes the quoted id. The game resolves provider inputs as registry holders, and
  both registries reload with `/reload` (checked in proof). Single-use reads stay inline. Sim
  resolves the ids through the pack's files. Fractional literals render as the shortest decimal
  with the same float32 (`float32Text` in `ir/lower/provider.ts`).
- **Turning passes off**: `new Datapack(..., { optimize: { inline: false, group: false, dedupe: false, splitChains: false, reorderForks: false, inferTypes: false, internReads: false } })` or
  `optimize` in `helix.config.ts` (every mode) skips that pass in `buildDatapack`.
- **Entity-test limit** (`commands/selector.ts` `renderExistence`): every `if`/`unless entity`
  rendered by the execute chain, `if` links, and the entity/near guards gives an unbounded
  `@e`/`@a` `limit=1`, so the engine stops at the first match instead of scanning every entity.
  Only where the chain goes on to `run` - a bare `store result ... if entity @e[...]` is the
  entity-count idiom and is left alone. Guard bodies (`whenPlayerNear`/`whenEntity`) run under
  `runInContext`, so ambient score verbs land inside the guard, not in the parent function.
- **Build errors** (`ir/build-errors.ts`): inside `buildDatapack`, each node, validated line and
  data def that throws is recorded with its source (`ctx.current`, `ctx.sources[i]`, or where the
  def was registered) and the build goes on; at the end one `HelixBuildError` holds them all.
  Elsewhere (a bare `generateFunction`) errors throw as before. Version gates throw through
  `unsupported(what, since, version)` (`versions/registry.ts`): "X isn't supported until Minecraft
  Y". Ids helix writes into JSON (tag values, loot function and condition types) are checked with
  `checkRegistryId` against `profile.allRegistries`; `ID_SINCE`/`COMMAND_SINCE` in the generated
  `ids.ts` name the first _supported_ version with an id or command path.
- **`src/core/codegen/codegen.ts`** - the **pure** build half: `buildDatapack` (plus
  `resource-pack.ts`'s `buildResourcePack` and `mcmeta.ts`'s `buildPackMcmeta`, all -> in-memory
  `Map<path, contents>`), `createHandlerMap()` (just
  `createCommandHandlers()` -> Map by node `type`); re-exports `generate*` from `ir/generate`. It (and
  the whole authoring import graph) imports **no Node built-ins** - that's what lets helix run in a
  browser (see the browser entry below). The resource pack is built here too: `buildResourcePack`
  emits the `assets/` tree (item `Model`s -> `models/item` + `items/` definitions, block `Model`s ->
  `models/block`, `BlockState`s -> `blockstates/`, `resourceFile` JSON) with a _resource-format_
  `pack.mcmeta` (`profile.resourcePack`, distinct from the datapack `pack_format`).
- **Data resources.** Each typed builder in `values/` registers on the `Datapack` and is
  serialized by a loop in `codegen.ts` into its version-aware folder (`paths.lootTable`, ...).
  `values/biome/` (`BiomeDef`) is the one that carries real format drift - `carvers` became a
  flat list in 1.21.2 (4058), `music` a weighted list in 1.21.4 (4174), `dry_foliage_color`
  arrived in 1.21.5 (4316), and in 1.21.11 / 25w42a (4654) the ambience fields left `effects`
  for the **environment-attribute map** (`attributes`, keyed `minecraft:visual/fog_color`,
  `minecraft:audio/ambient_sounds`, ...). The author-facing setters are version-agnostic;
  `ir/lower/biome/` decides the half. Biomes are also the one registry whose registered name is
  **namespace-aware** (`dp.biome("minecraft:plains", ...)` overrides vanilla) - see
  `splitDefName` in `ir/datapack/data.ts`.
- **Enchantments and worldgen values** (`values/enchantment/`, `values/worldgen/`) cover vanilla's
  whole format. Every effect, level-based value, provider and block predicate is a helper
  (`EntityEffect.summonEntity`, `BlockStateProvider.weighted`, ...) that returns a `JsonValue`:
  vanilla's `type`, camelCase fields and a `since`/`until` gate. One lowerer
  (`ir/lower/data-json.ts`) writes them all, so a new type is one helper line and no lowering.
  vanilla-mcdoc is wrong in places, so check type ids against the version data's registries
  (`registries["block_predicate_type"]` etc.). Examples: it misspells
  `smash_damage_per_fallen_block`, misses four block predicates, and keeps the pre-26.3 provider
  names. Use the 26.3 server jar for fields.
- **Vanilla textures** (`codegen/write/vanilla/`): `dp.vanillaTexture(name, { item } | { texture }, { opacity })`
  copies a texture out of the client jar into `assets/<ns>/textures/<name>.png` (a namespaced
  `name` like `minecraft:entity/minecart/minecart` replaces that texture; `resourceFile` takes one
  too, for fixed ids like atlases) when the resource
  pack is written (`MC_CLIENT_JAR`, else `~/.cache/helix/client/<ver>/client.jar`, downloaded once).
  `{ item }` follows the item definition's `gui` case down the model parents to `layer0`; an item
  with no flat icon (block models) fails the write. Reads entries with the system `unzip`.
- **`src/core/codegen/write/`** - the **disk** half, and the _only_ codegen module that imports
  `fs`/`path` (and, via `structure/`, `zlib`): `writeDatapack`/`writeResourcePack` (build, then
  `syncFiles` the owned trees - all of `data/`, `assets/<ns>/models|items` - writing only files whose
  content changed and deleting anything the build no longer produces; `addStructures`/`addAssets`
  files are copied verbatim). `dp.writeDatapack()`
  /`dp.writeResourcePack()` reach it via a lazy **dynamic `import("./write.js")`** (so the methods are
  `async`), keeping Node built-ins off the pure graph. A resource pack is a **separate** output pack -
  `dp.writeResourcePack(path)`, not folded into `writeDatapack`.
- **Author completions stay small.** Every tsconfig sets `stripInternal`: tag a member or export
  only helix itself uses `/** @internal */` and it leaves the `.d.ts`. Something spool/twine/the CLI
  need but pack authors don't goes in `src/internal.ts` (the `helix/internal` export: IR nodes,
  lowerers, report analysis) instead of the main barrel, since a stripped name is gone everywhere.
  Check with a `skipLibCheck: false` compile of `dist/**/*.d.ts`: stripping a name another
  declaration still references breaks it silently for consumers.
- **Two entry points.** `src/public-api.ts` is the environment-agnostic surface (no Node built-ins on
  its graph). `src/index.ts` (Node, the default `helix` import) = `public-api` + the eager disk-backed
  version constants (`v1_21_4`, ..., which `loadProfile` from disk at import) + `validateDatapack`.
  `src/browser.ts` (the `helix/browser` export) = `public-api` only; build a `VersionProfile` at
  runtime from fetched mcmeta JSON with `profileFromRaw` (pure, in `versions/raw-profile.ts`; the
  disk-reading `loadProfile` stays in `versions/load.ts`). The docs playground consumes `helix/browser`.
  Attach a model to an item with `Item.X.model(dp.model(...))` -> the `item_model` component (1.21.4+)
  or a legacy `custom_model_data` fallback - never a magic number. The `assets/<ns>/items/<name>.json`
  **item definition** is a first-class value: `dp.model(name, Model)` is the flat single-model case,
  `dp.itemDefinition(name, ItemModel)` the full typed union (`values/item-model/` - `ItemModel`
  `model`/`composite`/`condition`/`select`/`range_dispatch`/`empty`/`special`, `TintSource`,
  `SpecialModel`, property-id enums, each with a `.raw()` escape). Both feed one `itemDefinitionDefs`
  registry that codegen serializes via `serializeItemDef`. `dp.blockModel`/`dp.blockState`
  are the block-side file mechanism (blockstate files _override an existing block's_ appearance -
  there is no vanilla "new block", so the custom-block _technique_ is spool policy, not core).

### Simulator (`src/core/sim/`)

`new Sim(buildDatapack(dp), { block, blockTags })` runs a built pack's commands without the game,
for tests: `load()`, `tick()` (tick functions, then any `schedule`d ones now due), `run(cmd)`, scores/storage/entities, `errors` for commands that
would fail in game. It reads rendered files, like the report. It covers the commands helix packs
emit and throws `unsupported` on anything else; extend it there, never in a consumer.
`/compute` follows the 26.3 jar: floats are 32-bit, int overflow / division by zero / a missing
score fails the command (stores 0) instead of wrapping. Scoreboard operations still wrap.
It enforces the command chain limit (`SimOptions.commandLimit`, default 65,536 like
`max_command_sequence_length`): each command run costs 1 per source, each `execute` clause 1,
each function call 1 (the `function` command itself is free), `return run` nothing. A chain
starts at `run()`, each tag member and each scheduled function; running out logs
`chain limit: ...` to `errors` and stops the chain, as the game does silently. These charges are
checked against the real server in `proof/tests/live/chain.test.ts`.

### Cost report NBT-read warnings (`src/core/report/cost/`)

`index.ts` is the entry; `analyze.ts` builds the report, `format.ts` prints it, and the wiki
lints live in `lints/` (`exact.ts` for every function, `tick.ts` for tick-reachable code).

`dp.report()` also lists every entity/block NBT read (`nbt=`, `data get`, `if data`,
`from entity|block`) reachable from `tick`, with its cadence read off helix's own clock
gates (`if score t<N> clock matches <k>`, nested gates by lcm). Faster than t5
(`NBT_READ_MIN_PERIOD`) -> `warnings`, unless `dp.allowNbtRead(fn, reason)` covers it; an
allow inherits down the call tree (so it covers `execute ... run` child functions). Static:
an event-driven function called from the tick tree looks per-tick - allow it where the
caller knows better.

It also runs the Minecraft Wiki's _Optimizing a data pack_ checks as `lints` (`WARN <rule>`,
identical findings in one function collapsed into `count`). **Exact** rules flag a line that has
an equivalent cheaper form and check every function: `vacuous-execute`, `fold-into-selector`
(`as <sel> if score|entity @s...` right after `as`, skipped across `limit`/`sort`),
`redundant-as` (an allowlist of multi-target commands), `macro-score-set`, `missing-type`
(bare `@e` in tick code is an unbounded scan instead), `constant-condition` (a `matches` check
on a fake player set earlier in the function; any call or other mention forgets the value) and
`group-execute` (>=3 consecutive lines sharing an `if`/`unless`-free execute prefix, >=2 when it scans). The last three
mirror the datapack-optimization VS Code extension. `duplicate-function` flags each set of private
functions whose command lines (comments ignored) match another function's, once per set: the fix is
building it once where it's made. `chain-limit` (`lints/chain.ts`) flags each entry function (tag
member, scheduled, public, or never called) whose worst case passes 65,536 commands, using the
Sim's charges; a guarded `return run` counts as one branch, so a dispatch tree costs its heaviest
path. A worst case where every guard passes can be unrealistic: `dp.allow` it with the reason. An allow on a function the entry calls counts that function as one call, so a plugin can vouch for its own loop (rigidbody's solver passes do). `hand-rolled-loop`
(`lints/loop.ts`) flags a function calling itself behind `if`/`unless` (not helix's own `while_N/pass_N`),
so it becomes `ctx.while`/`ctx.repeat` and helix can pick its form. **Tick-only**
rules: `nbt-write` (only fields a command can set: item/Rotation/Pos/Tags/effects/attributes),
`repeated-nbt-read` (`lints/repeat-read.ts`: 2+ `data get entity` of one target, keyed with the line's
`as`/`on` clauses, before a call or any other mention of it; fix with `sel.snapshot(storage)`),
`repeated-selector` (positional selectors are keyed by their execute context),
`poll-trigger` (stat objectives polled per player, `as @a[...]` in a fixed area, and
inventory-slot polls), and `fast-poll` (`lints/fast-poll.ts`: a guarded countdown taking 1 off every
tick, and an `if predicate` faster than every 10 ticks on a registered predicate that checks light
or weather; the predicate JSON comes from `dp.predicateDefs`, so hand-written predicate files
aren't seen). Presence checks (`if/unless entity @a[...]`) and `weapon.*` are
deliberately left out, since no trigger replaces them. Keep it precise: a false positive means
tightening the pattern. `dp.allow(rule, fn, why)` silences a rule for `fn` and what it calls,
using the same walk as `allowNbtRead`, which is now `allow("nbt-read", ...)`.
A function reached only behind an `if`/`unless` (clock gates aside) prints `up to every N
tick(s)`: the static period is a ceiling there, not a rate. `staleAllows` lists `dp.allow` calls
naming a function the pack doesn't have (after a rename it silently silences nothing).
`helix report --strict` fails on warnings, lints or stale allows.

### Debug source tracking (`src/core/debug/sources.ts`) - off by default

`new Datapack(name, version, target, { debug: { sources, comments } })` maps each rendered
command back to the TS line that authored it. The hook is `FunctionNode.push`: when a debug pack
has enabled capture (process-wide flag), the push reads the JS stack and stores a location keyed
by (parent function, node). Capture takes V8's structured frames (cheap) and formats the
source-mapped string only once per distinct author site (`bySite` memo) - formatting is what
costs, and a loop emitting thousands of commands from one line hits the memo. A call node is the callee's shared `FunctionNode`, so a location
can't live on the node itself. `generate.ts` sets `CodegenContext.current` per node, so every
line gets `ctx.sources[i]`. Validation runs first; then `comments` adds `# <loc>` lines, and
`dp.sourceMap` is indexed by **file line** (`undefined` on comment lines). Uses:

- the cost report's `↳ <loc>` on WARNs and `@e` scans
- `writeDatapack` writes `helix-sources.json` at the pack root, and deletes it when debug is off

Frames under helix are skipped. Other packages register with `ignoreSourceFrames(dir)`, with
two behaviours:

- plain (spool): a line is attributed to whoever called the plugin;
- `{ framework: true }` (twine): a line twine emits itself points at twine, not at the shared
  `DatapackFactory.create` call.

`*.test.ts` frames always count as the author. Both flags off means no capture and output
byte-identical to a normal build.

### JSON validation (`src/validate/`) - optional

`validateDatapack(dp, opts?)` checks the pack's emitted JSON resources against the _vanilla
schema_ for `dp.version.id`, returning `McdocDiagnostic[]` (`formatMcdocDiagnostics` pretty-prints).
It reads **rendered output** (`buildDatapack(dp)` -> temp datapack root), same stance as `dp.report()`,
never the AST - and is aimed at the `dp.registryFile(...)` raw-JSON seam (pass
`registryFilesOnly: true` to scope to just those; default validates every emitted `.json`, which also
cross-checks the typed builders).

- Backed by **Spyglass's mcdoc runtime** (`@spyglassmc/core` + `mcdoc` + `java-edition`) driving
  **misode's [vanilla-mcdoc](https://github.com/SpyglassMC/vanilla-mcdoc)** schemas. Version-awareness
  is real: `env.gameVersion` picks folder conventions (`loot_table` vs `loot_tables`), registry-set
  membership (from the mcmeta summary), and `#[since]`/`#[until]` field gating.
- These three packages are **optional `peerDependencies`, loaded via lazy `import()`** (not `optionalDependencies`, which npm installs by default and which pulled vulnerable `decompress` into every install) - the core compiler
  and all consumers never load Spyglass unless `validateDatapack` is actually called. It throws an
  install hint if they're absent.
- First run per version fetches vanilla-mcdoc + the mcmeta summary into `~/.cache/helix-mcdoc`
  (override with `cacheDir`); after that it's offline. Boot cost is ~12s **per call regardless**
  (parsing the full symbol set), so validate a whole pack in one call - the API boots the Spyglass
  project once and checks every file.

### Import-cycle constraint (don't break this)

Command files are imported by the frontend context mixins (which need their nodes), so a command file
**must stay leaf-importable**: it may import `ast/base`, `ast/selector`, `ast/score`, `values/`,
`ir/commandhandler`, `ir/command-builder`, `ir/generate`, and leaf `frontend/nodes/*` - but NOT
`codegen.ts` (drags the commands barrel) or `frontend/data.ts` (runs a `FunctionContext.prototype`
augmentation). That's why `generate*` lives in leaf `ir/generate.ts`, `NbtRef` in leaf
`frontend/nodes/nbt_ref.ts`, and `commandhandler.ts` imports `Datapack` as `import type`. Importing a
node would otherwise pull a `FunctionContext` augmentation before `FunctionContext` is defined.

- **`src/versions/`** - `profile.ts` (`VersionProfile`: id, dataVersion, pack spec, paths,
  registries, command tree), `load.ts`, `registry.ts` (runtime id validation), and the generated
  `profiles.ts` - one `loadProfile("<ver>.json")` const per supported version, rewritten by
  `scripts/versions.mjs sync` from `scripts/supported-versions.json`.

### Core invariant

Version data reaches handlers **only** through `ctx.datapack.version` (a.k.a. `ctx.version`) at call
time. Handlers are **stateless singletons**. Never pass a version into a handler constructor or
rebuild the handler map per version.

### Division of responsibility

- **Types / const namespaces** (e.g. `Blocks.stone`, `ItemDisplay`) = authoring ergonomics
  (autocomplete), sourced from the newest supported version as a superset.
- **Runtime registry validation** (`src/versions/registry.ts`, used in handlers like `give`) = the
  per-version correctness authority. Don't conflate the two.

## Version data pipeline (important)

- `scripts/versions.mjs sync` fetches Mojang-derived data from misode/mcmeta into
  `src/versions/data/*.json` - **gitignored, but shipped in the npm package** (`copy-data.mjs`
  copies it into `dist`), so users get it from `npm install` with no network step. `sync` runs
  before every build and test, and skips versions already present (so a normal build needs no
  network).
- 26.4 changed the command tree's shape (`argument: {type, ...}` instead of `parser`/`properties`,
  `brigadier:*` renamed `minecraft:*`, entity/score_holder options renamed). `fetchVersion` runs
  `scripts/normalize-commands.mjs` so every tree is stored in the old shape; a new
  `argument.type` or option rename goes there. 26.4+ arguments also carry `properties.context`.
- **Loot-context check** (`ir/lower/loot-context/`): from 26.4 the game won't load a function
  whose inline item modifier or `/compute` provider reads a loot-context param its command
  doesn't give (`apply_bonus` needs `tool`, `enchantment_level` its own param, ...). `buildTokens`
  calls the check when the matched argument has `properties.context` and the token carries its
  typed `input` (pass `arg(text, value)`). Conditions never fail: one needing a missing param is
  constant false and the element behind it is skipped, which the check mirrors. `contexts.ts`
  (from the jar's `--reports` `loot_context_requirements.json`, not in mcmeta) and `params.ts`
  (each type's `getRequiredParams` in the jar) must be refreshed on each Minecraft update.
- It also writes `src/versions/data/block-states.ts` (`scripts/block-states.mjs`): each block's
  state properties as a type, so `Block.X.state({...})` is checked. The mcmeta block summary is
  cached in `scripts/.cache/`; offline with no cache it writes an empty map and `.state()` stays
  loose.
- It also generates `src/versions/data/ids.ts` (the `Blocks`/`Items`/`Effects`/... const namespaces)
  - also gitignored, regenerated on every `sync`.
- **Consequence:** a fresh checkout shows IDE squiggles on `versions/data/*` imports until the first
  `npm run build`/`npm test`. This is expected.

## Generator landmines (`scripts/gen-commands.mjs`)

- It **rewrites every `src/core/commands/*.ts` and `index.ts`** on each run, unformatted, while
  the committed files are Prettier-formatted. Keep only the files your change touches (run
  `npx prettier --write` on them) and `git checkout` the rest, or the diff is thousands of lines.
- **`HAND_REFINED`** (currently `setblock`, `data`, `stopsound`, `summon`, `particle`, `playsound`) = hand-written command files it must keep,
  not overwrite. If you hand-write a command file, add it here or the next run destroys it.
- **`EFFECTS`** = what each generated command can do to entities, written into its
  `TreeCommandNode`'s traits (`{ effect, exits?, local? }`). Generation throws for a command
  missing from it, so a new Minecraft command must be classified; pick `MOVES` when unsure (it
  only costs grouping). `LOCAL` lists commands that act only on their entity arguments; add one
  only if it never reaches another entity or the world. `PLACED` lists commands that change
  only blocks at their position arguments, or nothing. Hand-refined and
  hand-written handlers pass their own `LineInfo` to `ctx.emit`.
- **`HAND_WRITTEN_ELSEWHERE`** = vanilla command names whose frontend is the sugar layer; not
  generated.
- **`EXTRA_HANDLERS`** = the sugar handler modules the barrel imports + registers.
- **`CONSOLE_ONLY`** = vanilla commands that are legal in a function but useless to a datapack
  (moderation, save/publish, profiling, chat); not generated.
- **`AUGMENT_ONLY`** = hand-written modules the barrel re-exports for their `ctx.<method>`
  augmentation but that register no handler.
- Each generated method gets a doc with its vanilla syntax and the supported versions that lack
  it; the `ctx.<cmd>()` entry also gets a one-line summary from `scripts/command-summaries.mjs`.
  Formatting: run prettier on the regenerated command files (committed ones are formatted).
- **`EXTRA_RESOURCE_TYPES`** = resource types `values/resource.generated.ts` must keep even when
  no _generated_ command argument names their registry. `RESOURCE_TYPES` is collected while
  rendering, so a registry used only by a `HAND_REFINED` file silently vanishes from the public
  API on the next run - that is how `EntityType` (only `summon` names `minecraft:entity_type`,
  and summon is hand-refined) disappeared once.
- **`PARSERS` must be fed on every Minecraft update.** A parser it doesn't know falls back to
  `string`, so a typed slot silently becomes a stringly one. 26.3 alone added five:
  `context_int_provider` / `context_float_provider` (`/compute`), `feature`, `slot_source`
  (the successor to `item_slot`/`item_slots`), and `swing_animation`. After a `versions.mjs sync`
  to a newer version, diff the **whole** `gen:commands` re-run, not just the new command's file.
- `commandHandlers` is built **lazily** via `createCommandHandlers()` (a function, not a top-level
  array) on purpose: sugar handlers import `codegen.ts`, which imports this barrel - eager
  construction would hit the import cycle before those classes initialise.

## Conventions

- **Target handles hang off the target.** If something can be both checked and changed, it's a
  noun handle on the `Selector` (or `Pos`): `ctx.self.slot(Slot.MAINHAND)`, `.attribute(attr)`,
  `.postEffects`, `.inventory`, `.tags`, `.effects`, `.gamemode`, `.advancements`, `.team`, `.recipes`, `.xp`, `.data`
  (entity NBT; `Pos.data` for block entities, `data.as(Factory).field` for one value), `.pos`/`.motion`/`.rotation`
  (`pos.set(Pos, turn?)` is `teleport`, `rotation.set/face` is `rotate`; `sel.snapshot(storage)` copies the NBT once and gives the same `pos`/`motion`/`rotation` views on the copy, since every entity read saves all its NBT), `.vehicle` (`ride`), `.health`
  (`damage`). Use a name that can't be read as a filter; the filters that clashed are
  `inGamemode`/`onTeam`. Checks (`has`/`is`) build on a `sel.copy()`, since filters change a selector in
  place. A check with no selector filter uses an inline `Predicate` in `ifPredicate` (1.20.5+);
  a predicate sees only the executor, so those are `@s`-only (`effects.has`). If there's nothing to read back (summon, particle), it stays `ctx.<cmd>()`, except verbs aimed at
  the selector, which are plain methods: `sel.kill()`, `sel.playSound` (`ctx.playsound` stays for
  every player in range and refuses a `to` option), `sel.sendMessage` (`tellraw`), `sendActionbar`,
  `sendTitle`, `showDialog`. Verbs take an optional `ctx` but emit into the ambient one, so don't pass it. Players-only verbs build through `Selector.buildPlayers`, which refuses
  `@e`/`@n` without `type=player`. A handle file builds its `TreeCommandNode` itself when the old
  generated command is gone (`tag`, `effect`, `gamemode`, `recipe`, `experience`, `rotate`, `teleport`, `ride`, `damage`, `kill` are in `HAND_WRITTEN_ELSEWHERE`), or calls
  `ctx.<cmd>()` when that command still has other verbs (`advancement`, `team`, `title`, `dialog`, `loot`).
  Handles on `Selector` are real class methods, not
  augmentations: once helix augments `Selector` itself, TS stops merging consumers'
  `declare module "@helix-mc/helix"` additions (spool's `holding`) through the named re-export, and the
  handle files would form an import cycle. `Pos.slot` is an augmentation (values can't import
  frontend), which is safe because `Pos` reaches the barrel through `export *`.
- **No hand-built command fragments in handlers ("typed concepts not strings").** Domain values -
  selectors, positions, blocks, items, nbt, ids - must be constructed via their typed value/builder
  classes (`Selector`, `Pos`, `Block`, `Nbt`, ...) and rendered through the IR (`renderArg(x, ctx.version)`),
  never string-interpolated (`@a[distance=..6]`, `0 64 0`, `{Health:20f}`, ...). If a handler needs a
  concept the typed API can't yet express, **add it to that API first** (e.g. `Selector.distance()`
  was added so `near_guard` didn't hand-build `@a[distance=..r]`), then compose it. The only allowed
  `raw(...)` is execute grammar the token validator can't follow past a redirect (see `execute/`
  / `near_guard.ts`) - and even then the embedded selectors/values are still rendered through their
  typed classes, only the `as`/`if entity`/`run` keywords are raw.
- Tests are colocated `*.test.ts` (vitest), excluded from `tsc` build. Pattern: build a `Datapack`
  with a real profile + `Dispatcher(createHandlerMap())` + `CodegenContext`, assert exact strings on
  `ctx.lines`.
- `tsconfig`: NodeNext ESM, strict, no `resolveJsonModule` (version data is loaded at runtime, not
  imported as JSON). Generate `.ts`, not JSON modules.

## Workflow notes

- Work happens on feature branches (current: `version-profiles`); main is `main`.
- Do not commit unless asked.

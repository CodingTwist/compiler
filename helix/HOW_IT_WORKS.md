# How the helix compiler works

helix turns TypeScript that describes game logic into a Minecraft datapack: `.mcfunction`
files, tag JSON, data-resource JSON and a `pack.mcmeta`, all rendered for one Minecraft version.

```text
author code --> FunctionContext --> AST nodes --> handlers --> lines + LineInfo --> passes --> files
               ctx.say(), ctx.if()   per function   per node     validated per version   optional   Map<path, text>
```

Nothing before the final write touches the disk. `buildDatapack(dp)` returns a
`Map<path, contents>` in memory, and `dp.writeDatapack(path)` syncs that map to a folder. This
split is why the same compiler runs in the docs playground in a browser.

## 1. The pack and its version

```ts
const dp = new Datapack("door", v26_3);
```

A `Datapack` (`src/core/ir/datapack/`) holds everything the author registers: functions, tags,
predicates, advancements, loot tables, recipes, biomes and so on. It is pinned to one
`VersionProfile` (`src/versions/`).

A profile is built from Mojang data (via misode/mcmeta) fetched by `scripts/versions.mjs sync`
into the `@helix-mc/data` package (`../data/versions/`, gitignored, published to npm). It carries:

- the pack format and folder names (`function` vs `functions`, singular vs plural tag folders)
- every registry (blocks, items, effects, ...) for id checks
- the Brigadier command tree, which validates every emitted line

Version data reaches the compiler only through `dp.version` at build time. Handlers are
stateless singletons and never take a version in their constructor.

## 2. Authoring builds an AST

```ts
dp.createFunction("open").build((ctx) => {
  ctx.say("Opening");
  ctx.if(score.greaterThan(20), (b) => b.say("High")).else((b) => b.say("Low"));
});
```

`build` gives the callback a `FunctionContext` (`src/core/frontend/context/`). Every `ctx.<cmd>()`
call pushes one AST node onto the function's `FunctionNode.nodes`. Nothing is rendered yet.

`FunctionContext` has no command methods of its own. Each command file in `src/core/commands/`
adds its method to `FunctionContext.prototype`, and the commands barrel imports them all. That
keeps each command (its builder, node and handler) in one file.

Commands come in two kinds:

| Kind                                                               | Where                                         | Node                      | Handler                             |
| ------------------------------------------------------------------ | --------------------------------------------- | ------------------------- | ----------------------------------- |
| Generated, 1:1 with vanilla (`fill`, `effect`, `tp`, ...)          | `scripts/gen-commands.mjs` -> `commands/*.ts` | a plain `TreeCommandNode` | the one shared `TreeCommandHandler` |
| Sugar (`say`, `tellraw`, `if`, `while`, score ops, `execute`, ...) | hand-written in `commands/`                   | its own node class        | its own handler                     |

Arguments are typed values (`Selector`, `Pos`, `Block`, `Item`, `Nbt`, `Score`) from
`src/core/values/` and `src/core/frontend/nodes/`. They are plain data and never read the
version, so the same value can render differently per version later.

Control-flow bodies (an `if` branch, a loop body) become child `FunctionNode`s named under the
parent, e.g. `zzzprivate/open/if_0`. Whether they stay separate files is decided later.

## 3. Codegen: nodes to lines

`buildDatapack` (`src/core/codegen/codegen.ts`) runs these steps in order:

1. `dp.runFinalizers()` emits any deferred authoring.
2. `generateFunction` (`src/core/ir/generate.ts`) runs for every function.
3. Tags, predicates, advancements, loot tables, item modifiers, recipes, enchantments, dialogs,
   biomes, registry tags and raw registry files are serialised to JSON in their version's folders.
4. If any errors were recorded, the build stops here.
5. The output passes run (section 5).
6. `pack.mcmeta` is added and the file map is returned.

### Dispatch

For each node, `Dispatcher.dispatch` (`src/core/ir/commandhandler.ts`) looks up a handler by
`node.type`, falling back to `TreeCommandHandler` for generated commands. The handler writes lines
into a `CodegenContext` with `ctx.emit(line, info)`.

Handlers never import each other. To render a child body, a handler dispatches it into a fresh
scratch `CodegenContext` with the same dispatcher. `generateRunTarget` then picks the form:

- one line: put inline after `run` (`execute if ... run say High`)
- several lines: committed as a child function, and the call is put inline
- no lines: `""`, and the parent drops its whole line

A body that is itself an `execute` chain is merged into the parent's clauses
(`execute A run execute B run c` becomes `execute A B run c`).

### Rendering values

Handlers render arguments with `renderArg(value, ctx.version)`. Every per-version decision about
a value lives in `src/core/ir/lower/`: selector syntax, NBT vs item components, text JSON, loot
and predicate JSON, biome fields that moved between versions. Values must not import from
`lower/`, so this is the only place a version can change how something reads.

### Validating

When a function is committed, every line is checked against the target version's command tree
(`command-validator.ts`). Lines from `ctx.native()` (Paper plugin calls) are exempt.

### Line info

Each emitted line carries a `LineInfo` (`src/core/ir/line-info.ts`): its leading `execute`
clauses, its effect on entities, which functions it calls, and whether it returns. Handlers fill
it from typed values, not by reading text. The output passes read `LineInfo`, so a line emitted
without it is "unknown" and no pass will move anything around it.

### Errors

A node, line or data definition that throws is recorded against the TypeScript line that made it,
and the build carries on. At the end one `HelixBuildError` lists every failure, so the author
sees them all at once. Version gates throw through `unsupported(what, since, version)`, e.g.
"X isn't supported until Minecraft Y".

## 4. Worked example: if / elif / else

```ts
ctx
  .if(s.greaterThan(20), (b) => {
    b.say("High");
    b.say("Very");
  })
  .elif(s.equal(4), (b) => {
    b.say("Medium");
    b.say("Four");
  })
  .else((b) => b.say("Low"));
```

```text
main                        function ns:zzzprivate/main/if_0_chain
zzzprivate/main/if_0_chain  execute if score ... matches 21.. run return run function .../if_0
                            execute if score ... matches 4 run return run function .../elif_0
                            say Low
```

`return run` stops at the first branch that matches, so no condition is tested after a body has
changed state. A lone `if` is a single `execute if ... run` line. With 16 or more ranges on one
score the chain becomes a binary search. On 1.20.1, which has no `return run`, the branch number
goes in a local score instead.

Loops work the same way: `LoopNode`'s handler picks the form at codegen time. A small fixed-count
loop is unrolled in place, a `while` becomes a function that calls itself, and a `while ... else`
becomes a pass and exit pair.

## 5. Output passes

These run on the rendered functions, in this order. Each can be turned off with
`optimize: { <name>: false }` on the `Datapack` or in `helix.config.ts`.

| Pass          | Folder                    | Does                                                                                                                                  |
| ------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `inline`      | `codegen/inline/`         | Splices private functions with one command, or with exactly one caller, into their callers                                            |
| `group`       | `codegen/group/`          | Moves 3+ consecutive lines sharing an `execute` prefix into one call, only when nothing in the run can change what the prefix selects |
| `dedupe`      | `codegen/dedupe.ts`       | Private functions with identical text share one file                                                                                  |
| `inferTypes`  | `codegen/infer-types.ts`  | Adds `type=` to `@e` when its tags only ever belong to one entity type                                                                |
| `internReads` | `codegen/intern-reads.ts` | Score reads used 2+ times in `/compute` go in one shared provider file                                                                |

Public functions, `load`/`tick` tag members, functions named from JSON or tags, and
`dp.keep(fn)` functions are never removed.

## 6. Writing to disk

`src/core/codegen/write/` is the only part of codegen that imports `fs`/`path`. `dp.writeDatapack`
reaches it through a dynamic import (so the method is `async`), builds, then syncs the output
folder: it writes only files whose content changed and deletes anything the build no longer
produces. `dp.writeResourcePack(path)` does the same for the separate `assets/` pack.

## Where the code lives

| Stage                                                   | Path (`helix/src/`)                                                         |
| ------------------------------------------------------- | --------------------------------------------------------------------------- |
| Version profiles and data                               | `versions/`                                                                 |
| Pack registry                                           | `core/ir/datapack/`                                                         |
| Author API (`FunctionContext`, `Selector`, `text`, ...) | `core/frontend/`                                                            |
| Typed values                                            | `core/values/`                                                              |
| Command nodes, builders and handlers                    | `core/commands/<cmd>.ts`                                                    |
| Node base classes                                       | `core/ir/node.ts`                                                           |
| Dispatch and line rendering                             | `core/ir/commandhandler.ts`, `core/ir/generate.ts`                          |
| Per-version rendering                                   | `core/ir/lower/`                                                            |
| Build and passes                                        | `core/codegen/`                                                             |
| Disk write                                              | `core/codegen/write/`                                                       |
| Cost report, simulator, debug sources                   | `core/report/`, `core/sim/`, `core/debug/`                                  |
| Entry points                                            | `index.ts` (Node), `browser.ts` (`helix/browser`), `public-api.ts` (shared) |

## Gotchas when changing the compiler

- **Import cycles.** Command files must stay leaf-importable: never import `codegen.ts` or
  `frontend/data.ts` from one. That's why `generate*` lives in `ir/generate.ts`.
- **Barrel exports.** A new command file needs `export *` in the commands barrel, or its
  `ctx.<cmd>` augmentation vanishes for spool and twine.
- **Stale `dist/`.** spool and twine read helix's built `dist/`. Run `npm run build` in helix after
  a change, and delete leftover files by hand after moving a file into a folder.
- **No hand-built command strings.** If a typed value can't express something, extend the value
  and its lowering in `ir/lower/`; don't interpolate a fragment.

See also: [PHILOSOPHY.md](PHILOSOPHY.md) for why helix stays un-opinionated, [CLAUDE.md](CLAUDE.md)
for the full internals reference, and `docs/guide/internals/` for the per-stage docs pages with
diagrams.

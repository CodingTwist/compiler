# CLAUDE.md - compiler

Orientation for the whole repo. This is a multi-package workspace for a TypeScript
**Minecraft-datapack compiler** and the layers built on it. Start here, then read the
`CLAUDE.md` inside whichever package you're working in - each one has its own.

## The three packages

They are siblings under `/home/sam/compiler`. They form a layered stack: each builds
**only on the public API of the one below**, and the split is deliberate - the core stays
un-opinionated, the opinions live in the upper layers.

| Package                    | Layer         | One line                                                                                   |
| -------------------------- | ------------- | ------------------------------------------------------------------------------------------ |
| [`helix`](helix/CLAUDE.md) | core compiler | AST -> IR -> `.mcfunction` + tag JSON, version-profile aware. **Mechanism, never policy.** |
| [`spool`](spool/CLAUDE.md) | conveniences  | Opt-in `KitPlugin`s composed from helix's public API. Nothing on by default.               |
| [`twine`](twine/CLAUDE.md) | framework     | The opinionated layer: NestJS-style module / area / lifecycle composition of a whole pack. |

The `helix` command lives beside them in [`cli`](cli/CLAUDE.md), so it can take
dependencies the compiler shouldn't. Packs add it as a dev dependency.

On npm they are `@helix-mc/helix`, `@helix-mc/spool`, `@helix-mc/twine` and `@helix-mc/cli`;
import them by those names everywhere, including `declare module` augmentations.

The governing stance: **helix is un-opinionated, twine is opinionated, spool is the opt-in
middle.** If something feels like a _shortcut_ or a _best practice_ rather than a
primitive, it does not belong in helix - push it up to spool or twine. See
[helix/PHILOSOPHY.md](helix/PHILOSOPHY.md) for the why.

## How they link (read this before debugging stale types)

`spool`, `twine` and `cli` list helix (and twine lists spool) twice: a `peerDependency`
(`^<version>`, what npm installs, so a pack has one helix copy for `instanceof` and type
augmentation) and a `file:../<pkg>` devDependency (the local link). They consume the
**built `dist/`**, symlinked into `node_modules`, not the source. So:

- After changing a package's source, **`npm run build` it** before any consumer sees the
  new types/behaviour. A stale `dist/` silently hides breaking changes.
- Build downward-up: helix first, then spool, then twine.
- On a minor version bump (0.1 -> 0.2), bump the peer ranges too, or the local link stops
  satisfying them.
- `npm pack` / `npm publish` run `prepack` (clean + build). helix's tarball includes the
  Minecraft version JSON (fetched at build, gitignored), so users need no network step. Check
  a release with `npm pack` and an install of the tarballs into an empty folder.

## Conventions shared across every package

- **Typed concepts, not strings.** Build domain values with their typed classes
  (`Selector`, `Pos`, `Block`, `Item`, `Nbt`, `Id`, `Score`) and let helix's IR render
  them per version - never string-interpolate command fragments. If the typed API can't yet
  express a concept, **add it to the API first**, then compose. The only sanctioned raw
  JSON is data resources via `dp.registryFile(...)`.
- **Pack code reads as game logic; helix does the commands.** Say what happens
  (`slot.has(item)`, `slot.replace(otherSlot)`, `bow.edit((d) => d.mag.slot(n).take(1))`,
  `ctx.if(...).elif(...).else(...)`, `and`/`or`/`not`) and let helix choose the commands. These
  mean a verb is missing, so add it to helix first: raw `execute` chains for a condition,
  `returnRun` standing in for if/else, score round trips to change NBT, storage copies by hand,
  and a registered item modifier used once (pass the `ItemModifier` inline). Raw chains stay
  only where they are the point: a ported datapack, or `store` maths into NBT. `helix report`
  warns on these as `plumbing` when author code calls them directly; silence a deliberate
  one with `ctx.allow("plumbing", why)`.
- **Advancement triggers before tick polling.** For anything a _player_ does (use/consume
  an item, hurt/kill an entity, place a block, enter an area, inventory change...), reach
  for an advancement trigger (helix `Trigger.*` + `dp.advancement`) before a tick/`@On`
  poll. Triggers are native event listeners: zero commands when nothing happens, vs. a
  poll's selector every tick (the Minecraft Wiki's optimization tutorial recommends them over `@a`
  polling; no published benchmark numbers exist). Caveats: the reward function must
  `advancement revoke` itself to re-arm; per-player only, so absence ("nobody near"),
  entity-only events, scores and timers still need a poll; `location` is checked ~once
  a second per player (<=1s latency) and matches a box, not a radius. If `Trigger` lacks
  the event you need, add it to helix first.
- **Poll only as fast as the thing changes.** Every tick is for inputs that can last one tick
  (a jump press, letting go of sneak, a held key). Everything else goes on twine's cadences:
  `@Every(ticks)` on a module method, or `opts.every` / the module's `tickEvery`. That covers
  cooldowns (take off the period each run), HUD meters (the actionbar stays up about 3s),
  light levels and slow refills. Leave `phase` out: twine spreads gates so they don't share a
  tick. Example: lab `engineer/gear` splits into `tick` (inputs), `timers` (every 4) and `slow`
  (every 20). `helix report` warns on the two common misses as `fast-poll`: a countdown taking
  1 off every tick, and a light or weather predicate polled faster than every 10 ticks.
- **One file, one job.** A feature with more than one job is a folder whose `index.ts` is
  the entry point: a short header saying what it is, then its exports. Behind it, files are
  named by role (`types.ts`, `analyze.ts`, `format.ts`, ...) and stay under ~150 lines. Tests
  sit beside the file they test. Generated files are exempt. Examples:
  `helix/src/core/report/cost/`, `helix/src/core/values/predicate/`, `twine/src/mob/`,
  `spool/src/plugins/<name>/`.
- **No single-letter names.** A name says what the value is: `track`, `toFrog`, `asSpear`.
  Only `i`/`j` as bare counters and `x`/`y`/`z` as coordinates may be one letter. Contexts
  are `as<Who>[<Case>]`, never `ctx`/`c`/`b`; leave unused parameters out. Full table:
  [lab STYLE.md](../compiler_projects/lab/STYLE.md#names).
- **Tests are colocated `*.test.ts`** (vitest), excluded from the `tsc` build.
- Don't commit unless asked.

## Where to go next

Each package's `CLAUDE.md` covers how to work inside it. helix's also holds the deep
compiler internals (the command-handler architecture, the import-cycle constraint, the
generator landmines, the version-data pipeline).

## VS Code extension (`vscode/`)

Shows `dp.report()` findings as editor warnings on the TS line that emitted them. Separate
sibling like `docs/`. On save of a `.ts` file (or "Helix: Run Report") it runs
`helix report --json` in the nearest folder with a `helix.config.ts` and maps each finding's
`source` to a diagnostic; build errors (unsupported features, ids the version lacks) show as
errors on their line. Findings with no source, sources inside a library (`@twine/...`) and stale
allows go on the config's first line. A failed build logs to the "Helix" output channel and keeps the old diagnostics. New lints
need no extension changes. Install:

```sh
cd vscode && npm install && npm run build
ln -s "$PWD" ~/.vscode/extensions/helix-report   # then reload the window
```

## Real-server tests (`proof/`)

Runs a pack in a headless vanilla server so game behaviour is checked against the real game.
No assertion goes through a command: a small Java agent compiled against the (deobfuscated)
26.3 server jar reads live objects, and both modes run under vanilla's own `GameTestServer`.
Write tests in TypeScript (`useServer(dp)` -> `mc.tick/cmd/fn/entities/block/score`, `npm test`)
or in Java as `@Test` methods on `GameTestHelper` (`npm run test:mc`).
See [proof/CLAUDE.md](proof/CLAUDE.md).

## Docs site

`docs/` is a VitePress site (guide + curated examples + a TypeDoc-generated API
reference for helix/spool/twine). It's a separate sibling, not part of the layered
stack - see [docs/index.md](docs/index.md) for the pitch. To run it locally:

```sh
cd docs && npm install
npm run gen:api   # regenerates docs/api/* from current source (build helix first)
npm run dev
```

### Live playground (`/playground`)

An in-browser page where visitors edit helix code and see the compiled datapack
update live - the real compiler running client-side, no server. It relies on
helix's **`helix/browser`** entry (the disk-free public API; see
[helix/CLAUDE.md](helix/CLAUDE.md)) so **helix must be built first**
(`npm --prefix helix run build`) before the docs build. `npm run gen:playground`
(run automatically by `dev`/`build`) copies two assets, both derived from helix's
`dist/`, into git-ignored `docs/public/`: the version-data JSON (fetched at runtime
and turned into a profile via `profileFromRaw`, since the browser can't read them
from disk) and `helix-types.json` (all of helix's `.d.ts`, fed to Monaco for
autocomplete). The pieces:

- `.vitepress/playground/bundle.mjs` - bundles the user's files (relative imports
  between them, `helix` left to a supplied `require`) with `esbuild-wasm` and returns
  `main.ts`'s top-level `dp`. Shared by `run.ts` (browser) and the build-time
  `plugins/compile-runner.mjs`, so a docs block and the playground compile the same way.
  Docs blocks split into files with `// @filename: x.ts` lines.
- `.vitepress/playground/run.ts` - the browser side: bundles, runs against
  `helix/browser` (its exports also injected as free names, so import-less code works),
  returns `buildDatapack`'s files.
- `.vitepress/theme/Playground.vue` + `monaco-setup.ts` - Monaco editor (one model per
  file tab, so TS resolves imports between them) + output panes. Share links are
  `#files=` (JSON of all files); old `#code=` links open as `main.ts`. **Client-only** (Monaco/esbuild-wasm never run in SSR - dynamic-imported
  from `onMounted`, and used behind `<ClientOnly>` on the page).
- `config.ts` aliases the Node built-ins (`fs`/`path`/`zlib`) to an empty stub:
  helix's pure path never imports them, but its dynamic-imported disk-writer chunk
  references them - the stub satisfies the bundler for that never-run code.

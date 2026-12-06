# CLAUDE.md - helix-cli

The `helix` command (`bin/helix.mjs`, `src/`): build, dev, report, profile, validate a pack from
its `helix.config.ts`. Its own package so it can take dependencies (Ink, React) that packs using
helix shouldn't get. It uses helix only through `helix` and `helix/internal`; if it needs
something else, export it from `helix/internal` (see `hasAssets`), don't reach into helix's files.

Packs add it as a dev dependency (`"helix-cli": "file:<path>/compiler/cli"`) and keep `helix ...`
scripts. Build helix first, then `npm run build` here.

```sh
npm run build        # tsc -> dist/
npx vitest run       # load, minecraft, world-load and TUI tests
```

Packs don't create or write a Datapack themselves. A pack has a `helix.config.ts`
(`defineConfig({ name, version, entry, targets?, out: { datapack, resourcePack? }, world?, debug?, packs? })`)
and an entry whose default export is `definePack((dp, build) => ...)`. `loadPack` (`src/load.ts`) loads
`.env` beside the config, imports both, and creates one `Datapack` per pack per target (`-<target>` output
suffix for non-vanilla; an `out.datapack` ending in `.zip` is zipped; `debug` only in dev). `packs` are
extra packs with their own `name` (namespace) and `entry`, written beside the main one with no resource
pack; `dev` ones are skipped in prod, and `--pack <name>` builds only the named ones. Commands (`src/run.ts`, flags via `util.parseArgs`):
`build [--prod]`, `dev` (build under `tsx watch`), `report [--strict] [--json]` (`--json` forces `debug.sources`, prints `{ root, packs: [{ target,
errors, lints, warnings, staleAllows }] }` as the only stdout line - pack `console.log`s go to stderr - for
the `vscode/` extension; a failed build still prints, with each `errors` entry's `source` line, and exits 1), `profile [dump.json]`
(newest `<world>/helix-profile/profile-*.json` via `latestProfile` in `report/profile-file.ts`; world defaults to two above
`out.datapack`), `validate`. Builds print only the output path - reporting is opt-in. The one
exception: a build that changes files `/reload` can't load (enchantments, damage types, worldgen...;
`src/world-load.ts` lists the reloadable kinds, so add one there if it reloads) warns to rejoin the world.

- The bin **re-execs itself under tsx's CLI** (`HELIX_CLI_CHILD`). Don't swap that for
  `tsx/esm/api` `register()`/`tsImport` in-process: on Node 20, `register()` hits
  `ERR_REQUIRE_CYCLE_MODULE` and a second namespaced `tsImport` breaks. `tsx` is a runtime dependency.
- `loadPack` itself is a plain `import()`, so it only works under a TS-capable loader (the bin, vitest).

## Reports (`src/report/`)

helix analyses (`dp.report()`, `dp.profileReport(dump)` return data); this package prints.
`cost.ts` and `profile.ts` format those reports for a terminal, and `profile-file.ts` finds the
mod's dumps on disk. Test the text here against report objects. Test the analysis in helix.

## TUI (`src/tui/`)

Ink. `helix report` and `helix profile` open one app (`App.tsx`) on their view; `v` switches, and each
view's state lives outside React so it is kept. `--plain`, `--strict`, pipes and more than one pack print
instead. `report/` groups the cost report's findings by rule + TS line, the pack's own before libraries
(`@twine/...`); `profile/` walks a /helixprof dump. Each view has `model.ts` (rows, pure), `nav.ts`
(`press(state, key, ...)`: Enter pushes a screen, Esc pops it, tabs switch only at the top) and `view.tsx`.
Shared: `keys.ts` (key names, cursor), `layout.ts` (size, `fit`), `open-source.ts` (the `o` key).
`index.tsx` loads dumps, follows new ones and computes the report on first view. Test keys through
`press`, the screen through `ink-testing-library` (see `report/report.test.tsx`).

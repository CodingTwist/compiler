# Design philosophy

The governing principles for this compiler. `CLAUDE.md` documents _how the code is
wired_; this file documents _what we are trying to be_ and the rules that protect it.
When a change conflicts with one of these principles, the change is wrong - fix the
change, not the principle. If a principle genuinely needs to bend, edit this file in the
same PR and say why.

## The one idea: source is concepts, not strings

The whole point of compiling a datapack from TypeScript - rather than just writing
`.mcfunction` files by hand - is that the compiler can _understand_ what you wrote and
emit correct, version-specific output from it. That only works if the author programs
with **typed domain concepts**, not with strings.

This is already the rationale behind the value layer
([src/core/values/value.ts](src/core/values/value.ts)):

> A value is input only; the IR (`ir/lower/`) renders it for each version - **the author
> programs with the concept, not the string.**

A `Selector` object knows it is a selector. The compiler can validate it, render it
differently for different versions, and refactor it. A `string` like
`"@e[tag=cog_0,limit=1]"` is an opaque blob: the compiler cannot check it, cannot
re-target it for another version, and cannot tell it apart from any other text. **Every
string accepted where a concept belongs forfeits the entire reason this compiler
exists.** That is the failure mode the rest of this document defends against.

## Principle 1 - Typed objects, not strings (hard rule)

Every author-facing argument that _denotes a domain concept_ MUST be the typed object
for that concept. Never a bare `string`, and never a `Concept | string` union.

Concepts in scope: selectors, resource locations, NBT, NBT paths, positions, blocks,
items, score targets, objectives, tag names, enchantment ids - and any future concept
of the same shape.

**Reuse the existing value/builder types; do not invent parallel ones:**

| Concept                                  | Type                                                  | Location                                                                                                                              |
| ---------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Selector                                 | `Selector`                                            | [src/core/frontend/nodes/selector/](src/core/frontend/nodes/selector/)                                                                |
| Resource location (generic)              | `Id` / `IdValue`                                      | [src/core/values/id.ts](src/core/values/id.ts)                                                                                        |
| Registry entry (biome, enchantment, ...) | `Biome`, `Enchantment`, ... - branded `ResourceId<R>` | [src/core/values/resource.ts](src/core/values/resource.ts) + generated [resource.generated.ts](src/core/values/resource.generated.ts) |
| NBT + NBT path                           | `Nbt` / `NbtPath`                                     | [src/core/values/nbt/](src/core/values/nbt/)                                                                                          |
| Position                                 | `Pos`                                                 | [src/core/values/pos.ts](src/core/values/pos.ts)                                                                                      |
| Block                                    | `Block`                                               | [src/core/values/block.ts](src/core/values/block.ts)                                                                                  |
| Item                                     | `Item`                                                | [src/core/values/item/](src/core/values/item/)                                                                                        |

**Don't flatten distinct concepts to a generic type either.** A `biome` argument is
`Biome`, not `Id`; an `enchantment` is `Enchantment`. The Brigadier tree records the
registry each resource arg targets (`properties.registry`), so the generator mints one
branded `ResourceId<R>` per registry - a generic `Id` on a registry-specific slot is the
same cop-out as a `string`, just one level up.

**The `| string` escape hatch is the anti-pattern, not a feature.**
[`ArgInput`](src/core/values/value.ts) is currently
`CommandValue | LoweredValue | string | number | boolean`; the `string` arm exists for convenience and
it is exactly what this principle is fighting. It must **shrink over time, never grow**.
The target end-state is an `ArgInput` with no concept-replacing `string` arm.

**Missing a type is not a license to accept a string.** Where no concept type exists yet
(`ScoreTarget`, `TagName`, `EnchantmentId` today), the rule is _create the type_, then
use it - not fall back to `string`.

## Principle 2 - Layer separation: Frontend and IR must not touch

The pipeline is **Frontend -> Commands -> IR -> Codegen**, and dependencies flow one way.

- **Frontend** ([src/core/frontend/](src/core/frontend/)) is the author-facing fluent
  API. It builds nodes; it does not know how they are rendered.
- **IR** ([src/core/ir/](src/core/ir/)) is the shared node vocabulary, the dispatcher,
  and codegen infrastructure. It must **never** import or reach back into the frontend.
- Each command's node + builder + handler co-locate in
  [src/core/commands/`<cmd>`.ts](src/core/commands/).

There are no back-edges from IR into the frontend. Command files must stay
leaf-importable so the frontend can import their nodes without dragging a
`FunctionContext` augmentation through an import cycle. The concrete dependency rules and
the import-cycle constraint that enforce this are in
[CLAUDE.md](CLAUDE.md) ("Import-cycle constraint"); treat them as the mechanical
expression of this principle.

## Principle 3 - The IR is pure: it builds the AST, nothing else

Constructing IR nodes produces **data only**. No I/O, no global mutation, no version
branching at construction time. Building the same source twice builds the same tree.

- Version data reaches handlers **only** at codegen, through `ctx.datapack.version`.
  Handlers are **stateless singletons** - never pass a version into a handler
  constructor, never rebuild the handler map per version (see "Core invariant" in
  [CLAUDE.md](CLAUDE.md)).
- Values (`src/core/values/`) and the frontend are **input**: they hold what the author
  asked for and never look at a version. A concept whose output differs by version is
  plain data (often a `LoweredValue` with a `kind` tag), not a closure over the version.
- The IR picks what each version gets. Every version decision lives in
  [src/core/ir/lower/](src/core/ir/lower/) (`renderValue`, `advancementJson`,
  `predicateJson`, `lowerNbt`, ...), or in a handler. The `no-restricted-imports` lint
  stops `values/` and `frontend/` importing the version profile.
- `CommandValue.render()` takes no version; it is only for values that read the same on
  every version (`Id`, `Pos`, `Range`, `NbtPath`, ...).
- The AST is the same for every version. A node never changes shape because of the
  target; the handler lowers it differently instead (e.g. `if` branch locals are
  allocated before codegen only when the target lacks `return run`).
- Corollary: no validation and no string emission at authoring time. Both are deferred
  to codegen, where the target version is known.

This is _why_ Principle 1 matters: a concept can only be rendered correctly per version
if it reached codegen as a concept. A string baked in at authoring time has already
thrown that away.

## Audit - current violations of Principle 1

These are known string-typed APIs that break Principle 1. They are recorded here as a
cleanup backlog; fix them in later passes and tick them off. **Do not add new entries to
this list - new code must comply.**

- [x] [src/core/display/frames.ts:49](src/core/display/frames.ts#L49) - was a selector
      built by string interpolation; now uses the `Selector` builder.
- [x] [src/core/commands/data/args.ts](src/core/commands/data/args.ts) - `DataArgs`
      `| string` arms removed; concept-only.
- [x] All generated command builders (`teleport`, ...) - the `| string` / `| number`
      escape-hatch arms were removed at the source in
      [scripts/gen-commands.mjs](scripts/gen-commands.mjs) (the `PARSERS` map) and the
      78 files regenerated. Hand-refined `setblock` tightened to match.
- [x] Display-layer callers of the tightened builders (`src/core/display/{clip,slide,effect}.ts`,
      `src/core/values/display/`) updated to pass objects: selectors via the
      `Selector` builder, function ids via `FunctionId`, structure ids via `Id`,
      entity types via `EntityType`, schedule delays via `Time`. The legacy
      `Pos | string` author inputs are coerced at the boundary with `Pos.raw(...)`
      ([src/core/values/pos.ts](src/core/values/pos.ts)) rather than leaking strings
      into the strict command API.
- [x] [src/core/frontend/data.ts](src/core/frontend/data.ts) - the `ctx.data()` /
      `storage`/`entity`/`block` sugar (the frontend twin of `commands/data/`) had
      `| string` on every verb (`NbtPath | string`, `Selector | string`, `Pos | string`,
      `Id | string`, `Nbt | string`); all tightened to the concept type.
- [x] `atEntity` (now a clause on [src/core/commands/execute/](src/core/commands/execute/)) and
      [src/core/commands/near_guard.ts](src/core/commands/near_guard.ts) - the
      `atEntity`/`whenPlayerNear` sugar took raw selector/position strings; now
      `Selector` and `Pos`. (Handlers render via `renderArg(x, version)`.)
- [x] [src/core/values/paths.ts](src/core/values/paths.ts) - the `Path.*` curated NBT-path
      constants were bare strings; each is now a real `NbtPath`, so they drop straight
      into the typed `data` API (free-form paths use `NbtPath("...")`).
- [ ] [src/core/commands/tag.ts:14](src/core/commands/tag.ts#L14),
      [:24](src/core/commands/tag.ts#L24) - tag name is a bare `string`; introduce a
      `TagName` type. **Blocked on the generator:** `tag.ts` is regenerated from the
      Brigadier tree, where the name arg is an undistinguished `brigadier:string`, so
      the fix belongs in `scripts/gen-commands.mjs` (a per-command arg-type override
      mapping that slot to `TagName`), not the generated file.
- [x] [src/core/frontend/nodes/score.ts](src/core/frontend/nodes/score.ts) -
      `Score.target` (and `Objective.score`) was a `string`; now a
      [`ScoreTarget`](src/core/values/score_target.ts) (selector or fake-player name).
      The IR score nodes (`score_set/add/remove`, `score_range`/`score_compare`,
      `store_score`, `score_set_score`) carry `ScoreTarget` through to codegen and
      render via `renderArg(x, version)`.
- [x] [src/core/frontend/nodes/inventory.ts](src/core/frontend/nodes/inventory.ts) - `inventory.give`'s
      `item: ItemSpec | string` is now `ItemSpec | Item`; `ItemSpec.id` is an `Item`
      and `enchantments` keys on the branded `Enchantment` resource type (reusing the
      existing registry type rather than minting a parallel `EnchantmentId`). Item id
      and enchantment ids render at codegen.
- [ ] [src/core/values/value.ts:17](src/core/values/value.ts#L17) - `ArgInput`'s
      `string` arm, the root escape hatch. Removing this is the end-state that closes
      out the rest of the list.

# Twine - the framework

`twine` is the **opinionated framework layer**: a NestJS-style module/area/lifecycle
system for composing a whole datapack out of features. It sits above `helix` (the
un-opinionated compiler) and `spool` (conveniences) and owns _project composition_ -
which features are enabled, how they nest, and when their behaviour runs.

Where helix deliberately refuses to dictate structure, twine **is** the structure: a
feature is a decorated module, modules form a tree, lifecycle runs through fixed hooks,
and area ancestry gates tick cost.

## Modules

A feature is a **module** - a class decorated with `@Module({ name, area?,
activeByDefault?, imports?, env? })`. The app is a tree of modules wired through
`imports`, and `DatapackFactory.create(RootModule, opts)` walks the enabled tree and
emits one `Datapack`. A module **not reachable through `imports` is never constructed
and emits nothing** - that's the compile-time disable.

## The module lifecycle

A module may implement any of:

- `register(dp)` - one-off build-time setup (objectives, standalone functions,
  structures).
- `onLoad(ctx)` - appended to the shared `load` function; always runs.
- `onTick(ctx)` - appended to the shared `tick` function, but only reached while every
  `area` ancestor is active. Put per-tick work here.
- `onActivate(ctx)` / `onDeactivate(ctx)` - edge functions for an `area` module (e.g.
  summon/despawn a level's entities).

An `area: true` module gates its subtree's tick cost behind a presence/region check -
the parent's single `active` check skips the whole subtree for free when dormant.

## One owned tick entry

helix auto-tags every function created with the `tick` tag into vanilla
`minecraft:tick`. twine collapses that to a single owned entry: `consolidateTick(dp)`
(run automatically at the end of `DatapackFactory.create`) untags every other member and
routes the whole pack's per-tick work through one traceable, gateable list.

## Custom items

An item is a class decorated with `@CustomItem`, like a module. Its methods are
its behaviours (`onUse`, `onAttack`, `onHeldTick`, `onRightClick`, `onTap`), and
it can take mods fitted at a bench. Put it in `imports` like any module.

```ts
@CustomItem({ name: "frost_wand", item: Item.STICK.named("Frost Wand") })
export class FrostWand implements ItemHooks {
  onUse(ctx: FunctionContext) {
    ctx.effect().give(ctx.self, MobEffect.GLOWING, 5);
  }
}
```

Any module reads an item's parts with `itemOf(dp, FrostWand)`: the item, the item
with mods on (`stack("scope")`), a mod (`mod(id)`), the bench placer, and the
public `<name>/give`. Items register before other modules, so this works from any
`register`, which is what gives and shops need.

## State machines

`StateMachine` is a small typed helper for per-entity/per-player state built on helix
`Objective`s, for features that need explicit states and transitions rather than ad-hoc
scoreboard flags.

## Full API reference

See the generated [twine API reference](/api/twine/) for `Module`, `DatapackFactory`,
`CustomItem`, `itemOf`, `StateMachine`, and the rest of the public surface.

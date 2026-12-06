# CLAUDE.md - spool

Working notes for **spool**. See the root [helix/CLAUDE.md](../helix/CLAUDE.md) for the
compiler core and the package layout.

## What this is

`spool` is the **convenience layer**: handy, composed helpers built on top of helix's
public API. It's the opt-in middle ground between the bare compiler (`helix`) and the
opinionated framework (`twine`). Nothing here is on by default - you pull in only the
pieces you want.

## The one rule

Build **only on helix's public API**. No `helix/dist/core/...` deep imports, no
`new XxxNode`, no IR poking. If you need a primitive that isn't public, add it to helix
first, then compose it here.

## How a plugin works

Every feature is a **`KitPlugin`** - `{ name, deps?, install() }` (see
[src/plugin.ts](src/plugin.ts)):

- A plugin is **inert** until you turn it on. Importing it does nothing at runtime.
- You turn it on with `installKit([...])`.
- `install()` adds the plugin's method to a shared helix prototype (e.g.
  `Datapack.prototype.playerMotion`). It runs **once, ever** - the kit guarantees that.

### Do plugins interfere?

No. Each plugin adds its **own** method under its **own** name, and the kit in
[src/kit.ts](src/kit.ts) dedupes by `name` and orders by `deps`, so the same plugin can
never install twice and two plugins can't fight over one method. The only shared surface
is the helix prototype, and each plugin only ever writes its own slot on it.

> Naming note: nothing here is called "the registry." The `entity_set` plugin gives you
> `dp.entitySet(name)` -> `EntitySet` (a tagged `@e[tag=...]` set so you avoid scanning every
> entity), and [src/kit.ts](src/kit.ts) is the **installer**. The word "registry" is
> reserved for helix's `dp.registryFile(...)` (raw registry-resource JSON) - keep them
> distinct.

## Layout

- [src/plugin.ts](src/plugin.ts) - the `KitPlugin` shape.
- [src/kit.ts](src/kit.ts) - the installer: `installKit([...])`.
- [src/index.ts](src/index.ts) - the barrel. Exports the contract + each plugin's result
  **type** (e.g. `PlayerMotion`). Importing it turns on **nothing** - type-only by design.
- [src/plugins/](src/plugins/) - **one directory per plugin**, each a self-contained
  `plugins/<name>/` folder whose `index.ts` is the plugin entry (the `KitPlugin` + its
  `declare module` augmentation). Current: `holding`, `clip`, `entity_set`, `native`,
  `player_motion`, `gui` and more. Plugins that are per-use values rather than methods (`locator`, `hud`,
  `rig`, `mob`, `difficulty`, `sequence`, `item_event`, `hidden_carts`, `hand_swap`, `mods`) skip the `KitPlugin` and export plain functions. A plugin's
  whole implementation - engine code, concern files, its own `*.test.ts` - lives inside its folder and nowhere else, so the folder is the unit you
  read, move, or delete. There are **no flat files** under `plugins/` - a loose file
  would not resolve through the `./plugins/*` -> `*/index.js` subpath mapping.

## Using it

```ts
import { installKit } from "@helix-mc/spool";
import { holding } from "@helix-mc/spool/plugins/holding";

installKit([holding]); // now dp/Selector have the holding helpers
```

Consumers import from a plugin's **subpath** - `@helix-mc/spool/plugins/<name>` resolves to
`plugins/<name>/index.ts` via the `./plugins/*` -> `dist/plugins/*/index.js` mapping in
[package.json](package.json). The folder is invisible from the outside: the import path is
just the plugin name.

**Adding a plugin:** create `src/plugins/<name>/index.ts`, export a `KitPlugin`, and if it
returns a handle, export that handle's **type** from `src/index.ts`. There is no central
registry to update - the subpath mapping picks the folder up on its own. Build only on
helix's public API.

**A multi-file plugin** keeps every extra file inside its own folder. `player_motion` is
the reference (and mirrors the `lab` timebubble module style): `index.ts` is the thin
entry (public type + `KitPlugin` + orchestration), `context.ts` holds the shared state
every helper reads, then one file per concern (`resources.ts`, `init.ts`, `store.ts`,
`launch.ts`, `math.ts`, `api.ts`). `clip` is the same shape - `index.ts` installs the
plugin and the rest of the folder is its private animation engine. Consumers still import
only the `<name>` subpath; the split is internal.

### Custom mobs: `rig`, `mob`, `difficulty`

A real vanilla mob (AI, damage, death) wearing a helix `Display` rig, summoned separately and
joined with `ride mount`. `plugins/rig` owns what riding doesn't give you, and works for any
vehicle, not just mobs:

- **Yaw:** every rig member keeps its own rotation, so each is turned from _its own_ mob, yaw
  only (a copied pitch tilts the model). 1.21.2+ uses `rotate`; older versions copy
  `Rotation[0]` through NBT.
- **Hit relay:** hits on the model's `interaction` hitbox become damage on the mob, tested with
  `if function <name>/attacked` (`on attacker`), not an NBT read.
- **Orphans:** a killed vehicle only _dismounts_ its passengers and nothing can test "has a
  vehicle", so rigs are found by mark-and-sweep (`markOrphans`, `claim` as each live
  vehicle, `sweep`), which the mob runs in `wake`.
- A riding rig sits at the mount point (`height * 0.75` up); `Display.offset(...)` cancels it.

`plugins/mob` builds on the rig: `defineMob(nbt, model)...build(name)` returns a `Mob` (`emit/`
holds one file per emitted job). The caller runs `mob.register(dp, fn?)`, `mob.wake` once a second
and `mob.tick(ctx)` every `tickEvery`; twine's `toModule` does all three.

**Idle cost is a score check.** `<name>/wake` runs once a second: it tags mobs within
`wakeRange` (default 48) of a player `<name>.awake`, keeps mid-gesture or mid-state mobs awake
as `<name>.finishing` (they finish, but no `when` fires), stores the count in `#awake`, and
sweeps orphans. The per-tick poll is one `if score #awake` into `<name>/tick_one`, where
everything is written against `@s`: the author's `.onTick`, the state dispatch, each gesture's
fall and `<gesture>_clock`, the triggers, the yaw copy, and the hit relay.

**Every check is written once, by the plugin.** A rule for mob codegen, and for authors:

- **wake:** one `as <mobs>` scan into `wake_one`, then one `at @a as <mobs>[distance]` scan into
  `wake_near`.
- **triggers:** all gesture triggers sit behind one `unless finishing` check (`<name>/triggers`).
- **animation steps:** a sequence's steps are one `dispatchScore` on the clock (`<g>_pose` ->
  `<g>_step_<k>`), with no per-member `as @s[scores=...]`.
- **states:** a multi-phase mob uses `.states({ name: { polls?, onEnter?, tick?, onDone?, then? } })`,
  never hand-rolled tags that each line re-checks. The index lives in `<name>.state` and
  `tick_one` checks it once; `<name>/state` dispatches on a `#<name>_state` copy so entering a
  later state can't also run it this poll; a timed state counts `<name>.state_t` down
  (`mob.clock`). Every body gets `mob.enter/leave`; state names are typed when `.states()` is
  declared first.

**Gestures** (`.gesture(name, {...})`) snap members to a rotation about a pivot and let the
display's interpolation carry them back to rest, which comes from `model.members()` so a pose
can't drift from what was summoned. An array `rotate` is a sequence stepped off the mob's own
`<mob>.<gesture>` cooldown (so each mob animates independently). `tilt` turns orientation only.
`onFire` is the author's hit (vanilla has no contact event); the trigger is the author's
`Detector`. One cooldown **per gesture**, so an idle gesture can't gate the others.
`resolveGesture` fills defaults and rejects timings that don't fit inside the cooldown.

**Difficulty** (`plugins/difficulty`) is a pack-owned level, not vanilla's: `#level twine.difficulty`
(1/2/3; the objective keeps its twine name so worlds keep their level). `difficulty(dp)` seeds it
from `/difficulty` on load only while unset (twine's `mount` calls it); after that
only the pack changes it (`setDifficulty("hard")`, or a raw scoreboard set). Nothing is applied
by itself - scaling is author code reading an author config (`defineDifficulty`, every
level required). The mechanism: `mob.byDifficulty(ctx, (c, level) => ...)` builds a body once
per level behind a dispatch on the score (its own function, since the dispatch `return`s);
`.onDifficulty((ctx, dp, level) => ...)` becomes a private `on_difficulty` in the mob's group, run at summon and,
when `wake` sees `#level` differ from `#applied`, on every live mob. Gesture switches are the
author's own `when` clause on `DIFFICULTY`.

**Old mobs update themselves.** Each mob is stamped at summon with `mob.ver` = a hash of its NBT and
model. `wake_one` runs `<name>/refresh` on a mob with a different stamp: `rig.replace` swaps in the
current model, moving riders that aren't part of it (limb bones) to the new root, then
`on_difficulty` runs again. The mob's own NBT isn't merged again, since that would also reset its health.

A `Mob` exposes **handles** (`.summon`, `.spawn`, `.wake`, `.gestures.x`, `.states.x`,
`.onTickFn`), so a consumer never looks a function name up. The plugin
`dp.allowNbtRead`s `face_one` and cooldown-capped gesture bodies so the report doesn't warn.

### Barrel GUIs: `gui`

`dp.gui(name, { title, filler, slots, preview?, onTake? })` (needs `raycast` installed) makes a
barrel act as a menu: **sockets** push out items their `accepts` doesn't match, **buttons** are
locked items whose `onClick` runs when taken, and one **output** slot shows what `preview`
writes. Taking the output uses one item from each socket. The handle gives `placer` (a barrel
item that places the GUI, usable as a recipe result) and `place(ctx)`.

- **Open:** a `minecraft.custom:minecraft.open_barrel` stat plus a look raycast finds the
  barrel; the filler in its first filler slot says which GUI it is, and a marker is summoned
  inside it. **Close:** the marker dies when the block stops being `barrel[open=true]`. Closed
  GUIs cost one score check per tick for the whole pack.
- **While open** the marker runs `<name>/tick` at the barrel: a filler count (fillers are
  `max_stack_size=1`, so a merge can't hide a move) gates one `repair` function; each button,
  socket and the output is one `if items` line.
- **Output taken** is detected by copying the slot into the marker's `data.out` with
  `store success`: a copy that changes nothing means untouched. A marker on the item itself
  can't work - a player can swap an older marked item in.
- **Eject** is the shared `eject_<host> {slot:N}` macro: summon an item with a placeholder
  stack, then `item replace ... from block|entity`. `execute summon minecraft:item` doesn't work: an item
  entity with no item discards itself as it loads.
- **Clicker:** a button's `onClick` gets `clicker`, the player tagged `gui.clicker` for holding the
  taken button (cursor, inventory or off hand) before `press_<i>` clears it. Never `@p`: that's
  whoever stands nearest. A button thrown out with Q leaves no clicker.
- **Shift-click** fills the first empty slot, which can be the wrong socket: `misplaced_<i>` moves
  the item to an empty socket that accepts it, and only pushes it out if none does.
- **Single sockets** (`single: true`, which `modBench` uses for mod sockets) keep one item and
  push the rest of a stack out. The trim runs after every misplaced move, since a moved stack can
  land in a socket already checked.
- **Art:** `title.ts` builds the menu title as font glyphs in a shared `<ns>:spool_gui` font:
  the optional `background` (176x72), then a `ghost` icon behind each socket, then the title.
  Ghosts are faded copies baked by helix `dp.vanillaTexture` from the client jar (default: the
  gui icon of `accepts`'s model or id; `ghost: "minecraft:item/x"` names a texture, `false`
  drops it). Ghosts must follow the background or it paints over them. Needs the resource pack.
- **Placed barrels** get an `item_display` tagged `gui.<id>.skin` (from a `placed_block` trigger +
  look ray, or on first open for older barrels) showing the optional `look` model; `look` also
  sets the placer's `item_model`. The display sits in the block above, translated down a block,
  because inside the opaque barrel it would render black. When its barrel is gone, `broken` turns
  the vanilla drop (a plain barrel that keeps only `custom_name`) back into the placer and kills
  the spilled filler (checked in `proof`, `gui-break.test.ts`).
- `clear` does take a filler off the player's cursor (checked in `proof`, `GuiTests.java`).
- **Hosts:** every slot op goes through a `GuiHost` (`host.ts`): `barrelHost` (block `~ ~ ~`, the
  marker is `@s`) or `cartHost` (a chest minecart is `@s`, its marker rides it and gets the
  output copy through storage). `preview`/`onTake`/`onClick` get the host, so author code runs
  in both. `host.viewers(ctx, body)` runs `body` as the GUI's players: for a barrel, everyone whose
  `gui.view` matches its marker's (set on open, reset on any other open); for a cart, its holder.
- **Carry:** `gui.carry(item)` keeps a chest minecart (no gravity, invulnerable, `collisionRule
never` team, air display block) centred on the eyes of each player holding `item`, matched by a
  `gui.owner` id score. An entity whose box holds the eye is hit at distance 0, so every
  right-click opens it. A cart nobody held this tick ejects its sockets and is killed with its
  `Items` removed (so it drops nothing). It's hidden by `hidden_carts` (tag `HIDDEN`), which
  `carry` calls: every cart body's texture is blanked (baked from the client jar), normal carts
  get a jigsaw display state drawing body + usual block, and the chest minecart's name is blanked.
  Needs the resource pack.
- `item` is matched as given (mark it yourself if other copies shouldn't open it). `slot: "offhand"`
  holds it in the off hand, so the main hand keeps its use; the lab workbench carries an unloaded
  crossbow (`chargedProjectiles()` with no items) there, swapped in with F.
- **Sneak carry:** `carry(item, { sneak: true })` only makes a cart while sneaking. Opening a menu makes the client stop sneaking but freezes its look, so the marker keeps the
  player's rotation and an unsneaked cart stays (unmoved) while the look still matches.
- **Edit carry:** `carry(item, { edit: { show, load, save } })` (`carry-edit.ts`) edits the held
  item instead of crafting: output and buttons become filler, `show` holds a copy of the item
  marked `custom_data.gui_shown` (a taken copy is `clear`ed, then redrawn), `load` fills the
  sockets from it on spawn and `save` writes them back when the cart's items changed (compared with
  `data.items` on the cart's own marker, so carts never compare against each other). The holder is tagged
  `gui.holder` while their cart runs. When the cart goes, socket contents are dropped silently
  (they live on the item), except anything F-swapped in, which gets `save`d onto (only if it's
  the carry item's id) and ejected. `edit.slots` adds sockets/buttons only the carried menu has,
  in slots the barrel fills or uses for output and buttons. `item modify` on a player fires
  `inventory_changed` at once, so an event that modifies the held item must guard re-entry.
- **Edit barrel:** `dp.gui(name, { edit: { show, load, save, unload, onLeave? } })` (`barrel-edit.ts`)
  edits the item in the `show` socket in place, at a placed barrel; no output slot then. Each open
  tick, after the slot checks, the marker compares `show` with its `data.out` copy: a new item
  clears the sockets and runs `load`, an item that left runs `onLeave`, and `save` runs every tick
  the item is there (then the copy is taken again, so the save isn't read as a swap). Closing saves
  and gives the item back: dropped on the barrel, then moved to the nearest player whose
  `gui.view` matches. If the barrel is gone instead, `unload` empties the dropped copy, since its
  sockets spill beside it. Checked in `proof` (`gui-edit.test.ts`).
- **Locked sockets:** a socket's `open` condition (checked as the marker) and the GUI's `locked`
  item: while `open` fails the socket holds `locked` and pushes anything else out. `locked` is
  treated like filler (cleared off players, killed when spilled) and must differ from `filler`.

### Item mods and F gestures: `mods`, `hand_swap`

- `defineMod(dp, def, { supportedItems, name? })` registers one mod for any items it fits;
  `modSet({ base, slots: [{ part, at }], conflicts? })` is one item's set of them, registering
  nothing. `defineMods` below is both, for mods only one item takes.
- `defineMods(dp, { base, sockets, mods, conflicts?, prefix? })`: each mod is an iron-nugget item
  (`custom_data.workbench_mod`) installing a one-level enchantment `<prefix>_<id>` (default `mod`;
  data resources aren't grouped, so two items need different prefixes). `effects` is optional:
  a marker mod is checked with `mods.fitted(m)`; `mods.stack(...ids)` is the base with those
  mods installed, to give or sell. `base` is matched as given. `mods.overlays(fn)`
  gives one enchantment-conditioned item-model layer per mod.
- `guiPlacer(dp, name, { title, look? })` is the placer `dp.gui(name, spec)` will hand out, for
  giving a bench before it's built.
- `modBench(dp, mods, { title, filler, base, out, strip, carry? })` (needs `gui`): sockets, a
  preview that installs, a strip button, and conflict pairs (preview clears the output; the
  carried save bounces the one just put in). `carry.load` runs after the mods are filled in,
  `carry.save` before they're written back; that's where the crossbow's magazine plugs in.
- **Worn benches:** `modBench(..., { worn: Slot.FEET })` (`worn.ts`) edits armour on the opener.
  Opened empty by a player wearing the base item, `base` shows a locked copy (`gui_shown`) and the
  sockets its mods; each tick the sockets are written onto the worn item. The socket items only
  stand for those mods, so the gui's `onClose` clears them (or kills them if the barrel broke).
  Swapping a real item onto the copy, or the wearer taking the item off, drops back to the normal
  bench. A copy that escapes (Q, a hopper) is cleared when a player picks it up.
- `handSwap(dp, name, { item, beforeFlip?, onTap, onChange? })`: one `itemEvent` on
  `inventory_changed`. A fresh off-hand arrival flips back through the cursor (only with the cursor
  empty and not sneaking) and runs `onTap`, which gets what `beforeFlip` returned; one that stays gets `<name>.in_off` (pass to
  `carry({ tag })`). twine's `@Bench` and `@OnTap(Item)` wire both.

## Commands

- `npm run build` - `tsc` (consumers read the built `dist/`). Rebuild before `lab` sees a
  change.
- `npm test` / `npx vitest run` - colocated `*.test.ts`. Pattern: `new Datapack(...)`,
  `installKit([plugin])`, call the method, assert on `dp.files` / `dp.registryFileDefs` /
  `dp.tags`.

## Convention

**Typed concepts, not strings** (inherited from helix): build values with
`Selector`/`Pos`/`Item`/`Nbt`/`Id`/`Score`. The one exception is raw JSON for data
resources via `dp.registryFile(...)` (e.g. the `player_motion` enchantment table, built
by a TS loop - exactly where the compiler earns its keep).

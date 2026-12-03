# Spool plugin: player motion

`player_motion` is one of spool's more fully-realized plugins: a typed port of the
published `player_motion` datapack, launching a player by decomposing a velocity vector
into a 32-bit-per-axis score tree that an `apply_impulse` enchantment reads. It's a good
example of the `KitPlugin` shape: its whole public surface is `dp.playerMotion()` and four
verbs. Its functions are only built once `dp.playerMotion()` is called, so a pack that
never asks for it carries none of it.

## Installing the plugin

A plugin does nothing until it's installed. `installKit` adds its method to the shared
`Datapack` prototype, once, ever:

```ts
import { Datapack, Selector, v26_2 } from "@helix-mc/helix";
import { installKit } from "@helix-mc/spool";
import { playerMotion } from "@helix-mc/spool/plugins/player_motion";

installKit([playerMotion]);

const dp = new Datapack("mypack", v26_2);
const motion = dp.playerMotion();
```

## Launching with a typed velocity

`launchLocal` takes a velocity **relative to the player's facing** - sideways/up/forward
in blocks/tick. It runs as and at each player, so it works from anywhere:

```ts
dp.createFunction("launch/jump_pad").build(() => {
  motion.launchLocal(Selector.allPlayers(), { up: 1.4, forward: 0.6 });
});
```

`launchGlobal` is the same idea along world axes instead of facing-relative ones. Both
have sustained per-tick counterparts - `applyLocal` / `applyGlobal` - for continuous
motion (a thrust, a grapple arc) once a launch is already underway; the `grapple` plugin
is built on exactly that primitive.

No macros, no hand-built NBT: the whole 96-effect enchantment (32 bits x 3 axes) and its
predicates are generated resource JSON, driven entirely by the typed `LocalVelocity`/
`GlobalVelocity` interfaces.

Each axis can be a score instead of a number; it's read at its own scale. A whole
`ScoreVec3` works too:

```ts
const dash = ScoreVec3.from(() => asPlayer.let()).scaled(Unit.HUNDREDTHS);
// ...work the dash out...
motion.launchLocal(asPlayer.self, dash); // x/y/z = sideways/up/forward
```

See the [spool guide](/guide/spool) for the plugin system in general, and the generated
[`PlayerMotion` API reference](/api/spool/interfaces/PlayerMotion).

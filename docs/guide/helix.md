# Helix - the core compiler

helix compiles TypeScript into a datapack for a chosen Minecraft version. It provides
typed values and commands only; conventions live in [spool](/guide/spool) and
[twine](/guide/twine).

Every example's Compiled output panel is real helix output.

## Create a pack

`dp.createFunction(name).build((asCaller) => ...)` writes a function; `asCaller` has a method per
command. Functions named `load` or `tick` join the matching tag.

```ts compile
import { Datapack, v26_2 } from "@helix-mc/helix";

const dp = new Datapack("mypack", v26_2);

dp.createFunction("load").build((asServer) => {
  asServer.say("loaded");
});
```

`dp.writeDatapack(dir)` writes to disk; `buildDatapack(dp)` returns the files in memory.

## Target entities

```ts compile
import { Datapack, v26_2, Selector, text, Color } from "@helix-mc/helix";

const dp = new Datapack("mypack", v26_2);

dp.createFunction("greet").build((asCaller) => {
  const admins = Selector.allPlayers().tag("admin").limit(1);
  admins.sendMessage([
    text("Welcome back, ").color(Color.GRAY),
    text("operator").color(Color.AQUA),
  ]);
});
```

See [Selectors](/guide/concepts/selectors) and [Text](/guide/concepts/text).

## Use typed values

Build positions, blocks, items and NBT with their classes, never strings.

```ts compile
import { Datapack, v26_2, Pos, Block } from "@helix-mc/helix";

const dp = new Datapack("mypack", v26_2);

dp.createFunction("platform").build((asCaller) => {
  asCaller.fill(Pos.rel(-2, 0, -2), Pos.rel(2, 0, 2), Block.STONE);
  asCaller.setblock(Pos.here().offset(0, 1, 0), Block.AIR);
});
```

See [Positions & blocks](/guide/concepts/positions-and-blocks) and
[Items](/guide/concepts/items).

## Keep score and branch

```ts compile
import { Datapack, v26_2, ScoreTarget } from "@helix-mc/helix";

const dp = new Datapack("mypack", v26_2);
const score = dp.objective("score");

dp.createFunction("reward").build((asCaller) => {
  const points = score.score(ScoreTarget("total"));
  asCaller.if(points.greaterThan(9), (asCallerIf) => {
    asCallerIf.say("high score!");
    points.set(0);
  });
});
```

See [Scores](/guide/concepts/scores), [Math](/guide/concepts/math-and-compute) and
[Conditions](/guide/concepts/conditions).

## Add data files

Biomes, loot tables, recipes, predicates and advancements each have a builder that writes
the right JSON shape for the target version.

```ts compile
import {
  Datapack,
  v26_2,
  BiomeDef,
  SoundEvent,
  SpawnCategory,
  EntityType,
} from "@helix-mc/helix";

const dp = new Datapack("mypack", v26_2);

dp.biome(
  "minecraft:plains",
  new BiomeDef()
    .temperature(0.8)
    .downfall(0.4)
    .precipitation(true)
    .effects((e) => e.skyColor("#78a7ff").ambientSound(SoundEvent.AMBIENT_CAVE))
    .spawn(SpawnCategory.CREATURE, EntityType.SHEEP, {
      weight: 12,
      min: 4,
      max: 4,
    }),
);
```

See [Data resources](/guide/concepts/data-resources). For a registry with no builder, use
`dp.registryFile(folder, name, json)`.

## Change version

Swap `v26_2` for another profile, like `v1_20_1`, and the same source emits that version's
folders, pack format and command syntax. Features the version lacks fail the build.

## Check the output

| Tool                   | Does                                               |
| ---------------------- | -------------------------------------------------- |
| `helix report`         | worst-case commands per tick and `@e` scans        |
| `validateDatapack(dp)` | checks JSON against the vanilla schema             |
| `dp.writeResourcePack` | writes the [resource pack](/guide/concepts/models) |

## See also

- [API reference](/api/)

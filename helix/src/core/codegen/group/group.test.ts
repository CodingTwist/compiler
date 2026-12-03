import { Path } from "../../values/paths";
import { expect, test } from "vitest";
import {
  Block,
  Datapack,
  Id,
  Item,
  Slot,
  Objective,
  Pos,
  Relation,
  ScoreTarget,
  Selector,
  Sort,
  Range,
} from "../../../index";
import type { FunctionContext } from "../../frontend/context";
import { v1_21_4 } from "../../../versions/profiles";
import { buildDatapack } from "../codegen";

/** Builds pack `p` with one function `f` and returns every function file. */
function build(
  body: (asCaller: FunctionContext) => void,
  dp = new Datapack("p", v1_21_4),
): Map<string, string> {
  dp.public("f").build(body);
  buildDatapack(dp);
  return dp.files;
}

const self = () => Selector.self();
const aim = () => Selector.allEntities().tag("aim").limit(1);
const objective = new Objective("o");
const holder = objective.score(ScoreTarget("#n"));

/** Three `execute <clauses> run say ...` lines. */
/** A pack that keeps forked lines in their written order. */
const ordered = () =>
  new Datapack("p", v1_21_4, undefined, { optimize: { reorderForks: false } });

const says =
  (
    start: (
      asCaller: FunctionContext,
    ) => ReturnType<FunctionContext["execute"]>,
  ) =>
  (asCaller: FunctionContext) => {
    for (const word of ["a", "b", "c"])
      start(asCaller).run((asCallerRun) => asCallerRun.say(word));
  };

test("repeated `at @s` lines become one call", () => {
  const dp = new Datapack("p", v1_21_4, undefined, {
    debug: { sources: true },
  });
  const files = build((asCaller) => {
    asCaller
      .execute()
      .at(self())
      .as(aim())
      .run((asTarget) => {
        self().tags.add("tracked");
        asTarget.say("enrolled");
      });
    asCaller
      .execute()
      .at(self())
      .storeResultScore(holder)
      .run(() => aim().data.get(Path.Entity.Pos.index(0), 100));
    asCaller
      .execute()
      .at(self())
      .run((asCallerThere) => asCallerThere.say("c"));
    asCaller.say("done");
  }, dp);

  expect(Object.fromEntries(files)).toMatchInlineSnapshot(`
    {
      "f": "execute at @s run function p:zzzprivate/f/group_0
    say done",
      "zzzprivate/f/exec_0": "tag @s add tracked
    say enrolled",
      "zzzprivate/f/group_0": "execute as @e[tag=aim,limit=1] run function p:zzzprivate/f/exec_0
    execute store result score #n o run data get entity @e[tag=aim,limit=1] Pos[0] 100
    say c",
    }
  `);
  expect(dp.sourceMap.get("f")).toHaveLength(2);
  // A rebuild must leave it as it is.
  const before = new Map(files);
  buildDatapack(dp);
  expect(dp.files).toEqual(before);
});

test("a single-entity scan groups at two lines when every line but the last changes nothing", () => {
  const files = build((asCaller) => {
    asCaller
      .execute()
      .as(aim())
      .run(() => holder.add(1));
    asCaller
      .execute()
      .as(aim())
      .run(() => self().tags.remove("aim"));
  });
  expect(Object.fromEntries(files)).toMatchInlineSnapshot(`
    {
      "f": "execute as @e[tag=aim,limit=1] run function p:zzzprivate/f/group_0",
      "zzzprivate/f/group_0": "scoreboard players add #n o 1
    tag @s remove aim",
    }
  `);
});

test("a fork groups when every line only touches `@s`", () => {
  const files = build((asCaller) => {
    asCaller
      .execute()
      .on(Relation.PASSENGERS)
      .run(() => self().tag("rig").tags.add("posed"));
    asCaller
      .execute()
      .on(Relation.PASSENGERS)
      .run((asTarget) =>
        asTarget.item().replaceEntityWith(self(), Slot.CONTENTS, Item.CROSSBOW),
      );
    // `tag @e` reaches past `@s`, so it can't join.
    asCaller
      .execute()
      .on(Relation.PASSENGERS)
      .run(() => Selector.allEntities().tags.add("x"));
    asCaller
      .execute()
      .on(Relation.PASSENGERS)
      .run(() => self().tags.add("y"));
  }, ordered());
  expect(Object.fromEntries(files)).toMatchInlineSnapshot(`
    {
      "f": "execute on passengers run function p:zzzprivate/f/group_0
    execute on passengers run tag @e add x
    execute on passengers run tag @s add y",
      "zzzprivate/f/group_0": "tag @s[tag=rig] add posed
    item replace entity @s contents with minecraft:crossbow",
    }
  `);
});

test("a position fork groups when every line only changes blocks around it", () => {
  const camp = () => Selector.allEntities().tag("camp");
  const files = build((asCaller) => {
    asCaller
      .execute()
      .at(camp())
      .ifBlock(Pos.here(), Block.STONE)
      .run((asCallerThere) => asCallerThere.setblock(Pos.here(), Block.DIRT));
    asCaller
      .execute()
      .at(camp())
      .run((asCallerThere) =>
        asCallerThere.setblock(Pos.rel(0, 1, 0), Block.GLASS),
      );
    // Every campfire writes the same block, so order matters.
    asCaller
      .execute()
      .at(camp())
      .run((asCallerThere) =>
        asCallerThere.setblock(Pos(0, 64, 0), Block.STONE),
      );
    asCaller
      .execute()
      .at(camp())
      .run((asCallerThere) =>
        asCallerThere.setblock(Pos.here(), Block.STONE).destroy(),
      );
  }, ordered());
  expect(Object.fromEntries(files)).toMatchInlineSnapshot(`
    {
      "f": "execute at @e[tag=camp] run function p:zzzprivate/f/group_0
    execute at @e[tag=camp] run setblock 0 64 0 minecraft:stone
    execute at @e[tag=camp] run setblock ~ ~ ~ minecraft:stone destroy",
      "zzzprivate/f/group_0": "execute if block ~ ~ ~ minecraft:stone run setblock ~ ~ ~ minecraft:dirt
    setblock ~ ~1 ~ minecraft:glass",
    }
  `);
});

test("lines that could change what the prefix picks are left apart", () => {
  const mover = ordered();
  const cases: Record<string, (asCaller: FunctionContext) => void> = {
    // Each would group if its lines didn't share the flaw named.
    // Forks: grouping would reorder per-entity work.
    fork: says((asCaller) =>
      asCaller.execute().as(Selector.allEntities().tag("x")),
    ),
    random: says((asCaller) => asCaller.execute().as(Selector.random())),
    sortRandom: says((asCaller) =>
      asCaller.execute().at(Selector.allEntities().limit(1).sort(Sort.RANDOM)),
    ),
    passengers: says((asCaller) => asCaller.execute().on(Relation.PASSENGERS)),
    scores: says((asCaller) =>
      asCaller
        .execute()
        .as(Selector.allEntities().score(objective, Range.exactly(1)).limit(1)),
    ),
    // A condition belongs to its line, so it can't be shared.
    cond: says((asCaller) =>
      asCaller.execute().ifScoreMatches(holder, Range.exactly(1)),
    ),
    returns: (asCaller) => {
      asCaller
        .execute()
        .at(self())
        .run((asCallerThere) => asCallerThere.say("a"));
      asCaller
        .execute()
        .at(self())
        .run((asCallerThere) => asCallerThere.say("b"));
      asCaller
        .execute()
        .at(self())
        .run((asCallerThere) => asCallerThere.return_(1));
    },
    two: (asCaller) => {
      asCaller
        .execute()
        .at(self())
        .run((asCallerThere) => asCallerThere.say("a"));
      asCaller
        .execute()
        .at(self())
        .run((asCallerThere) => asCallerThere.say("b"));
    },
    tp: (asCaller) => {
      asCaller
        .execute()
        .at(self())
        .run((asCallerThere) => asCallerThere.say("a"));
      asCaller
        .execute()
        .at(self())
        .run(() => self().pos.set(Pos.rel(0, 1, 0)));
      asCaller
        .execute()
        .at(self())
        .run((asCallerThere) => asCallerThere.say("c"));
    },
    // `tag` changes what `@e[tag=aim]` matches for the next line.
    tag: (asCaller) => {
      asCaller
        .execute()
        .as(aim())
        .run(() => Selector.allEntities().tags.remove("aim"));
      asCaller
        .execute()
        .as(aim())
        .run((asTarget) => asTarget.say("b"));
    },
    // A plugin command might do anything.
    native: (asCaller) => {
      asCaller
        .execute()
        .at(self())
        .run((asCallerThere) => asCallerThere.say("a"));
      asCaller
        .execute()
        .at(self())
        .run((asCallerThere) => asCallerThere.native(Id("paper:hop"), self()));
      asCaller
        .execute()
        .at(self())
        .run((asCallerThere) => asCallerThere.say("c"));
    },
  };
  // Calls are followed: `mover` teleports through `deep`.
  const deep = mover.public("zzzprivate/deep");
  deep.build(() => self().pos.set(Pos(0, 0, 0)));
  const callsMover = mover.public("zzzprivate/mover");
  callsMover.build((asCaller) => {
    asCaller.say("hi");
    asCaller
      .execute()
      .as(Selector.allPlayers())
      .run(() => deep.run());
  });
  mover.public("call").build((asCaller) => {
    asCaller
      .execute()
      .at(self())
      .run((asCallerThere) => asCallerThere.say("a"));
    asCaller
      .execute()
      .at(self())
      .run(() => callsMover.run());
    asCaller
      .execute()
      .at(self())
      .run((asCallerThere) => asCallerThere.say("c"));
  });
  const withNative = new Datapack("p", v1_21_4, "paper");
  for (const [name, body] of Object.entries(cases))
    (name === "native" ? withNative : mover).public(name).build(body);
  buildDatapack(mover);
  buildDatapack(withNative);

  const out = Object.fromEntries(
    [...Object.keys(cases), "call"].map((key) => [
      key,
      (key === "native" ? withNative : mover).files.get(key),
    ]),
  );
  expect(out).toMatchInlineSnapshot(`
    {
      "call": "execute at @s run say a
    execute at @s run function p:zzzprivate/mover
    execute at @s run say c",
      "cond": "execute if score #n o matches 1 run say a
    execute if score #n o matches 1 run say b
    execute if score #n o matches 1 run say c",
      "fork": "execute as @e[tag=x] run say a
    execute as @e[tag=x] run say b
    execute as @e[tag=x] run say c",
      "native": "execute at @s run say a
    execute at @s run paper:hop @s
    execute at @s run say c",
      "passengers": "execute on passengers run say a
    execute on passengers run say b
    execute on passengers run say c",
      "random": "execute as @r run say a
    execute as @r run say b
    execute as @r run say c",
      "returns": "execute at @s run say a
    execute at @s run say b
    execute at @s run return 1",
      "scores": "execute as @e[scores={o=1},limit=1] run say a
    execute as @e[scores={o=1},limit=1] run say b
    execute as @e[scores={o=1},limit=1] run say c",
      "sortRandom": "execute at @e[limit=1,sort=random] run say a
    execute at @e[limit=1,sort=random] run say b
    execute at @e[limit=1,sort=random] run say c",
      "tag": "execute as @e[tag=aim,limit=1] run tag @e remove aim
    execute as @e[tag=aim,limit=1] run say b",
      "tp": "execute at @s run say a
    execute at @s run teleport @s ~ ~1 ~
    execute at @s run say c",
      "two": "execute at @s run say a
    execute at @s run say b",
    }
  `);
});

test("a blocking line ends one group and the rest still groups", () => {
  const files = build((asCaller) => {
    asCaller
      .execute()
      .at(self())
      .run((asCallerThere) => asCallerThere.say("a"));
    asCaller
      .execute()
      .at(self())
      .run(() => self().pos.set(Pos.rel(0, 1, 0)));
    for (const word of ["b", "c", "d"])
      asCaller
        .execute()
        .at(self())
        .run((asCallerThere) => asCallerThere.say(word));
  });
  expect(files.get("f")).toMatchInlineSnapshot(`
    "execute at @s run say a
    execute at @s run teleport @s ~ ~1 ~
    execute at @s run function p:zzzprivate/f/group_0"
  `);
});

test("`optimize.group: false` leaves repeated prefixes alone", () => {
  const lines = (group?: boolean) =>
    build(
      says((asCaller) => asCaller.execute().at(self())),
      new Datapack("p", v1_21_4, undefined, { optimize: { group } }),
    ).get("f");
  expect(lines()).toBe("execute at @s run function p:zzzprivate/f/group_0");
  expect(lines(false)).toBe(
    ["a", "b", "c"].map((word) => `execute at @s run say ${word}`).join("\n"),
  );
});

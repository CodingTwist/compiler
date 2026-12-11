import { describe, it, expect } from "vitest";
import { Datapack } from "../../../ir/datapack";
import { analyzeCost, type LintRule } from "..";
import { v1_21_4, v26_3 } from "../../../../versions/profiles";
import { Predicate } from "../../../values/predicate";

describe("wiki lints", () => {
  /** Analyse hand-written rendered functions; `tick` is the tick root. */
  const lintsOf = (
    files: Record<string, string>,
    allow?: [LintRule, string, string],
  ) => {
    const dp = new Datapack("p", v1_21_4);
    dp.files = new Map(Object.entries(files));
    dp.tags.set("tick", new Set(["tick"]));
    if (allow) dp.allow(...allow);
    return analyzeCost(dp);
  };
  const rules = (files: Record<string, string>) =>
    lintsOf(files).lints.map((lint) => lint.rule);

  it("duplicate-function: flags private copies, ignoring comments", () => {
    const found = lintsOf({
      tick: "function p:zzz/a\nfunction p:zzz/b",
      "zzz/a": "say x\nkill @s",
      "zzz/b": "# from b.ts\nsay x\nkill @s",
      pub: "say x\nkill @s",
    }).lints.filter((lint) => lint.rule === "duplicate-function");
    expect(found.map((lint) => lint.fn)).toEqual(["zzz/a"]);
    expect(found[0].hint).toContain("p:pub (2 copies)");
    expect(
      lintsOf({ "zzz/a": "say x", "zzz/b": "say x" }, [
        "duplicate-function",
        "zzz/b",
        "kept apart on purpose",
      ]).lints,
    ).toEqual([]);
  });

  it("hand-rolled-loop: a guarded call to itself, not a passenger walk", () => {
    expect(
      rules({
        "zzz/ray":
          "particle minecraft:flame ~ ~ ~\nexecute if score #n s matches 1.. positioned ^ ^ ^1 run return run function p:zzz/ray",
      }),
    ).toEqual(["hand-rolled-loop"]);
    expect(
      rules({
        "zzz/kill": "execute on passengers run function p:zzz/kill\nkill @s",
      }),
    ).toEqual([]);
    expect(
      rules({
        "zzz/a": "execute if score #n s matches 1 run function p:zzz/ab",
      }),
    ).toEqual([]);
    expect(
      rules({
        "zzz/while_0/pass_0":
          "execute if score #n s matches 1 run return run function p:zzz/while_0/pass_0",
      }),
    ).toEqual([]);
  });

  it("vacuous-execute: only with no subcommands", () => {
    expect(rules({ tick: "execute run say hi" })).toEqual(["vacuous-execute"]);
    expect(rules({ tick: "execute as @a run say hi" })).toEqual([]);
  });

  it("vacuous-execute applies outside the tick tree too", () => {
    expect(rules({ tick: "say hi", other: "execute run say hi" })).toEqual([
      "vacuous-execute",
    ]);
  });

  it("fold-into-selector: score and entity checks right after `as`", () => {
    const report = lintsOf({
      tick: "execute as @a[tag=hider] if score @s timer matches 0.. run say x",
    });
    expect(report.lints).toHaveLength(1);
    expect(report.lints[0].hint).toContain("@a[tag=hider,scores={timer=0..}]");
    expect(
      lintsOf({
        tick: "execute as @e[type=zombie] if entity @s[tag=a] run say x",
      }).lints[0].hint,
    ).toContain("@e[type=zombie,tag=a]");
  });

  it("fold-into-selector: not after another clause, not across limit, not on a type clash", () => {
    expect(
      rules({
        tick: "execute as @a at @s if score @s timer matches 0.. run say x",
      }),
    ).toEqual([]);
    expect(
      rules({
        tick: "execute as @e[type=pig,limit=1,sort=nearest] if score @s t matches 1 run say x",
      }),
    ).toEqual([]);
    expect(
      rules({
        tick: "execute as @e[type=pig] if entity @s[type=cow] run say x",
      }),
    ).toEqual([]);
  });

  it("redundant-as: multi-target commands only", () => {
    const report = lintsOf({
      tick: "execute as @a[tag=hider] run effect give @s glowing",
    });
    expect(report.lints.map((lint) => lint.rule)).toEqual(["redundant-as"]);
    expect(report.lints[0].hint).toContain("effect give @a[tag=hider] glowing");
    expect(
      rules({ tick: "execute as @a at @s run effect give @s glowing" }),
    ).toEqual([]);
    expect(
      rules({
        tick: "execute as @e[type=pig] run data modify entity @s Motion set value [0d,1d,0d]",
      }),
    ).toEqual([]);
    expect(
      rules({
        tick: "execute as @a run scoreboard players operation @s a += @s b",
      }),
    ).toEqual([]);
  });

  it("missing-type: @e without type, in every function", () => {
    expect(rules({ tick: "kill @e[tag=altar]" })).toEqual(["missing-type"]);
    expect(rules({ tick: "kill @e[type=marker,tag=altar]" })).toEqual([]);
    expect(rules({ tick: "say hi", other: "kill @e[tag=altar]" })).toEqual([
      "missing-type",
    ]);
    expect(rules({ tick: "say hi", other: "kill @e" })).toEqual([
      "missing-type",
    ]);
    expect(rules({ tick: "kill @e" })).toEqual([]); // reported as an unbounded scan instead
  });

  it("repeated-nbt-read: the same entity read twice before anything could change it", () => {
    const read = (axis: number, who = "@e[tag=m,limit=1]") =>
      `execute store result score #p${axis} o run data get entity ${who} Pos[${axis}]`;
    const repeats = (body: string[]) =>
      lintsOf({ tick: body.join("\n") }).lints.filter(
        (lint) => lint.rule === "repeated-nbt-read",
      );
    const found = repeats([read(0), read(1), read(2)]);
    expect(found).toHaveLength(1);
    expect(found[0].hint).toContain("3 reads of @e[tag=m,limit=1]");
    expect(found[0].hint).toContain("sel.snapshot(storage)");
    // A teleport or a call in between means the second read can see new values.
    expect(repeats([read(0), "tp @e[tag=m,limit=1] ~ ~1 ~", read(1)])).toEqual([]);
    expect(repeats([read(0), "function p:zzz/move", read(1)])).toEqual([]);
    // `@s` is a different entity under each `as`.
    expect(
      repeats([
        read(0, "@s"),
        `execute as @e[tag=m,limit=1] run data get entity @s Pos[1]`,
      ]),
    ).toEqual([]);
    // Tick code only.
    expect(
      lintsOf({ tick: "say hi", other: [read(0), read(1)].join("\n") }).lints.filter(
        (lint) => lint.rule === "repeated-nbt-read",
      ),
    ).toEqual([]);
  });

  it("constant-condition: a fake-player score set earlier in the function", () => {
    const report = lintsOf({
      tick: "say hi",
      other: [
        "scoreboard players set #done q 0",
        "execute if score #done q matches 0 run say a",
        "execute unless score #done q matches ..-1 run say b",
        "execute if score #done q matches 1.. run say c",
      ].join("\n"),
    });
    expect(report.lints.map((lint) => lint.rule)).toEqual([
      "constant-condition",
      "constant-condition",
      "constant-condition",
    ]);
    expect(
      report.lints.map((lint) => lint.hint.includes("always passes")),
    ).toEqual([true, true, false]);
  });

  // Generated packs have functions this long; a quadratic rule took minutes on one.
  it("stays linear on a 60,000-line function", { timeout: 10_000 }, () => {
    const lines = Array.from({ length: 30_000 }, (_, k) => [
      `scoreboard players set #k${k} q 1`,
      `execute if score #k${k} q matches 1 run scoreboard players add @s q 1`,
    ]).flat();
    const found = rules({ tick: "say hi", big: lines.join("\n") });
    expect(found.filter((rule) => rule === "constant-condition")).toHaveLength(
      30_000,
    );
  });

  it("constant-condition: forgets the value after a write or a call", () => {
    const rulesFor = (second: string) =>
      rules({
        tick: "say hi",
        other: `scoreboard players set #a q 0\n${second}\nexecute if score #a q matches 0 run say x`,
      });
    expect(rulesFor("scoreboard players add #a q 1")).toEqual([]);
    expect(rulesFor("function p:elsewhere")).toEqual([]);
    expect(
      rulesFor("execute store result score #a q run time query gametime"),
    ).toEqual([]);
    expect(
      rules({
        tick: "say hi",
        other:
          "scoreboard players set @s q 0\nexecute if score @s q matches 0 run say x",
      }),
    ).toEqual([]);
  });

  it("group-execute: consecutive lines sharing a condition-free prefix", () => {
    const report = lintsOf({
      tick: "say hi",
      other: [
        "# comment",
        "execute on passengers run tag @s add a",
        "# comment",
        "execute on passengers store result score @s q run data get entity @s Air",
        "execute on passengers run tag @s add b",
        "say break",
        "execute on passengers run say x",
      ].join("\n"),
    });
    expect(report.lints.map((lint) => lint.rule)).toEqual(["group-execute"]);
    expect(report.lints[0].hint).toContain("3 lines");
    // Two lines only pay off when the prefix scans.
    expect(
      rules({
        tick: "say hi",
        other:
          "execute on passengers run say 1\nexecute on passengers run say 2",
      }),
    ).toEqual([]);
    expect(
      rules({
        tick: "say hi",
        other:
          "execute as @e[type=marker,tag=a,limit=1] run say 1\nexecute as @e[type=marker,tag=a,limit=1] run say 2",
      }),
    ).toEqual(["group-execute"]);
    expect(
      rules({
        tick: "say hi",
        other:
          "execute if score #a q matches 1 run say 1\nexecute if score #a q matches 1 run say 2",
      }),
    ).toEqual([]);
    expect(
      rules({
        tick: "say hi",
        other: "execute at @s run return run say 1\nexecute at @s run say 2",
      }),
    ).toEqual([]);
  });

  it("repeated-selector: the same scan on two lines, compiler limit=1 ignored", () => {
    const report = lintsOf({
      tick: [
        "execute as @e[type=marker,tag=a] run say 1",
        "execute if entity @e[type=marker,tag=a,limit=1] run say 2",
        "execute as @e[type=marker,tag=b] run say 3",
      ].join("\n"),
    });
    expect(report.lints.map((lint) => lint.rule)).toEqual([
      "repeated-selector",
    ]);
    expect(report.lints[0].hint).toContain("2 lines");
  });

  it("repeated-selector: positional scans from different places aren't the same scan", () => {
    expect(
      rules({
        tick: [
          "execute at @a if entity @e[type=pig,distance=..3] run say 1",
          "execute at @e[type=cow] if entity @e[type=pig,distance=..3] run say 2",
        ].join("\n"),
      }),
    ).toEqual([]);
  });

  it("macro-score-set: a macro only feeding a score", () => {
    expect(
      rules({ other: "$scoreboard players set @s example $(Age)" }),
    ).toEqual(["macro-score-set"]);
    expect(
      rules({ other: "$scoreboard players set $(who) example 1" }),
    ).toEqual([]);
  });

  it("nbt-read hints if items for item NBT", () => {
    const report = lintsOf({
      tick: 'execute as @a[nbt={SelectedItem:{id:"minecraft:apple"}}] run say x',
    });
    expect(report.warnings[0].hint).toContain("if items");
  });

  it("nbt-write: only fields a command can set; slow clocks are fine", () => {
    expect(
      lintsOf({ tick: "data modify entity @s Item.count set value 10" })
        .lints[0].hint,
    ).toContain("item replace|modify");
    expect(
      lintsOf({ tick: "data modify entity @s Rotation[1] set value 0f" })
        .lints[0].hint,
    ).toContain("rotate");
    expect(
      rules({ tick: "data modify entity @s Motion set value [0d,1d,0d]" }),
    ).toEqual([]);
    expect(
      rules({
        tick: "data merge entity @s {transformation:{scale:[1f,1f,1f]}}",
      }),
    ).toEqual([]);
    expect(
      rules({
        tick: "execute if score t20 clock matches 0 run data modify entity @s Rotation set value [0f,0f]",
      }),
    ).toEqual([]);
  });

  it("nbt-write: indexed Pos writes suggest tp", () => {
    expect(
      lintsOf({ tick: "data modify entity @s Pos[0] set value 1d" }).lints[0]
        .hint,
    ).toContain("`tp`");
  });

  it("guarded calls run 'up to' their period", () => {
    const report = lintsOf({
      tick: "execute if score #near x matches 1 run function p:leave\nfunction p:always",
      leave: "kill @e[tag=a]",
      always: "kill @e[tag=b]",
    });
    expect(report.lints.map((lint) => [lint.fn, !!lint.guarded])).toEqual([
      ["always", false],
      ["leave", true],
    ]);
    // A clock gate isn't a condition - it already set the period.
    expect(
      lintsOf({
        tick: "execute if score t20 clock matches 3 run function p:slow",
        slow: "kill @e[tag=a]",
      }).lints[0].guarded,
    ).toBeUndefined();
  });

  it("repeated-selector: when one line already calls a function as the scan, fold into it", () => {
    const report = lintsOf({
      tick: "execute as @e[type=husk,tag=m] run function p:one\nexecute as @e[type=husk,tag=m] on passengers run tag @s remove o",
    });
    expect(report.lints[0].hint).toContain(
      "move the other scan(s) into `p:one`",
    );
  });

  it("identical nbt reads in one function print once with a count", () => {
    const report = lintsOf({
      tick: "execute store result score #a x run data get entity @s Rotation[0]\nexecute store result score #a x run data get entity @s Rotation[0]",
    });
    expect(report.warnings).toHaveLength(1);
    expect(report.warnings[0].count).toBe(2);
  });

  it("collapses identical findings in one function into a count", () => {
    const report = lintsOf({
      tick: "kill @e[tag=a]\nkill @e[tag=a]\nkill @e[tag=a]",
    });
    const missing = report.lints.filter((lint) => lint.rule === "missing-type");
    expect(missing).toHaveLength(1);
    expect(missing[0].count).toBe(3);
  });

  it("poll-trigger: stat objectives polled per player", () => {
    const files = {
      load: "scoreboard objectives add kills minecraft.killed:minecraft.zombie",
      tick: "execute as @a run function p:per_player",
      per_player: "execute if score @s kills matches 1.. run say got one",
    };
    const report = lintsOf(files);
    expect(report.lints.map((lint) => [lint.rule, lint.fn])).toEqual([
      ["poll-trigger", "per_player"],
    ]);
    expect(report.lints[0].hint).toContain("player_killed_entity");
    expect(
      rules({ ...files, load: "scoreboard objectives add kills dummy" }),
    ).toEqual([]);
    // carrot_on_a_stick has no trigger to suggest.
    expect(
      rules({
        ...files,
        load: "scoreboard objectives add kills minecraft.used:minecraft.carrot_on_a_stick",
      }),
    ).toEqual([]);
  });

  it("poll-trigger: fixed-area checks, not relative ones", () => {
    expect(
      rules({
        tick: "execute positioned 10 64 -3 as @a[distance=..4] run say in",
      }),
    ).toEqual(["poll-trigger"]);
    expect(
      rules({ tick: "execute as @a[x=0,y=60,z=0,dx=5,dy=5,dz=5] run say in" }),
    ).toEqual(["poll-trigger"]);
    expect(
      rules({
        tick: "execute positioned ~ ~1 ~ as @a[distance=..4] run say in",
      }),
    ).toEqual([]);
    // Presence ("anyone there?") needs a poll: a per-player trigger can't see absence.
    expect(
      rules({
        tick: "execute if entity @a[x=0,y=60,z=0,dx=5,dy=5,dz=5] run say someone",
      }),
    ).toEqual([]);
    expect(
      rules({
        tick: "execute positioned 1 2 3 unless entity @a[distance=..6] run say nobody",
      }),
    ).toEqual([]);
  });

  it("fast-poll: per-tick countdowns, not slower ones or other removes", () => {
    const countdown =
      "execute if score @s cd matches 1.. run scoreboard players remove @s cd 1";
    expect(rules({ tick: countdown })).toEqual(["fast-poll"]);
    expect(
      rules({
        tick: "execute if score t4 clock matches 0 run function p:slow",
        slow: countdown,
      }),
    ).toEqual([]);
    expect(
      rules({
        tick: "execute if score @s cd matches 1.. run scoreboard players remove @s other 1",
      }),
    ).toEqual([]);
    expect(rules({ tick: "scoreboard players remove @s fuel 1" })).toEqual([]);
  });

  it("fast-poll: light predicates every tick, not every 20", () => {
    const lintsWithDark = (files: Record<string, string>) => {
      const dp = new Datapack("p", v26_3);
      dp.predicate(
        "dark",
        Predicate.entity({ location: { light: { max: 4 } } }),
      );
      dp.predicate("sneaking", Predicate.entity({ flags: { is_sneaking: true } }));
      dp.files = new Map(Object.entries(files));
      dp.tags.set("tick", new Set(["tick"]));
      return analyzeCost(dp).lints.map((lint) => [lint.rule, lint.hint]);
    };
    const found = lintsWithDark({
      tick: "execute as @a if predicate p:dark run say dark\nexecute as @a if predicate p:sneaking run say low",
    });
    expect(found).toHaveLength(1);
    expect(found[0][1]).toContain("p:dark");
    expect(
      lintsWithDark({
        tick: "execute if score t20 clock matches 0 run function p:slow",
        slow: "execute as @a if predicate p:dark run say dark",
      }),
    ).toEqual([]);
  });

  it("poll-trigger: inventory polls, but not the held item", () => {
    expect(
      rules({
        tick: "execute as @a if items entity @s container.* minecraft:diamond run say rich",
      }),
    ).toEqual(["poll-trigger"]);
    expect(
      rules({
        tick: "execute as @a if items entity @s weapon.mainhand minecraft:diamond run say hold",
      }),
    ).toEqual([]);
  });

  it("flags a dp.allow naming a function the pack doesn't have", () => {
    const report = lintsOf({ tick: "say hi" }, [
      "nbt-read",
      "mob/state/gone",
      "renamed",
    ]);
    expect(report.staleAllows).toEqual([
      { rule: "nbt-read", fn: "mob/state/gone" },
    ]);
  });

  it("dp.allow silences a rule in a function and what it calls, and says so", () => {
    const files = {
      tick: "function p:hot",
      hot: "kill @e[tag=a]\nfunction p:child",
      child: "kill @e[tag=b]",
    };
    const report = lintsOf(files, ["missing-type", "hot", "tags span types"]);
    expect(report.lints).toEqual([]);
    expect(report.allowedLints.map((lint) => lint.fn)).toEqual([
      "child",
      "hot",
    ]);
    expect(report.allowedLints.map((lint) => lint.allowed)).toEqual([
      "tags span types",
      "tags span types",
    ]);
    expect(lintsOf(files, ["nbt-write", "hot", "x"]).lints).toHaveLength(2);
  });
});

describe("leaky-item", () => {
  const leaky = (line: string) => {
    const dp = new Datapack("p", v26_3);
    dp.files = new Map([["f", line]]);
    return analyzeCost(dp).lints.filter((lint) => lint.rule === "leaky-item");
  };

  it("flags pack data on a base vanilla uses", () => {
    const [lint] = leaky("give @s minecraft:iron_nugget[custom_data={trap:1}]");
    expect(lint.hint).toContain("vanilla recipes");
    expect(
      leaky(
        "execute as @a run give @s minecraft:ancient_debris[custom_data={a:1}]",
      )[0].hint,
    ).toContain("places");
  });

  it("warns once per base", () => {
    expect(
      leaky(
        "give @s minecraft:iron_nugget[custom_data={a:1}]\ngive @s minecraft:iron_nugget[custom_data={b:1}]",
      ),
    ).toHaveLength(1);
  });

  it("leaves plain stacks and inert bases alone", () => {
    expect(leaky("give @s minecraft:iron_nugget 3")).toEqual([]);
    expect(
      leaky("give @s minecraft:recovery_compass[custom_data={a:1}]"),
    ).toEqual([]);
    expect(
      leaky(
        "item replace block ~ ~ ~ container.0 with minecraft:barrier[custom_data={gui:1}]",
      ),
    ).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { Datapack } from "../ir/datapack";
import { buildDatapack } from "../codegen/codegen";
import { v1_21_4, v26_3 } from "../../versions/profiles";
import type { VersionProfile } from "../../versions/profile";
import { ScoreTarget } from "../values/score_target";
import { Unit } from "../values/unit";
import { math } from "../frontend/nodes/math";
import type { Score } from "../frontend/nodes/score";
import { ContextInt as i } from "../values/context-provider";
import { Sim } from ".";

/** Builds a pack whose tick writes `#out` from `#a` and `#b`, runs one tick, and reads it back. */
function tickOnce(
  version: VersionProfile,
  left: number,
  right: number,
  formula: (score: Score, other: Score) => ReturnType<typeof math>,
) {
  const dp = new Datapack("test", version);
  const obj = dp.objective("x");
  const [sa, sb, out] = ["#a", "#b", "#out"].map((holder) =>
    obj.score(ScoreTarget(holder)),
  );
  dp.tick(() => formula(sa, sb).into(out));
  const sim = new Sim(buildDatapack(dp));
  sim.setScore("#a", "x", left);
  sim.setScore("#b", "x", right);
  sim.tick();
  return { sim, out: sim.score("#out", "x") };
}

describe("Sim", () => {
  it("filters @s[...] on the executor only, not on other entities", () => {
    const sim = new Sim(new Map());
    sim.run('summon minecraft:marker 0 0 0 {Tags:["a"]}');
    sim.run('summon minecraft:marker 0 0 0 {Tags:["b"]}');
    const [first] = sim.entities;
    expect(sim.run("execute if entity @s[tag=b]", { self: first })).toBe(0);
    expect(sim.run("execute if entity @s[tag=a]", { self: first })).toBe(1);
  });

  it("measures distance from a selector's own x/y/z", () => {
    const sim = new Sim(new Map());
    sim.run('summon minecraft:marker 10 0 0 {Tags:["far"]}');
    sim.run("summon minecraft:marker 0 0 0");
    expect(
      sim.run("execute if entity @e[distance=..1,x=10,y=0,z=0,tag=far]"),
    ).toBe(1);
    expect(
      sim.run("execute if entity @e[x=0,y=0,z=0,distance=..1,tag=far]"),
    ).toBe(0);
  });

  it("stops a chain at commandLimit, charging per command, clause and call like the game", () => {
    // `f` costs 1 (the call) + 3 (say) = 4; `execute if ... run function t:f` adds 1 for the clause.
    const files = new Map([
      ["data/t/function/f.mcfunction", "say a\nsay b\nsay c"],
      [
        "data/t/function/g.mcfunction",
        "function t:f\nexecute if score #x o matches 0.. run function t:f",
      ],
    ]);
    const sim = new Sim(files, { commandLimit: 10 });
    sim.setScore("#x", "o", 0);
    sim.run("function t:g"); // 1 (call g) + 4 + 1 + 4 = 10
    expect(sim.errors).toEqual([]);
    expect(sim.said).toHaveLength(6);

    const tight = new Sim(files, { commandLimit: 9 });
    tight.setScore("#x", "o", 0);
    tight.run("function t:g");
    expect(tight.said).toHaveLength(5);
    expect(tight.errors).toEqual([
      "chain limit: stopped after 9 commands (function t:g)",
    ]);
  });

  it("gives each scheduled function a fresh chain", () => {
    const files = new Map([["data/t/function/f.mcfunction", "say a\nsay b"]]);
    const sim = new Sim(files, { commandLimit: 3 });
    sim.run("schedule function t:f 1t");
    sim.tick();
    sim.run("schedule function t:f 1t");
    sim.tick();
    expect(sim.said).toEqual(["a", "b", "a", "b"]);
    expect(sim.errors).toEqual([]);
  });

  it("reads a stopwatch in seconds at a score's scale, on 50 ms a tick plus msPerCommand", () => {
    const dp = new Datapack("t", v26_3);
    const watch = dp.stopwatch("w");
    const elapsed = dp.objective("x").score(ScoreTarget("#ms")).scaled(Unit.MS);
    dp.public("restart").build(() => watch.restart());
    dp.public("read").build(() => void elapsed.set(watch));
    const sim = new Sim(buildDatapack(dp), { msPerCommand: 0.5 });
    sim.load();
    sim.run("function t:restart");
    sim.tick();
    sim.run("function t:read");
    // 50 for the tick, then the call and the read before the query: 2 commands at 0.5 ms.
    expect(sim.score("#ms", "x")).toBe(51);
    sim.run("stopwatch create t:w");
    expect(sim.errors).toEqual([
      "stopwatch create t:w: stopwatch t:w already exists",
    ]);
  });

  it("runs scheduled functions on the tick they're due, replacing by default", () => {
    const sim = new Sim(new Map([["data/t/function/f.mcfunction", "say hi"]]));
    sim.run("schedule function t:f 2t");
    sim.run("schedule function t:f 2t");
    sim.run("schedule function t:f 1t append");
    sim.tick();
    expect(sim.said).toEqual(["hi"]);
    sim.tick();
    expect(sim.said).toEqual(["hi", "hi"]);
    sim.tick();
    expect(sim.said).toHaveLength(2);
    expect(sim.errors).toEqual([]);
  });

  it("reads ^ coordinates along the executing entity's rotation, from its eyes when anchored", () => {
    const sim = new Sim(buildDatapack(new Datapack("test", v26_3)));
    const player = sim.summon("minecraft:player", [0, 70, 0], {
      Rotation: [90, 0],
    });
    sim.run(
      "execute at @s anchored eyes positioned ^1 ^ ^2 run summon minecraft:marker ~ ~ ~",
      { self: player },
    );
    const [x, y, z] = sim.entities[1].nbt.Pos as number[];
    // Yaw 90 faces -x, so left is +z.
    expect([x, y, z].map((coord) => +coord.toFixed(6))).toEqual([-2, 71.62, 1]);
  });

  it("fails a /compute with a bare whole number past int range, like the game's parser", () => {
    const sim = new Sim(buildDatapack(new Datapack("test", v26_3)));
    sim.run(
      'execute store result score #a x run compute default integer {"type":"from_float","input":{"type":"mul","inputs":[100000000000,0.5]}}',
    );
    expect(sim.errors).toHaveLength(1);
    sim.run(
      'execute store result score #a x run compute default integer {"type":"from_float","input":{"type":"mul","inputs":[100000000.0,0.5]}}',
    );
    expect(sim.errors).toHaveLength(1);
    expect(sim.score("#a", "x")).toBe(50000000);
  });

  it("agrees on math`` between /compute and scoreboard operations", () => {
    const cases: [
      number,
      number,
      (score: Score, other: Score) => ReturnType<typeof math>,
      number,
    ][] = [
      [7, -3, (score, other) => math`${score} * ${other} + 2`, -19],
      [-7, 2, (score, other) => math`${score} / ${other}`, -4],
      [-7, 2, (score, other) => math`${score} % ${other}`, 1],
      [
        9,
        4,
        (score, other) =>
          math`min(${score}, ${other}) - abs(${other} - ${score})`,
        -1,
      ],
    ];
    for (const [left, right, formula, want] of cases) {
      expect(tickOnce(v1_21_4, left, right, formula).out).toBe(want);
      expect(tickOnce(v26_3, left, right, formula).out).toBe(want);
    }
  });

  it("computes exp, tanh, sigmoid and clamp, without overflow at large inputs", () => {
    const cases: [number, (score: Score) => ReturnType<typeof math>, number][] =
      [
        [1000, (score) => math`round(1000 * exp(${score} * 0.001))`, 2718],
        [500, (score) => math`round(1000 * tanh(${score} * 0.001))`, 462],
        [-500, (score) => math`round(1000 * tanh(${score} * 0.001))`, -462],
        [1000, (score) => math`round(1000 * sigmoid(${score} * 0.001))`, 731],
        [200, (score) => math`round(1000 * tanh(${score}))`, 1000],
        [-200, (score) => math`round(1000 * sigmoid(${score}))`, 0],
        [5, (score) => math`clamp(${score}, 0, 3)`, 3],
        [-5, (score) => math`clamp(${score}, 0, 3)`, 0],
      ];
    for (const [input, formula, want] of cases) {
      const { sim, out } = tickOnce(v26_3, input, 0, formula);
      expect(sim.errors).toEqual([]);
      expect(out).toBe(want);
    }
  });

  it("fails a /compute that overflows an int, where scoreboard operations wrap", () => {
    const dp = new Datapack("test", v26_3);
    const [score, out] = ["#a", "#out"].map((holder) =>
      dp.objective("x").score(ScoreTarget(holder)),
    );
    dp.tick((asServer) => {
      score.set(65536);
      asServer
        .execute()
        .storeResultScore(out)
        .run((asServerStoring) =>
          asServerStoring
            .compute()
            .defaultInteger(i.mul(i.score(score), i.score(score))),
        );
    });
    const sim = new Sim(buildDatapack(dp));
    sim.tick();
    expect(sim.errors).toHaveLength(1);
    expect(sim.score("#out", "x")).toBe(0);
    expect(
      tickOnce(v1_21_4, 65536, 65536, (x, y) => math`${x} * ${y}`).out,
    ).toBe(0);
  });

  it("does /compute float maths in 32-bit floats", () => {
    // 16777217 isn't a float, so it rounds to 16777216 on the way in: 25165824, not 25165825.
    expect(
      tickOnce(v26_3, 16777217, 0, (score) => math`${score} * 1.5`).out,
    ).toBe(25165824);
  });

  it("matches block states in if block", () => {
    const dp = new Datapack("test", v26_3);
    dp.tag("block", "slabs", { values: ["minecraft:stone_slab"] });
    const sim = new Sim(buildDatapack(dp));
    sim.run("setblock 0 64 0 stone_slab[type=bottom,waterlogged=false]");
    sim.run("execute store result score #bottom t if block 0 64 0 #test:slabs[type=bottom]");
    sim.run("execute store result score #top t if block 0 64 0 #test:slabs[type=top]");
    expect(sim.score("#bottom", "t")).toBe(1);
    expect(sim.score("#top", "t")).toBe(0);
  });

  it("runs execute as/at, tags, selectors, stores and block tags", () => {
    const dp = new Datapack("test", v26_3);
    dp.tag("block", "solid", { values: ["minecraft:stone"] });
    const sim = new Sim(buildDatapack(dp), {
      block: (_x, y) => (y < 64 ? "minecraft:stone" : "minecraft:air"),
    });
    sim.run(
      'summon minecraft:marker 0.5 64 0.5 {data:{id:"minecraft:stone",n:2b},Tags:["a"]}',
    );
    sim.run("summon minecraft:marker 5.5 70 0.5");
    sim.run("execute as @e[type=minecraft:marker,tag=!a] run tag @s add far");
    sim.run(
      "execute as @e[tag=a] at @s if block ~ ~-1 ~ #test:solid run scoreboard players set @s on_ground 1",
    );
    sim.run(
      "execute as @e[tag=far] at @s store result score @s on_ground if block ~ ~-1 ~ #test:solid",
    );
    sim.run(
      "execute positioned 0 64 0 as @e[distance=..2] store result storage test:s y double 0.5 run data get entity @s Pos[1] 10",
    );
    sim.run("execute as @e[tag=far] at @s run teleport @s ~ ~1 ~");
    sim.run("fill 4 69 0 6 69 0 minecraft:stone");
    sim.run(
      "execute align xz positioned ~0.5 ~ ~0.5 run summon minecraft:marker",
      { at: [-0.2, 1.7, 3.9] },
    );
    expect(sim.entities.at(-1)!.nbt.Pos).toEqual([-0.5, 1.7, 3.5]);
    expect(
      sim.run("execute as @e[tag=far] at @s if block ~ ~-1.5 ~ #test:solid"),
    ).toBe(1);
    const [near, far] = sim.entities;
    expect(far.nbt.Pos).toEqual([5.5, 71, 0.5]);
    expect(sim.score(near.uuid, "on_ground")).toBe(1);
    expect(sim.score(far.uuid, "on_ground")).toBe(0);
    expect(far.tags.has("far")).toBe(true);
    expect(near.nbt.data).toEqual({ id: "minecraft:stone", n: 2 });
    expect(sim.storage("test:s").y).toBe(320);
    expect(sim.errors).toEqual([]);
  });

  it("runs the rest of an execute summon chain as the new entity", () => {
    const sim = new Sim(new Map());
    sim.run(
      "execute positioned 1 2 3 summon minecraft:marker run tag @s add fresh",
    );
    const [entity] = sim.entities;
    expect(entity.nbt.Pos).toEqual([1, 2, 3]);
    expect([...entity.tags]).toEqual(["fresh"]);
  });

  it("returns from a function and reads its result", () => {
    const dp = new Datapack("test", v26_3);
    const files = new Map(buildDatapack(dp));
    files.set("data/test/function/f.mcfunction", "return 42\nsay unreachable");
    files.set(
      "data/test/function/g.mcfunction",
      "execute store result score #r x run function test:f",
    );
    const sim = new Sim(files);
    sim.run("function test:g");
    expect(sim.score("#r", "x")).toBe(42);
  });

  it("appends and prepends to a storage list, creating it when missing", () => {
    const sim = new Sim(new Map());
    sim.run('data modify storage t:s story append value " Once"');
    sim.run('data modify storage t:s story append value " upon"');
    sim.run("data modify storage t:s story prepend value 0");
    expect(sim.storage("t:s").story).toEqual([0, " Once", " upon"]);
    expect(sim.errors).toEqual([]);
  });

  it("rolls uniform providers within their bounds", () => {
    const sim = new Sim(new Map());
    for (let run = 0; run < 50; run++) {
      sim.run(
        'execute store result score #i x run compute default integer {"type":"uniform","min":3,"max":5}',
      );
      sim.run(
        'execute store result score #f x run compute default float {"type":"uniform","min":0.0,"max":1.0} 100',
      );
      expect(sim.score("#i", "x")).toBeGreaterThanOrEqual(3);
      expect(sim.score("#i", "x")).toBeLessThanOrEqual(5);
      expect(sim.score("#f", "x")).toBeGreaterThanOrEqual(0);
      expect(sim.score("#f", "x")).toBeLessThan(100);
    }
    expect(sim.errors).toEqual([]);
  });

  it("slices strings and reads a string's length", () => {
    const sim = new Sim(new Map());
    sim.run('data modify storage t:s text set value "Lily"');
    sim.run("data modify storage t:s char set string storage t:s text 0 1");
    sim.run("data modify storage t:s text set string storage t:s text 1");
    sim.run("execute store result score #n x run data get storage t:s text");
    expect(sim.storage("t:s")).toMatchObject({ char: "L", text: "ily" });
    expect(sim.score("#n", "x")).toBe(3);
    expect(sim.errors).toEqual([]);
  });

  it("enables a trigger, creating the score at 0", () => {
    const sim = new Sim(new Map());
    sim.run("scoreboard players enable #p t");
    sim.run("scoreboard players set #q t 3");
    sim.run("scoreboard players enable #q t");
    expect([sim.score("#p", "t"), sim.score("#q", "t")]).toEqual([0, 3]);
    expect(sim.errors).toEqual([]);
  });

  it("turns an int into its text with set string", () => {
    const sim = new Sim(new Map());
    sim.run("data modify storage t:s n set value 15");
    sim.run("data modify storage t:s n set string storage t:s n");
    expect(sim.storage("t:s")).toMatchObject({ n: "15" });
    expect(sim.errors).toEqual([]);
  });

  it("fills macro lines from inline or stored arguments, and fails a call missing one", () => {
    const sim = new Sim(
      new Map([
        [
          "data/t/function/m.mcfunction",
          "$scoreboard players set #$(who) x $(n)",
        ],
      ]),
    );
    sim.run("function t:m {who:a,n:3}");
    sim.run("data modify storage t:s args set value {who:b,n:4}");
    sim.run("function t:m with storage t:s args");
    expect([sim.score("#a", "x"), sim.score("#b", "x")]).toEqual([3, 4]);
    expect(sim.errors).toEqual([]);
    sim.run("function t:m {who:c}");
    expect(sim.score("#c", "x")).toBeUndefined();
    expect(sim.errors).toHaveLength(1);
  });
});

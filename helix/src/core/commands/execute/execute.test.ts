import { describe, it, expect } from "vitest";
import {
  Datapack,
  Objective,
  ScoreTarget,
  Selector,
  Id,
  NbtPath,
  Pos,
  Range,
  Block,
  Jukebox,
  Item,
  Relation,
} from "../../../index";
import { v26_2 } from "../../../versions/profiles";
import { buildDatapack } from "../../codegen/codegen";

function render(build: (ctx: any) => void): string[] {
  const dp = new Datapack("t", v26_2);
  dp.public("f").build(build);
  buildDatapack(dp);
  return dp.files.get("f")!.split("\n");
}

const dummy = new Objective("d");
const D = (n: string) => dummy.score(ScoreTarget(n));

describe("ctx.execute() chain builder", () => {
  it("renders an if-block predicate's block-entity NBT version-aware", () => {
    // The block data can hold a version-dependent item stack, so the clause must render
    // with a profile.
    const [line] = render((ctx) =>
      ctx
        .execute()
        .ifBlock(
          Pos(1, 2, 3),
          Block.JUKEBOX.data(
            Jukebox({ recordItem: Item.MUSIC_DISC_11.count(1) }),
          ),
        )
        .run((b: any) => b.say("x")),
    );
    expect(line).toContain(
      'if block 1 2 3 minecraft:jukebox{RecordItem:{id:"minecraft:music_disc_11",count:1}}',
    );
  });

  it("composes store + if + run in author order", () => {
    const [line] = render((ctx) =>
      ctx
        .execute()
        .storeSuccessScore(D("#x.30"))
        .ifScoreMatches(D("#x"), new Range(1073741824, undefined))
        .run((b: any) => D("#x").remove(1073741824)),
    );
    expect(line).toBe(
      "execute store success score #x.30 d if score #x d matches 1073741824.. run scoreboard players remove #x d 1073741824",
    );
  });

  it("renders as/in/positioned context shifts with a function run target", () => {
    const dp = new Datapack("t", v26_2);
    const fn = dp.public("target");
    fn.build(() => {});
    dp.public("f").build((ctx) =>
      ctx
        .execute()
        .as(Selector.uuid("d4bd74a7-4e82-4a07-8850-dfc4d89f9e2f"))
        .in(Id("minecraft:overworld"))
        .positioned(Pos.exact(0, 0, 0))
        .run((b: any) => b.call(fn)),
    );
    buildDatapack(dp);
    expect(dp.files.get("f")).toBe(
      "execute as d4bd74a7-4e82-4a07-8850-dfc4d89f9e2f in minecraft:overworld positioned 0.0 0.0 0.0 run function t:target",
    );
  });

  it("renders anchored + if/unless block guards", () => {
    const [line] = render((ctx) =>
      ctx
        .execute()
        .anchored("eyes")
        .positioned(Pos.local(0, 0, 0.5))
        .unlessBlock(Pos.here(), Block("#minecraft:air"))
        .run((b: any) => D("#hit").set(1)),
    );
    expect(line).toBe(
      "execute anchored eyes positioned ^ ^ ^0.5 unless block ~ ~ ~ #minecraft:air run scoreboard players set #hit d 1",
    );
  });

  it("renders facing <pos> and facing entity <sel> <anchor>", () => {
    const [line] = render((ctx) =>
      ctx
        .execute()
        .anchored("eyes")
        .facingEntity(Selector.allEntities().tag("anchor").limit(1), "feet")
        .facing(Pos.here())
        .run((b: any) => D("#x").set(1)),
    );
    expect(line).toBe(
      "execute anchored eyes facing entity @e[tag=anchor,limit=1] feet facing ~ ~ ~ run scoreboard players set #x d 1",
    );
  });

  it("supports store result storage and score get run targets", () => {
    const [line] = render((ctx) =>
      ctx
        .execute()
        .storeResultStorage(Id("t:temp"), NbtPath("matrix.x"), "double", 1)
        .run((b: any) => D("#x").get(b)),
    );
    expect(line).toBe(
      "execute store result storage t:temp matrix.x double 1 run scoreboard players get #x d",
    );
  });

  it("stores a computed value into a bossbar", () => {
    const [line] = render((ctx) =>
      ctx
        .execute()
        .storeResultBossbar(Id("t:king"), "value")
        .run((b: any) => D("#hp").get(b)),
    );
    expect(line).toBe(
      "execute store result bossbar t:king value run scoreboard players get #hp d",
    );
  });

  it("returnRun renders `return run <command>` and nests under execute", () => {
    const dp = new Datapack("t", v26_2);
    const fn = dp.public("m");
    fn.build(() => {});
    dp.public("f").build((ctx) =>
      ctx
        .execute()
        .ifEntity(Selector.self().xRotation(new Range(-90, -90)))
        .run((b: any) => b.returnRun((r: any) => r.call(fn))),
    );
    buildDatapack(dp);
    expect(dp.files.get("f")).toBe(
      "execute if entity @s[x_rotation=-90] run return run function t:m",
    );
  });

  it("ifFunction branches on a function's return value", () => {
    const dp = new Datapack("t", v26_2);
    const probe = dp.public("probe");
    probe.build((ctx) => ctx.return_(1));
    dp.public("f").build((ctx) =>
      ctx
        .execute()
        .ifFunction(probe)
        .run((b: any) => b.say("hit")),
    );
    buildDatapack(dp);
    expect(dp.files.get("f")).toBe("execute if function t:probe run say hit");
  });

  it("on <relation> swaps the executor", () => {
    const [line] = render((ctx) =>
      ctx
        .execute()
        .on(Relation.TARGET)
        .run((b: any) => b.say("you")),
    );
    expect(line).toBe("execute on target run say you");
  });

  it("swap emits the >< operator", () => {
    const [line] = render((ctx) => void D("#x").swap(D("#z"), ctx));
    expect(line).toBe("scoreboard players operation #x d >< #z d");
  });

  it("teleport resolves the targets+location overload (not the destination leaf)", () => {
    const [a, b] = render((ctx) => {
      Selector.self().pos.set(Pos.local(1, 0, 0));
      Selector.self().pos.set(Pos.exact(0, 0, 0), { rotation: Pos.exact(0, 0) });
    });
    expect(a).toBe("teleport @s ^1 ^ ^");
    expect(b).toBe("teleport @s 0.0 0.0 0.0 0.0 0.0");
  });
});

describe("dimension, heightmap and container clauses", () => {
  it("renders if/unless dimension and positioned over", () => {
    const [line] = render((ctx) =>
      ctx
        .execute()
        .unlessDimension(Id("minecraft:overworld"))
        .positionedOver("motion_blocking")
        .run((b: any) => b.say("x")),
    );
    expect(line).toBe(
      "execute unless dimension minecraft:overworld positioned over motion_blocking run say x",
    );
  });

  it("renders if items block with a slot range", () => {
    const [line] = render((ctx) =>
      ctx
        .execute()
        .ifItemsBlock(Pos.here(), "container.*", Item.DRAGON_EGG)
        .run((b: any) => b.say("x")),
    );
    expect(line).toBe(
      "execute if items block ~ ~ ~ container.* minecraft:dragon_egg run say x",
    );
  });

  it("renders if data entity", () => {
    const [line] = render((ctx) =>
      ctx
        .execute()
        .ifEntityData(
          Selector.self(),
          NbtPath(
            'SelectedItem.components."minecraft:charged_projectiles"[{id:"minecraft:crossbow"}]',
          ),
        )
        .run((b: any) => b.say("x")),
    );
    expect(line).toBe(
      'execute if data entity @s SelectedItem.components."minecraft:charged_projectiles"[{id:"minecraft:crossbow"}] run say x',
    );
  });
});

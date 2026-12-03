import { NbtPath } from "../../values/nbt/path";
import { describe, it, expect } from "vitest";
import {
  Datapack,
  Objective,
  ScoreTarget,
  Selector,
  Id,
  Pos,
  Range,
  Block,
  Jukebox,
  Item,
  Relation,
} from "../../../index";
import { v26_2 } from "../../../versions/profiles";
import { buildDatapack } from "../../codegen/codegen";

function render(build: (asCaller: any) => void): string[] {
  const dp = new Datapack("t", v26_2);
  dp.public("f").build(build);
  buildDatapack(dp);
  return dp.files.get("f")!.split("\n");
}

const dummy = new Objective("d");
const dummyScore = (holder: string) => dummy.score(ScoreTarget(holder));

describe("ctx.execute() chain builder", () => {
  it("renders an if-block predicate's block-entity NBT version-aware", () => {
    // The block data can hold a version-dependent item stack, so the clause must render
    // with a profile.
    const [line] = render((asCaller) =>
      asCaller
        .execute()
        .ifBlock(
          Pos(1, 2, 3),
          Block.JUKEBOX.data(
            Jukebox({ recordItem: Item.MUSIC_DISC_11.count(1) }),
          ),
        )
        .run((asCallerIf: any) => asCallerIf.say("x")),
    );
    expect(line).toContain(
      'if block 1 2 3 minecraft:jukebox{RecordItem:{id:"minecraft:music_disc_11",count:1}}',
    );
  });

  it("composes store + if + run in author order", () => {
    const [line] = render((asCaller) =>
      asCaller
        .execute()
        .storeSuccessScore(dummyScore("#x.30"))
        .ifScoreMatches(dummyScore("#x"), new Range(1073741824, undefined))
        .run(() => dummyScore("#x").remove(1073741824)),
    );
    expect(line).toBe(
      "execute store success score #x.30 d if score #x d matches 1073741824.. run scoreboard players remove #x d 1073741824",
    );
  });

  it("renders as/in/positioned context shifts with a function run target", () => {
    const dp = new Datapack("t", v26_2);
    const fn = dp.public("target");
    fn.build(() => {});
    dp.public("f").build((asCaller) =>
      asCaller
        .execute()
        .as(Selector.uuid("d4bd74a7-4e82-4a07-8850-dfc4d89f9e2f"))
        .in(Id("minecraft:overworld"))
        .positioned(Pos.exact(0, 0, 0))
        .run(() => fn.run()),
    );
    buildDatapack(dp);
    expect(dp.files.get("f")).toBe(
      "execute as d4bd74a7-4e82-4a07-8850-dfc4d89f9e2f in minecraft:overworld positioned 0.0 0.0 0.0 run function t:target",
    );
  });

  it("renders anchored + if/unless block guards", () => {
    const [line] = render((asCaller) =>
      asCaller
        .execute()
        .anchored("eyes")
        .positioned(Pos.local(0, 0, 0.5))
        .unlessBlock(Pos.here(), Block("#minecraft:air"))
        .run(() => dummyScore("#hit").set(1)),
    );
    expect(line).toBe(
      "execute anchored eyes positioned ^ ^ ^0.5 unless block ~ ~ ~ #minecraft:air run scoreboard players set #hit d 1",
    );
  });

  it("renders facing <pos> and facing entity <sel> <anchor>", () => {
    const [line] = render((asCaller) =>
      asCaller
        .execute()
        .anchored("eyes")
        .facingEntity(Selector.allEntities().tag("anchor").limit(1), "feet")
        .facing(Pos.here())
        .run(() => dummyScore("#x").set(1)),
    );
    expect(line).toBe(
      "execute anchored eyes facing entity @e[tag=anchor,limit=1] feet facing ~ ~ ~ run scoreboard players set #x d 1",
    );
  });

  it("supports store result storage and score get run targets", () => {
    const [line] = render((asCaller) =>
      asCaller
        .execute()
        .storeResultStorage(Id("t:temp"), NbtPath("matrix.x"), "double", 1)
        .run((asCallerStoring: any) => dummyScore("#x").get(asCallerStoring)),
    );
    expect(line).toBe(
      "execute store result storage t:temp matrix.x double 1 run scoreboard players get #x d",
    );
  });

  it("stores a computed value into a bossbar", () => {
    const [line] = render((asCaller) =>
      asCaller
        .execute()
        .storeResultBossbar(Id("t:king"), "value")
        .run((asCallerStoring: any) => dummyScore("#hp").get(asCallerStoring)),
    );
    expect(line).toBe(
      "execute store result bossbar t:king value run scoreboard players get #hp d",
    );
  });

  it("returnRun renders `return run <command>` and nests under execute", () => {
    const dp = new Datapack("t", v26_2);
    const fn = dp.public("m");
    fn.build(() => {});
    dp.public("f").build((asCaller) =>
      asCaller
        .execute()
        .ifEntity(Selector.self().xRotation(new Range(-90, -90)))
        .run((asCallerIf: any) => asCallerIf.returnRun(() => fn.run())),
    );
    buildDatapack(dp);
    expect(dp.files.get("f")).toBe(
      "execute if entity @s[x_rotation=-90] run return run function t:m",
    );
  });

  it("ifFunction branches on a function's return value", () => {
    const dp = new Datapack("t", v26_2);
    const probe = dp.public("probe");
    probe.build((asCaller) => asCaller.return_(1));
    dp.public("f").build((asCaller) =>
      asCaller
        .execute()
        .ifFunction(probe)
        .run((asCallerIf: any) => asCallerIf.say("hit")),
    );
    buildDatapack(dp);
    expect(dp.files.get("f")).toBe("execute if function t:probe run say hit");
  });

  it("on <relation> swaps the executor", () => {
    const [line] = render((asCaller) =>
      asCaller
        .execute()
        .on(Relation.TARGET)
        .run((asTarget: any) => asTarget.say("you")),
    );
    expect(line).toBe("execute on target run say you");
  });

  it("swap emits the >< operator", () => {
    const [line] = render(
      (asCaller) => void dummyScore("#x").swap(dummyScore("#z"), asCaller),
    );
    expect(line).toBe("scoreboard players operation #x d >< #z d");
  });

  it("teleport resolves the targets+location overload (not the destination leaf)", () => {
    const [first, second] = render(() => {
      Selector.self().pos.set(Pos.local(1, 0, 0));
      Selector.self().pos.set(Pos.exact(0, 0, 0), {
        rotation: Pos.exact(0, 0),
      });
    });
    expect(first).toBe("teleport @s ^1 ^ ^");
    expect(second).toBe("teleport @s 0.0 0.0 0.0 0.0 0.0");
  });
});

describe("dimension, heightmap and container clauses", () => {
  it("renders if/unless dimension and positioned over", () => {
    const [line] = render((asCaller) =>
      asCaller
        .execute()
        .unlessDimension(Id("minecraft:overworld"))
        .positionedOver("motion_blocking")
        .run((asCallerUnless: any) => asCallerUnless.say("x")),
    );
    expect(line).toBe(
      "execute unless dimension minecraft:overworld positioned over motion_blocking run say x",
    );
  });

  it("renders if items block with a slot range", () => {
    const [line] = render((asCaller) =>
      asCaller
        .execute()
        .ifItemsBlock(Pos.here(), "container.*", Item.DRAGON_EGG)
        .run((asCallerIf: any) => asCallerIf.say("x")),
    );
    expect(line).toBe(
      "execute if items block ~ ~ ~ container.* minecraft:dragon_egg run say x",
    );
  });

  it("renders if data entity", () => {
    const [line] = render((asCaller) =>
      asCaller
        .execute()
        .ifEntityData(
          Selector.self(),
          NbtPath(
            'SelectedItem.components."minecraft:charged_projectiles"[{id:"minecraft:crossbow"}]',
          ),
        )
        .run((asCallerIf: any) => asCallerIf.say("x")),
    );
    expect(line).toBe(
      'execute if data entity @s SelectedItem.components."minecraft:charged_projectiles"[{id:"minecraft:crossbow"}] run say x',
    );
  });
});

// A mob registered on a bare pack, with no twine module around it.
import { describe, expect, it } from "vitest";
import {
  Block,
  Datapack,
  Display,
  Husk,
  buildDatapack,
  quat,
  v26_3,
} from "@helix-mc/helix";
import { defineMob } from ".";

describe("mob", () => {
  it("registers on a plain Datapack and exposes wake, tick and its refs", () => {
    const dp = new Datapack("test", v26_3);
    const mob = defineMob(Husk({}), Display(Block.STONE))
      .gesture("nod", { members: [0], pivot: [0, 0, 0], rotate: quat("x", 20) })
      .build("golem");
    expect(() => mob.summon).toThrow(/after the mob registers/);
    mob.register(dp.group("golem"));
    dp.public("tick", "tick").build((asServer) => mob.tick(asServer));
    dp.public("wake").build(() => mob.wake.run());
    expect(mob.gestures.nod.getName()).toBe("golem/nod");
    expect(mob.preview().members).toHaveLength(1);
    const files = buildDatapack(dp);
    const text = (name: string) =>
      String(files.get(`data/test/function/${name}.mcfunction`));
    expect(text("tick")).toContain(
      "run function test:zzzprivate/golem/tick_one",
    );
    expect(text("zzzprivate/golem/tick_one")).toContain(
      "function test:zzzprivate/golem/face_one",
    );
    expect(text("golem/summon")).toContain(
      'summon minecraft:husk ~ ~ ~ {Tags:["golem","golem.new"]}',
    );
  });
});

describe("mob refresh", () => {
  const build = (scale: number) => {
    const dp = new Datapack("test", v26_3);
    const mob = defineMob(
      Husk({}),
      Display(Block.STONE, { scale: [scale, scale, scale] }),
    ).build("golem");
    mob.register(dp.group("golem"));
    dp.public("wake").build(() => mob.wake.run());
    const all = [...buildDatapack(dp)]
      .map(([file, text]) => `== ${file}\n${text}`)
      .join("\n");
    return { all, stamp: all.match(/mob\.ver matches (-?\d+)/)![1] };
  };

  it("stamps new mobs and swaps an older build's model on wake, keeping other riders", () => {
    const { all, stamp } = build(1);
    expect(all).toContain(
      `scoreboard players set @e[distance=..1,tag=golem,tag=golem.new,type=minecraft:husk] mob.ver ${stamp}`,
    );
    expect(all).toMatch(
      new RegExp(
        `unless score @s mob\\.ver matches ${stamp} at @s run function test:\\S*golem/refresh`,
      ),
    );
    expect(all).toContain("ride @s dismount");
    expect(all).toMatch(
      /on passengers unless entity @s\[tag=golem_rig\] run function/,
    );
  });

  it("changes the stamp only when the mob changes", () => {
    expect(build(2).stamp).not.toBe(build(1).stamp);
    expect(build(1).stamp).toBe(build(1).stamp);
  });
});

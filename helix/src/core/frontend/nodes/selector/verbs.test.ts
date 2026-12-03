import { describe, expect, it } from "vitest";
import {
  Datapack,
  EntityType,
  Interaction,
  Objective,
  Pos,
  Relation,
  ScoreTarget,
  Selector,
  StorageData,
} from "../../../../index";
import { v26_3 } from "../../../../versions/profiles";
import { buildDatapack } from "../../../codegen/codegen";
import { Sim } from "../../../sim";

const build = (
  body: Parameters<ReturnType<Datapack["public"]>["build"]>[0],
) => {
  const dp = new Datapack("t", v26_3);
  dp.public("f").build(body);
  return buildDatapack(dp);
};
const lines = (files: Map<string, string>) =>
  [...files]
    .filter(([file]) => file.endsWith(".mcfunction"))
    .map(([, text]) => text)
    .join("\n");

describe("entity verbs", () => {
  it("summons and runs the body as the new entity", () => {
    const files = build((asCaller) =>
      asCaller.summon(Interaction({ tags: ["box"] }), Pos.rel(0, 1, 0), (asSummoned) =>
        asSummoned.self.tags.add("set"),
      ),
    );
    const sim = new Sim(files);
    sim.load();
    sim.run("function t:f", { at: [0, 64, 0] });
    const [entity] = sim.entities;
    expect(entity.type).toBe("minecraft:interaction");
    expect([...entity.tags]).toEqual(["box", "set"]);
    expect((entity.nbt.Pos as number[])[1]).toBe(65);
    expect(sim.errors).toEqual([]);
  });

  it("refuses passengers with a body", () => {
    expect(() =>
      build((asCaller) =>
        asCaller.summon(
          Interaction({ passengers: [Interaction({}).asPassenger()] }),
          undefined,
          () => {},
        ),
      ),
    ).toThrow(/passengers/);
  });

  it("runs as each, as relations, and kills riders first", () => {
    const out = lines(
      build((asCaller) => {
        Selector.allEntities()
          .type(EntityType.PIG)
          .forEach((asCallerEach) => asCallerEach.say("hi"));
        asCaller.self.on(Relation.PASSENGERS, (asPassenger) => asPassenger.say("rider"));
        asCaller.self.killWithPassengers();
      }),
    );
    expect(out).toContain("execute as @e[type=minecraft:pig] at @s run say hi");
    expect(out).toContain("execute on passengers run say rider");
    expect(out).toMatch(/execute on passengers run function (t:\S+)\nkill @s/);
  });

  it("stores a scaled score in real units", () => {
    const len = new Objective("len").score(Selector.self()).scaled(1000);
    const box = StorageData<{ w: number }>(
      new Datapack("u", v26_3).storage("box"),
    );
    const out = lines(build(() => void box.w.set(len)));
    expect(out).toContain(
      "execute store result storage u:box w double 0.001 run scoreboard players get @s len",
    );
  });

  it("counts down to zero and stops", () => {
    const cd = new Objective("cd").score(ScoreTarget("#t"));
    const sim = new Sim(build(() => void cd.countDown()));
    sim.load();
    sim.run("scoreboard objectives add cd dummy");
    sim.run("scoreboard players set #t cd 2");
    for (let i = 0; i < 4; i++) sim.run("function t:f");
    expect(sim.score("#t", "cd")).toBe(0);
  });
});

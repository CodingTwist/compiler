import { describe, expect, it } from "vitest";
import {
  Datapack,
  EntityType,
  Objective,
  ScoreTarget,
  Time,
} from "../../index";
import { v26_3 } from "../../versions/profiles";
import { buildDatapack } from "../codegen/codegen";
import { Sim } from "../sim";

const woke = new Objective("woke");
const pack = () => {
  const dp = new Datapack("t", v26_3);
  dp.public("f").build((asCaller) =>
    asCaller.wait(Time(5), (asCallerLater) => asCallerLater.summon(EntityType.MARKER)),
  );
  dp.public("g").build((asCaller) =>
    asCaller.wait(Time(3), () => void woke.score(ScoreTarget("#server")).add(1)),
  );
  return buildDatapack(dp);
};

describe("ctx.wait", () => {
  it("wakes each entity on its own due tick, where it is", () => {
    const sim = new Sim(pack());
    sim.load();
    const entity = sim.summon("minecraft:pig", [0, 64, 0]);
    const second = sim.summon("minecraft:pig", [10, 64, 0]);
    const third = sim.summon("minecraft:pig", [20, 64, 0]);
    sim.run("function t:f", { self: entity, at: [0, 64, 0] });
    sim.tick();
    sim.tick();
    sim.run("function t:f", { self: second, at: [10, 64, 0] });
    sim.run("function t:f", { self: third, at: [20, 64, 0] });
    sim.run("kill @s", { self: third });
    const markers = () =>
      sim.entities
        .filter((marker) => marker.type === "minecraft:marker")
        .map((marker) => (marker.nbt.Pos as number[])[0]);
    for (let i = 0; i < 4; i++) sim.tick(); // t=6: a (due 5) woke, b (due 7) hasn't
    expect(markers()).toEqual([0]);
    sim.tick();
    expect(markers()).toEqual([0, 10]);
    for (let i = 0; i < 10; i++) sim.tick();
    expect(markers()).toEqual([0, 10]);
    expect(sim.errors).toEqual([]);
  });

  it("runs as the server when no entity calls it", () => {
    const sim = new Sim(pack());
    sim.load();
    sim.run("function t:g");
    sim.tick();
    sim.tick();
    expect(sim.score("#server", "woke")).toBeUndefined();
    sim.tick();
    expect(sim.score("#server", "woke")).toBe(1);
    expect(sim.errors).toEqual([]);
  });
});

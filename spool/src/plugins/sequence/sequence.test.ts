// Runs a sequence tick by tick in the helix simulator.
import { describe, expect, it } from "vitest";
import {
  Datapack,
  Objective,
  Range,
  Selector,
  Sim,
  buildDatapack,
  v26_3,
} from "@helix-mc/helix";
import { sequence } from ".";

describe("sequence", () => {
  it("counts per entity, runs matching steps, and stops after finish", () => {
    const dp = new Datapack("test", v26_3);
    const timer = new Objective("t");
    const hits = new Objective("hits");
    const seq = sequence(
      dp,
      "seq",
      {
        entities: () => Selector.allEntities().tag("door"),
        tag: "running",
        timer,
      },
      (seq) => [
        { at: Range.exactly(1), run: () => hits.score(Selector.self()).add(1) },
        { at: Range.atLeast(3), run: (asEntity) => seq.finish(asEntity) },
      ],
    );
    dp.public("go").build((asCaller) => {
      timer.init(asCaller);
      hits.init(asCaller);
      asCaller
        .execute()
        .as(Selector.allEntities().tag("door"))
        .run((asEntity) => seq.start(asEntity));
    });
    const sim = new Sim(buildDatapack(dp));
    const door = sim.summon("minecraft:marker", [0, 0, 0], { Tags: ["door"] });
    sim.run("function test:go");
    for (let i = 0; i < 5; i++) sim.tick();
    expect(sim.errors).toEqual([]);
    expect(sim.score(door.uuid, "hits")).toBe(1);
    expect(sim.score(door.uuid, "t")).toBeUndefined();
    expect(door.tags.has("running")).toBe(false);
  });
});

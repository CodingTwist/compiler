import { describe, expect, it, vi } from "vitest";
import { Datapack, Objective, ScoreTarget } from "../../index";
import { v26_3 } from "../../versions/profiles";
import { buildDatapack } from "../codegen/codegen";
import { Sim } from "../sim";

const hits = new Objective("hits");
const pack = () => {
  const dp = new Datapack("t", v26_3);
  dp.public("f").build((asCaller) => {
    asCaller.pick([
      [3, () => void hits.score(ScoreTarget("#a")).add(1)],
      [1, () => void hits.score(ScoreTarget("#b")).add(1)],
    ]);
    hits.score(ScoreTarget("#after")).add(1);
  });
  return buildDatapack(dp);
};

describe("ctx.pick", () => {
  it("splits the roll by cumulative weight and carries on after the pick", () => {
    const sim = new Sim(pack());
    sim.load();
    for (const roll of [0, 0.5, 0.74, 0.76]) {
      vi.spyOn(Math, "random").mockReturnValue(roll);
      sim.run("function t:f");
    }
    vi.restoreAllMocks();
    expect([
      sim.score("#a", "hits"),
      sim.score("#b", "hits"),
      sim.score("#after", "hits"),
    ]).toEqual([3, 1, 4]);
    expect(sim.errors).toEqual([]);
  });

  it("rejects no cases and bad weights", () => {
    const build = (cases: [number, () => void][]) => () => {
      const dp = new Datapack("t", v26_3);
      dp.public("f").build((asCaller) => asCaller.pick(cases));
      buildDatapack(dp);
    };
    expect(build([])).toThrow("at least one case");
    expect(build([[0.5, () => {}]])).toThrow("positive integers");
  });
});

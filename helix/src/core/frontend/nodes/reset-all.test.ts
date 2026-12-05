import { describe, it, expect } from "vitest";
import { Datapack } from "../../ir/datapack";
import { buildDatapack } from "../../codegen/codegen";
import { v26_3 } from "../../../versions/profiles";
import { Objective } from "./objective";
import { ScoreTarget } from "../../values/score_target";
import { Sim } from "../../sim";

describe("Objective.resetAll", () => {
  it("un-sets every holder on its objective only, in one command", () => {
    const [flags, other] = [new Objective("flags"), new Objective("other")];
    const dp = new Datapack("test", v26_3);
    dp.public("f").build(() => {
      flags.score(ScoreTarget("#a")).set(1);
      flags.score(ScoreTarget("#b")).set(2);
      other.score(ScoreTarget("#a")).set(3);
      flags.resetAll();
    });
    const out = buildDatapack(dp);
    expect(dp.files.get("f")).toContain("scoreboard players reset * flags");
    const sim = new Sim(out);
    sim.run("function test:f");
    expect(sim.score("#a", "flags")).toBeUndefined();
    expect(sim.score("#b", "flags")).toBeUndefined();
    expect(sim.score("#a", "other")).toBe(3);
  });
});

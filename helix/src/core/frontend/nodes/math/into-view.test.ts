import { describe, it, expect } from "vitest";
import { Datapack } from "../../../ir/datapack";
import { buildDatapack } from "../../../codegen/codegen";
import { v1_21_4, v26_3 } from "../../../../versions/profiles";
import { VersionProfile } from "../../../../versions/profile";
import { Objective } from "../objective";
import { ScoreTarget } from "../../../values/score_target";
import { StorageData } from "../data-view";
import { Sim } from "../../../sim";
import { math } from ".";

const work = new Objective("work");
const sc = (label: string) => work.score(ScoreTarget(`#${label}`));

/** Builds `f` with `build` and returns its lines. */
function emit(build: (dp: Datapack) => void, version: VersionProfile): string[] {
  const dp = new Datapack("test", version, undefined, {
    optimize: { internReads: false },
  });
  dp.public("f").build(() => build(dp));
  dp.report();
  return dp.files.get("f")!.split("\n").filter(Boolean);
}

const scratch = (dp: Datapack) =>
  StorageData<{ n: number; list: number[] }>(dp.storage("s"));

describe("math`` into a number view", () => {
  it("stores /compute's result straight into storage on 26.3", () => {
    const lines = emit(
      (dp) => math`floor(abs(${sc("a")}) * 10) % 10`.into(scratch(dp).list.index(3)),
      v26_3,
    );
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^execute store result storage test:s list\[3\] int 1 run compute /);
  });

  it("keeps `precision` steps for a float and scales them back out", () => {
    const [line] = emit(
      (dp) => math`sqrt(${sc("a")})`.into(scratch(dp).n, { type: "float" }),
      v26_3,
    );
    expect(line).toMatch(/^execute store result storage test:s n float 0\.001 run compute /);
  });

  it("goes through a score and one store below 26.3", () => {
    const lines = emit((dp) => math`${sc("a")} + 2`.into(scratch(dp).n), v1_21_4);
    expect(lines.at(-1)).toMatch(
      /^execute store result storage test:s n int 1 run scoreboard players get #f\.0 helix\.var$/,
    );
    expect(lines.length).toBeGreaterThan(1);
  });

  it("writes the value the formula gives, in the sim", () => {
    const dp = new Datapack("test", v26_3);
    const view = scratch(dp);
    dp.public("f").build(() => {
      sc("a").set(-37);
      math`floor(abs(${sc("a")}) / 10)`.into(view.n);
      math`${sc("a")} / 4`.into(view.list.index(0), { type: "float", precision: 100 });
    });
    const sim = new Sim(buildDatapack(dp));
    sim.run("data modify storage test:s list set value [0f]");
    sim.run("function test:f");
    expect(sim.errors).toEqual([]);
    expect(sim.storage("test:s")).toMatchObject({ n: 3, list: [-9.25] });
  });
});

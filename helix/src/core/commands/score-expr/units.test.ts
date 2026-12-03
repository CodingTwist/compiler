import { describe, expect, it } from "vitest";
import { Datapack } from "../../ir/datapack";
import { buildDatapack } from "../../codegen/codegen";
import { v1_21_4, v26_3 } from "../../../versions/profiles";
import type { VersionProfile } from "../../../versions/profile";
import { ScoreTarget } from "../../values/score_target";
import { math } from "../../frontend/nodes/math";
import { ScoreVec3 } from "../../frontend/nodes/score_vec3";
import type { Score } from "../../frontend/nodes/score";
import { Sim } from "../../sim";
import type { ScoreRangeNode } from "../if";

/** Runs `body` once as a tick on scores of objective `x`, and returns the sim and the rendered tick. */
function run(
  body: (named: (name: string) => Score) => void,
  version: VersionProfile = v26_3,
  seed: Record<string, number> = {},
) {
  const dp = new Datapack("test", version);
  const obj = dp.objective("x");
  dp.tick(() => body((label) => obj.score(ScoreTarget(`#${label}`))));
  const files = buildDatapack(dp);
  const sim = new Sim(files);
  for (const [label, value] of Object.entries(seed)) sim.setScore(`#${label}`, "x", value);
  sim.tick();
  const read = (label: string) => sim.score(`#${label}`, "x");
  const lines = [...dp.files.values()].join("\n");
  return { read, lines, errors: sim.errors };
}

describe("scaled scores", () => {
  it("keeps same-scale addition on the scoreboard, even without /compute", () => {
    const { read, lines } = run(
      (named) =>
        math`${named("p").scaled(1000)} + ${named("v").scaled(1000)} - 0.049`.into(
          named("p").scaled(1000),
        ),
      v1_21_4,
      { p: 2500, v: 100 },
    );
    expect(read("p")).toBe(2551);
    expect(lines).not.toContain("compute");
  });

  it("converts between scales through real values, rounding at the destination", () => {
    const { read, errors } = run(
      (named) => {
        math`${named("mm").scaled(1000)} * 0.995`.into(named("mm").scaled(1000));
        math`${named("mm").scaled(1000)}`.into(named("cm").scaled(100));
        math`len(vec(${named("a").scaled(1000)}, ${named("b").scaled(1000)}, 0))`.into(
          named("len").scaled(1000),
        );
      },
      v26_3,
      { mm: 1000, a: 3000, b: 4000 },
    );
    expect(errors).toEqual([]);
    expect(read("mm")).toBe(995);
    expect(read("cm")).toBe(100);
    expect(read("len")).toBe(5000);
  });

  it("cancels matching scales instead of dividing each slot out", () => {
    const { read, lines } = run(
      (named) =>
        math`${named("a").scaled(1000)} * ${named("sign")} / ${named("h").scaled(1000)}`.into(
          named("n").scaled(1000),
        ),
      v26_3,
      { a: 1500, sign: -1, h: 500 },
    );
    expect(read("n")).toBe(-3000);
    expect(lines).not.toContain("0.001");
  });

  it("reads a scaled slot into a plain score as its truncated real value", () => {
    const { read } = run(
      (named) => math`${named("mm").scaled(1000)} + 0.0`.into(named("n")),
      v26_3,
      { mm: 2750 },
    );
    expect(read("n")).toBe(2);
  });

  it("takes literals in real units for set and vectors", () => {
    const { read, lines } = run((named) => {
      named("d").scaled(1000).set(0.049);
      named("q").scaled(10000).set(0.96592583);
      math`vec(0.5, 1, -0.25)`.into(
        ScoreVec3.from((axis) => named(`v_${axis}`)).scaled(1000),
      );
    });
    expect(read("d")).toBe(49);
    expect(read("q")).toBe(9659);
    expect(read("v_z")).toBe(-250);
    expect(lines).toContain("scoreboard players set #d x 49");
  });

  it("rounds comparison bounds inward", () => {
    const score = new Datapack("t", v26_3)
      .objective("x")
      .score(ScoreTarget("#d"))
      .scaled(1000);
    const range = (node: unknown) => (node as ScoreRangeNode).range;
    expect(range(score.greaterThan(0.0205))).toMatchObject({ min: 21 });
    expect(range(score.lessThan(0.0205))).toMatchObject({ max: 20 });
    expect(range(score.atLeast(0.049))).toMatchObject({ min: 49 });
  });

  it("refuses scoreboard operations and compares across scales", () => {
    const obj = new Datapack("t", v26_3).objective("x");
    const mm = obj.score(ScoreTarget("#a")).scaled(1000);
    const cm = obj.score(ScoreTarget("#b")).scaled(100);
    expect(() => mm.lessThan(cm)).toThrow("scale 1000 with scale 100");
    expect(() => run((named) => named("a").scaled(1000).assign(named("b")))).toThrow(
      "scale 1000 with scale 1",
    );
    expect(() => mm.equal(0.0005)).toThrow("isn't a whole unit");
  });

  it("needs /compute to convert scales on older versions", () => {
    expect(() =>
      run(
        (named) => math`${named("a").scaled(1000)} * 0.5`.into(named("b").scaled(100)),
        v1_21_4,
      ),
    ).toThrow("26.3");
  });
});

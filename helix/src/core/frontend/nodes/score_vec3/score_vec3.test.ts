import { Storage } from "../../../values/storage";
import { describe, it, expect } from "vitest";
import { Datapack } from "../../../ir/datapack";
import { v1_21_4 } from "../../../../versions/profiles";
import { Objective } from "../objective";
import { ScoreVec3 } from "./vec";
import { ScoreTarget } from "../../../values/score_target";
import { Selector } from "../selector";
import { Path } from "../../../values/paths";
import { Id } from "../../../values/id";
import { NbtPath } from "../../../values/nbt";
import "../../../commands";

/** Build one function body and return its rendered command lines. */
function emit(
  build: (vec: (p: string) => ScoreVec3, sc: (n: string) => any) => void,
): string {
  const dp = new Datapack("test", v1_21_4);
  const work = new Objective("work");
  const vec = (p: string) =>
    new ScoreVec3(
      work.score(ScoreTarget(`#${p}_x`)),
      work.score(ScoreTarget(`#${p}_y`)),
      work.score(ScoreTarget(`#${p}_z`)),
    );
  const sc = (n: string) => work.score(ScoreTarget(`#${n}`));
  dp.public("f").build(() => build(vec, sc));
  dp.report();
  return [...dp.files.values()].join("\n");
}

describe("ScoreVec3", () => {
  it("emits component-wise =, -=, *= for assign/sub/scale", () => {
    const out = emit((vec, sc) => {
      vec("v").assign(vec("pos")).sub(vec("prev")).scale(sc("k"));
    });
    // assign
    expect(out).toContain(
      "scoreboard players operation #v_x work = #pos_x work",
    );
    expect(out).toContain(
      "scoreboard players operation #v_z work = #pos_z work",
    );
    // sub
    expect(out).toContain(
      "scoreboard players operation #v_y work -= #prev_y work",
    );
    // scale
    expect(out).toContain("scoreboard players operation #v_x work *= #k work");
  });

  it("computes a dot product into out, cross terms in an internal temp", () => {
    const out = emit((vec, sc) => {
      vec("a").dot(vec("b"), sc("dot"));
    });
    expect(out).toContain("scoreboard players operation #dot work = #a_x work");
    expect(out).toContain(
      "scoreboard players operation #dot work *= #b_x work",
    );
    expect(out).toContain("scoreboard players operation #_t0 work = #a_y work");
    expect(out).toContain(
      "scoreboard players operation #_t0 work *= #b_y work",
    );
    expect(out).toContain(
      "scoreboard players operation #dot work += #_t0 work",
    );
  });

  it("builds from a per-axis score with `from`", () => {
    const out = emit(() => {
      const work = new Objective("work");
      ScoreVec3.from((axis) => work.score(ScoreTarget(`#v${axis}`))).scale(
        work.score(ScoreTarget("#k")),
      );
    });
    expect(out).toContain("scoreboard players operation #vx work *= #k work");
    expect(out).toContain("scoreboard players operation #vz work *= #k work");
  });

  it("reads a 3-element NBT list into the components, optionally `at` a selector", () => {
    const out = emit((vec) => {
      vec("p").readEntity(Selector.nearest(), Path.Entity.Pos, 100);
      vec("q").readEntity(Selector.nearest(), Path.Entity.Pos, 100, {
        at: Selector.self(),
      });
    });
    expect(out).toContain(
      "execute store result score #p_x work run data get entity @p Pos[0] 100",
    );
    expect(out).toContain(
      "execute store result score #p_z work run data get entity @p Pos[2] 100",
    );
    // `at` rides the same chain, and the three `at @s` reads are grouped into one call.
    expect(out).toContain(
      "execute at @s run function test:zzzprivate/f/group_0",
    );
    expect(out).toContain(
      "execute store result score #q_y work run data get entity @p Pos[1] 100",
    );
  });

  it("reads a 3-element storage list into the components", () => {
    const out = emit((vec) => {
      vec("k").readStorage(new Storage("test:temp"), NbtPath("vec_k"), 100000);
    });
    expect(out).toContain(
      "execute store result score #k_y work run data get storage test:temp vec_k[1] 100000",
    );
  });

  it("writes the components back out into an NBT list", () => {
    const out = emit((vec) => {
      vec("v").storeEntity(
        Selector.self(),
        Path.Entity.Motion,
        "double",
        0.0001,
      );
    });
    expect(out).toContain(
      "execute store result entity @s Motion[0] double 0.0001 run scoreboard players get #v_x work",
    );
    expect(out).toContain(
      "execute store result entity @s Motion[2] double 0.0001 run scoreboard players get #v_z work",
    );
  });

  it("clamps every axis into [lo, hi] (< hi then > lo)", () => {
    const out = emit((vec, sc) => {
      vec("imp").clamp(sc("min"), sc("max"));
    });
    expect(out).toContain(
      "scoreboard players operation #imp_x work < #max work",
    );
    expect(out).toContain(
      "scoreboard players operation #imp_x work > #min work",
    );
    expect(out).toContain(
      "scoreboard players operation #imp_z work < #max work",
    );
  });
});

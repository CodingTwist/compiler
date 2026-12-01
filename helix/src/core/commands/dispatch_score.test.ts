// `ctx.dispatchScore`: pick a function by score range, call it, return its result.
import { describe, it, expect } from "vitest";
import { Datapack, Range, ScoreTarget } from "../../index";
import { v1_21_4 } from "../../versions/profiles";
import { buildDatapack } from "../codegen/codegen";
import { Sim } from "../sim";

function render(build: (ctx: any, dp: Datapack) => void) {
  const dp = new Datapack("testpack", v1_21_4);
  dp.public("f").build((ctx: any) => build(ctx, dp));
  buildDatapack(dp);
  return { dp, lines: dp.files.get("f")!.split("\n") };
}

describe("ctx.dispatchScore", () => {
  it("emits one guarded return-run clause per case, in order", () => {
    const { lines } = render((ctx, dp) => {
      const art = dp.objective("art");
      const ammo = art.score(ScoreTarget("#ammo"));
      const a = dp.public("a");
      a.build((c: any) => c.say("a"));
      const b = dp.public("b");
      b.build((c: any) => c.say("b"));
      ctx.dispatchScore(ammo, [
        { range: Range.exactly(1), fn: a },
        { range: Range.exactly(2), fn: b },
      ]);
    });
    expect(lines).toEqual([
      "execute if score #ammo art matches 1 run return run function testpack:a",
      "execute if score #ammo art matches 2 run return run function testpack:b",
    ]);
  });

  it("with no cases, emits nothing", () => {
    const { lines } = render((ctx, dp) => {
      const art = dp.objective("art");
      const ammo = art.score(ScoreTarget("#ammo"));
      ctx.dispatchScore(ammo, []);
    });
    expect(lines).toEqual([""]);
  });

  /** A pack whose public `f` says the value of `#s o` for 0..n-1, through `cases`. */
  function lookup(n: number, ranges = (i: number) => Range.exactly(i)) {
    const dp = new Datapack("testpack", v1_21_4);
    const s = dp.objective("o").score(ScoreTarget("#s"));
    dp.public("f").build((ctx: any) =>
      ctx.dispatchScore(
        s,
        Array.from({ length: n }, (_, i) => ({
          range: ranges(i),
          fn: (c: any) => c.say(`v${i}`),
        })),
      ),
    );
    return new Sim(buildDatapack(dp));
  }

  it("splits many disjoint cases into a binary search that reaches every case", () => {
    const sim = lookup(16);
    const top = sim.files
      .get("data/testpack/function/f.mcfunction")!
      .split("\n");
    expect(top).toHaveLength(2);
    expect(top[0]).toMatch(
      /^execute if score #s o matches 0\.\.7 run return run function /,
    );
    for (let i = 0; i < 16; i++) {
      sim.setScore("#s", "o", i);
      sim.run("function testpack:f");
    }
    expect(sim.said).toEqual(Array.from({ length: 16 }, (_, i) => `v${i}`));
    expect(sim.errors).toEqual([]);
  });

  it("sorts disjoint cases written in any order before splitting", () => {
    const sim = lookup(16, (i) => Range.exactly(15 - i));
    expect(
      sim.files.get("data/testpack/function/f.mcfunction")!.split("\n"),
    ).toHaveLength(2);
    sim.setScore("#s", "o", 3);
    sim.run("function testpack:f");
    expect(sim.said).toEqual(["v12"]);
  });

  it("runs nothing for a value in a gap or out of range", () => {
    const sim = lookup(16, (i) => Range.exactly(i * 2));
    for (const v of [1, 15, 31, -1, 99]) {
      sim.setScore("#s", "o", v);
      sim.run("function testpack:f");
    }
    expect(sim.said).toEqual([]);
  });

  it("keeps overlapping cases linear, so the first match still wins", () => {
    const sim = lookup(12, (i) => Range.atLeast(i));
    expect(
      sim.files.get("data/testpack/function/f.mcfunction")!.split("\n"),
    ).toHaveLength(12);
  });
});

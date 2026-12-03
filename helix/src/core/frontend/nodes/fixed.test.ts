import { describe, it, expect } from "vitest";
import { Datapack } from "../../ir/datapack";
import { v1_21_4 } from "../../../versions/profiles";
import { Objective } from "./objective";
import { Fixed } from "./fixed";
import { ScoreTarget } from "../../values/score_target";
import { NbtPath } from "../../values/nbt";
import { Selector } from "./selector";

/** Build one function body and return its rendered command lines. */
function emit(build: (sc: (label: string) => any) => void): string {
  const dp = new Datapack("test", v1_21_4);
  const work = new Objective("work");
  const sc = (label: string) => work.score(ScoreTarget(`#${label}`));
  dp.public("f").build(() => build(sc));
  dp.report();
  return dp.files.get("f")!;
}

describe("Fixed", () => {
  it("reads and stores entity NBT at its own scale", () => {
    const out = emit((sc) => {
      const y = new Fixed(sc("y"), 1000);
      y.read(Selector.self(), NbtPath("Pos[1]")).store(
        Selector.self(),
        NbtPath("Motion[1]"),
        "double",
        2,
      );
    });
    expect(out).toContain(
      "execute store result score #y work run data get entity @s Pos[1] 1000",
    );
    expect(out).toContain(
      "execute store result entity @s Motion[1] double 0.002 run scoreboard players get #y work",
    );
  });

  it("negate multiplies by the -1 slot; add/sub are plain integer ops", () => {
    const out = emit((sc) => {
      const fixed = new Fixed(sc("v"), 1000);
      fixed.assign(sc("a")).add(sc("b")).sub(sc("c")).negate(sc("neg_one"));
    });
    expect(out).toContain("scoreboard players operation #v work = #a work");
    expect(out).toContain("scoreboard players operation #v work += #b work");
    expect(out).toContain("scoreboard players operation #v work -= #c work");
    expect(out).toContain(
      "scoreboard players operation #v work *= #neg_one work",
    );
  });

  it("divide is precision-preserving: multiply by the scale slot, THEN divide", () => {
    const out = emit((sc) => {
      const frac = new Fixed(sc("frac"), 1000, sc("scale"));
      frac.assign(sc("coef")).divide(sc("dist_sq"));
    });
    // the *= scale must come before the /= divisor (this is the anti-truncation order)
    const lines = out.split("\n");
    const mul = lines.findIndex((line) => line.includes("#frac work *= #scale work"));
    const div = lines.findIndex((line) =>
      line.includes("#frac work /= #dist_sq work"),
    );
    expect(mul).toBeGreaterThanOrEqual(0);
    expect(div).toBeGreaterThan(mul);
  });

  it("mul (same-scale fixed multiply) divides the scale back out", () => {
    const out = emit((sc) => {
      const fixed = new Fixed(sc("a"), 1000, sc("scale"));
      fixed.mul(new Fixed(sc("b"), 1000, sc("scale")));
    });
    expect(out).toContain("scoreboard players operation #a work *= #b work");
    expect(out).toContain(
      "scoreboard players operation #a work /= #scale work",
    );
  });

  it("gain/reduce are unitless and leave the scale untouched; clamp is < hi then > lo", () => {
    const out = emit((sc) => {
      const fixed = new Fixed(sc("v"), 1000);
      fixed.gain(sc("k")).reduce(sc("div")).clamp(sc("lo"), sc("hi"));
    });
    expect(out).toContain("scoreboard players operation #v work *= #k work");
    expect(out).toContain("scoreboard players operation #v work /= #div work");
    const lines = out.split("\n");
    const lt = lines.findIndex((line) => line.includes("#v work < #hi work"));
    const gt = lines.findIndex((line) => line.includes("#v work > #lo work"));
    expect(lt).toBeGreaterThanOrEqual(0);
    expect(gt).toBeGreaterThan(lt);
  });

  it("without a scale score the literal scale is materialised into a temp", () => {
    // The scoreboard can't multiply by a literal, so the scale costs one extra `set`.
    // That's why `scaleScore` exists.
    const out = emit((sc) => new Fixed(sc("v"), 1000).divide(sc("d")));
    expect(out).toContain("scoreboard players set #_t0 work 1000");
    expect(out).toContain("scoreboard players operation #v work *= #_t0 work");
    expect(out).toContain("scoreboard players operation #v work /= #d work");
  });
});

import { describe, it, expect } from "vitest";
import { Datapack } from "../ir/datapack";
import { buildDatapack } from "../codegen/codegen";
import { math } from "../frontend/nodes/math";
import { v1_20_1, v1_21_4, v26_3 } from "../../versions/profiles";

/** Every function file, joined, after a full report build. */
function output(dp: Datapack): string {
  dp.report();
  return [...dp.files.values()].join("\n");
}

describe("ctx.let", () => {
  it("names holders per root function, shared by its bodies", () => {
    const dp = new Datapack("p", v1_21_4);
    const hp = dp.objective("hp").score("@s");
    dp.public("a").build((asCaller) => {
      const x = asCaller.let(5);
      asCaller.if(x.equal(5), (asCallerIf) => void asCallerIf.let(hp));
    });
    dp.public("b").build((asCaller) => void asCaller.let());
    const out = output(dp);
    expect(out).toContain("scoreboard players set #a.0 helix.var 5");
    expect(out).toContain(
      "scoreboard players operation #a.1 helix.var = @s hp",
    );
    expect(dp.functionRef("b")!.node.locals).toBe(1);
    expect(out).toContain("scoreboard objectives add helix.var dummy");
  });

  it("declares the objective only when a local is used", () => {
    const dp = new Datapack("p", v1_21_4);
    dp.public("a").build((asCaller) => asCaller.say("hi"));
    expect(output(dp)).not.toContain("helix.var");
  });

  it("lowers a math init for the target version", () => {
    for (const [version, expected] of [
      [
        v1_21_4,
        "scoreboard players operation #f.1 helix.var *= #f.0 helix.var",
      ],
      [v26_3, "execute store result score #f.1 helix.var run compute"],
    ] as const) {
      const dp = new Datapack("p", version);
      dp.public("f").build((asCaller) => {
        const x = asCaller.let(3);
        // Three commands as a chain, so 26.3 takes /compute.
        asCaller.let(math`${x} * ${x} + ${x}`);
      });
      buildDatapack(dp);
      expect(dp.files.get("f")).toContain(expected);
    }
  });

  it("records the branch taken on versions without return run", () => {
    const dp = new Datapack("p", v1_20_1);
    const score = dp.objective("s").score("#s");
    dp.public("f").build((asCaller) => {
      asCaller
        .if(score.equal(1), (asCallerIf) => void asCallerIf.say("one"))
        .elif(score.equal(2), (asCallerElif) => void asCallerElif.say("two"))
        .else((asCallerElse) => void asCallerElse.say("no"));
    });
    buildDatapack(dp);
    expect(dp.files.get("f")!.split("\n")).toEqual([
      "scoreboard players set #f.0 helix.var 0",
      "execute if score #f.0 helix.var matches 0 if score #s s matches 1 run scoreboard players set #f.0 helix.var 1",
      "execute if score #f.0 helix.var matches 0 if score #s s matches 2 run scoreboard players set #f.0 helix.var 2",
      "execute if score #f.0 helix.var matches 1 run say one",
      "execute if score #f.0 helix.var matches 2 run say two",
      "execute if score #f.0 helix.var matches 0 run say no",
    ]);
  });
});

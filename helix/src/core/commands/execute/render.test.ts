import { describe, it, expect } from "vitest";
import { Datapack, Objective, ScoreTarget, Selector } from "../../../index";
import { v26_2 } from "../../../versions/profiles";
import { buildDatapack } from "../../codegen/codegen";

function render(build: (asCaller: any) => void): string[] {
  const dp = new Datapack("t", v26_2);
  dp.public("f").build(build);
  buildDatapack(dp);
  return dp.files.get("f")!.split("\n");
}

const dummy = new Objective("d");
const dummyScore = (holder: string) => dummy.score(ScoreTarget(holder));

describe("run-clause peepholes", () => {
  it("splices a nested execute body into the parent's clauses", () => {
    const lines = render((asCaller) =>
      asCaller
        .execute()
        .as(Selector.allPlayers())
        .run((asTarget: any) =>
          asTarget
            .execute()
            .at(Selector.self())
            .run((asTargetThere: any) => asTargetThere.say("x")),
        ),
    );
    expect(lines).toEqual(["execute as @a at @s run say x"]);
  });

  it("drops the line for an empty body, unless a store clause reads its result", () => {
    expect(
      render((asCaller) =>
        asCaller
          .execute()
          .as(Selector.allPlayers())
          .run(() => {}),
      ),
    ).toEqual([""]);
    const [line] = render((asCaller) =>
      asCaller
        .execute()
        .storeSuccessScore(dummyScore("#ok"))
        .as(Selector.allPlayers())
        .run(() => {}),
    );
    expect(line).toBe(
      "execute store success score #ok d as @a run function t:zzzprivate/f/exec_0",
    );
  });
});

describe("entity-test limit peephole", () => {
  it("clips an unbounded if/unless entity to limit=1 when the chain runs something", () => {
    const [line] = render((asCaller) =>
      asCaller
        .execute()
        .unlessEntity(Selector.allEntities().tag("x"))
        .run((asCallerUnless: any) => asCallerUnless.say("none")),
    );
    expect(line).toBe("execute unless entity @e[tag=x,limit=1] run say none");
  });

  it("leaves a bare store+if entity chain alone - its result is the match count", () => {
    const [line] = render((asCaller) =>
      asCaller
        .execute()
        .storeResultScore(dummyScore("#n"))
        .ifEntity(Selector.allEntities().tag("x")),
    );
    expect(line).toBe("execute store result score #n d if entity @e[tag=x]");
  });
});

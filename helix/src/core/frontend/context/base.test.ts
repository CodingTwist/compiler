import { describe, it, expect } from "vitest";
import { Datapack } from "../../ir/datapack";
import { Selector } from "../nodes/selector";
import { v1_21_4 } from "../../../versions/profiles";
import type { FunctionContext } from "./index";

const WRONG = /while one of its branches is being built/;

/** Builds one function with `body`, returning its lines. */
function build(body: (asCaller: FunctionContext, dp: Datapack) => void): string[] {
  const dp = new Datapack("p", v1_21_4);
  dp.public("f").build((asCaller) => body(asCaller, dp));
  dp.report();
  return dp.files.get("f")!.trim().split("\n");
}

describe("writing to an outer context inside a branch", () => {
  const flag = (dp: Datapack) =>
    dp.objective("o").score(Selector.self()).equal(1);

  it("throws inside if, else, execute, repeat and forEach", () => {
    expect(() =>
      build((asCaller, dp) => void asCaller.if(flag(dp), () => asCaller.say("x"))),
    ).toThrow(WRONG);
    expect(() =>
      build((asCaller, dp) =>
        asCaller.if(flag(dp), (inner) => inner.say("a")).else(() => asCaller.say("x")),
      ),
    ).toThrow(WRONG);
    expect(() =>
      build((asCaller) =>
        asCaller
          .execute()
          .as(Selector.allPlayers())
          .run(() => asCaller.say("x")),
      ),
    ).toThrow(WRONG);
    expect(() => build((asCaller) => asCaller.repeat(2, () => asCaller.say("x")))).toThrow(
      WRONG,
    );
    expect(() =>
      build((asCaller) => Selector.allPlayers().forEach(() => asCaller.say("x"))),
    ).toThrow(WRONG);
  });

  it("still allows the branch's own context and the outer one after the branch", () => {
    const lines = build((asCaller, dp) => {
      asCaller.if(flag(dp), (inner) => inner.say("in"));
      asCaller.say("after");
    });
    expect(lines).toEqual([
      "execute if score @s o matches 1 run say in",
      "say after",
    ]);
  });

  it("allows a separate function built inside a build", () => {
    const lines = build((asCaller, dp) => {
      const other = dp.public("g").build((asOther) => asOther.say("g"));
      other.run();
    });
    expect(lines).toEqual(["function p:g"]);
  });
});

describe("FunctionRef.run", () => {
  it("calls the function in the innermost context", () => {
    const lines = build((asCaller, dp) => {
      const fn = dp.public("g").build((asOther) => asOther.say("g"));
      asCaller.if(dp.objective("o").score(Selector.self()).equal(1), () => fn.run());
    });
    expect(lines).toEqual(["execute if score @s o matches 1 run function p:g"]);
  });

  it("throws outside any builder", () => {
    const dp = new Datapack("p", v1_21_4);
    const fn = dp.public("g").build((asCaller) => asCaller.say("g"));
    expect(() => fn.run()).toThrow(/no active context/);
  });
});

import { describe, it, expect } from "vitest";
import { Datapack } from "../../ir/datapack";
import { Selector } from "../nodes/selector";
import { v1_21_4 } from "../../../versions/profiles";
import type { FunctionContext } from "./index";

const WRONG = /while one of its branches is being built/;

/** Builds one function with `body`, returning its lines. */
function build(body: (ctx: FunctionContext, dp: Datapack) => void): string[] {
  const dp = new Datapack("p", v1_21_4);
  dp.public("f").build((ctx) => body(ctx, dp));
  dp.report();
  return dp.files.get("f")!.trim().split("\n");
}

describe("writing to an outer context inside a branch", () => {
  const flag = (dp: Datapack) =>
    dp.objective("o").score(Selector.self()).equal(1);

  it("throws inside if, else, execute, repeat and forEach", () => {
    expect(() =>
      build((ctx, dp) => void ctx.if(flag(dp), () => ctx.say("x"))),
    ).toThrow(WRONG);
    expect(() =>
      build((ctx, dp) =>
        ctx.if(flag(dp), (inner) => inner.say("a")).else(() => ctx.say("x")),
      ),
    ).toThrow(WRONG);
    expect(() =>
      build((ctx) =>
        ctx
          .execute()
          .as(Selector.allPlayers())
          .run(() => ctx.say("x")),
      ),
    ).toThrow(WRONG);
    expect(() => build((ctx) => ctx.repeat(2, () => ctx.say("x")))).toThrow(
      WRONG,
    );
    expect(() =>
      build((ctx) => Selector.allPlayers().forEach(() => ctx.say("x"))),
    ).toThrow(WRONG);
  });

  it("still allows the branch's own context and the outer one after the branch", () => {
    const lines = build((ctx, dp) => {
      ctx.if(flag(dp), (inner) => inner.say("in"));
      ctx.say("after");
    });
    expect(lines).toEqual([
      "execute if score @s o matches 1 run say in",
      "say after",
    ]);
  });

  it("allows a separate function built inside a build", () => {
    const lines = build((ctx, dp) => {
      const other = dp.public("g").build((g) => g.say("g"));
      other.run();
    });
    expect(lines).toEqual(["function p:g"]);
  });
});

describe("FunctionRef.run", () => {
  it("calls the function in the innermost context", () => {
    const lines = build((ctx, dp) => {
      const g = dp.public("g").build((g) => g.say("g"));
      ctx.if(dp.objective("o").score(Selector.self()).equal(1), () => g.run());
    });
    expect(lines).toEqual(["execute if score @s o matches 1 run function p:g"]);
  });

  it("throws outside any builder", () => {
    const dp = new Datapack("p", v1_21_4);
    const g = dp.public("g").build((g) => g.say("g"));
    expect(() => g.run()).toThrow(/no active context/);
  });
});

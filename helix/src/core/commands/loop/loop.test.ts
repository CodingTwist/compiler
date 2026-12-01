import { describe, it, expect } from "vitest";
import { Datapack } from "../../ir/datapack";
import { Detect } from "../../frontend/detect";
import { Block, Pos } from "../../values";
import { or } from "../if";
import { v1_20_1, v26_2 } from "../../../versions/profiles";

const lines = (dp: Datapack, name: string) => dp.files.get(name)!.split("\n");

describe("ctx.while / ctx.repeat", () => {
  it("loops on a local counter when n is a score, the pass calling itself", () => {
    const dp = new Datapack("p", v26_2);
    const n = dp.objective("s").score("#n");
    dp.public("f").build((ctx) => ctx.repeat(n, (c) => c.say("hi")));
    dp.report();
    expect(lines(dp, "f")).toEqual([
      "scoreboard players set #f.0 helix.var 0",
      "execute if score #f.0 helix.var < #n s run function p:zzzprivate/f/while_0/pass_0",
    ]);
    expect(lines(dp, "zzzprivate/f/while_0/pass_0")).toEqual([
      "say hi",
      "scoreboard players add #f.0 helix.var 1",
      "execute if score #f.0 helix.var < #n s run return run function p:zzzprivate/f/while_0/pass_0",
    ]);
  });

  it("checks the condition after advancing in a self-calling pass", () => {
    const dp = new Datapack("p", v26_2);
    dp.public("f").build(
      (ctx) =>
        void ctx.while(
          Detect.block(Pos.here(), Block("#minecraft:air")),
          (c) => c.say("x"),
          {
            advance: (e) => e.positioned(Pos.local(0, 0, 1)),
          },
        ),
    );
    dp.report();
    expect(lines(dp, "f")).toEqual([
      "execute if block ~ ~ ~ #minecraft:air run function p:zzzprivate/f/while_0/pass_0",
    ]);
    expect(lines(dp, "zzzprivate/f/while_0/pass_0")).toEqual([
      "say x",
      "execute positioned ^ ^ ^1 if block ~ ~ ~ #minecraft:air run return run function p:zzzprivate/f/while_0/pass_0",
    ]);
  });

  it("unrolls a small fixed repeat with no counter", () => {
    const dp = new Datapack("p", v26_2);
    dp.public("f").build((ctx) => ctx.repeat(3, (c) => c.say("hi")));
    dp.report();
    expect(lines(dp, "f")).toEqual(["say hi", "say hi", "say hi"]);
  });

  it("sets i before each copy when the body reads it", () => {
    const dp = new Datapack("p", v26_2);
    const s = dp.objective("s").score("#s");
    dp.public("f").build((ctx) => ctx.repeat(2, (c, i) => s.assign(i, c)));
    dp.report();
    expect(lines(dp, "f")).toEqual([
      "scoreboard players set #f.0 helix.var 0",
      "scoreboard players operation #s s = #f.0 helix.var",
      "scoreboard players set #f.0 helix.var 1",
      "scoreboard players operation #s s = #f.0 helix.var",
    ]);
  });

  it("calls the body per copy when inline copies are over budget", () => {
    const dp = new Datapack("p", v26_2);
    dp.public("f").build((ctx) =>
      ctx.repeat(20, (c) => {
        c.say("a");
        c.say("b");
        c.say("c");
        c.say("d");
      }),
    );
    dp.report();
    expect(lines(dp, "f")).toEqual(
      Array(20).fill("function p:zzzprivate/f/while_0/pass_0"),
    );
    expect(lines(dp, "zzzprivate/f/while_0/pass_0")).toEqual([
      "say a",
      "say b",
      "say c",
      "say d",
    ]);
  });

  it("loops when the count is over budget, has a return, or unroll is off", () => {
    const big = new Datapack("p", v26_2);
    big.public("f").build((ctx) => ctx.repeat(100, (c) => c.say("hi")));
    big.report();
    expect(lines(big, "f")[1]).toMatch(
      /run function p:zzzprivate\/f\/while_0\/pass_0$/,
    );

    const ret = new Datapack("p", v26_2);
    ret.public("f").build((ctx) => ctx.repeat(3, (c) => void c.return_(1)));
    ret.report();
    expect(lines(ret, "f")[1]).toMatch(
      /run function p:zzzprivate\/f\/while_0\/pass_0$/,
    );

    const off = new Datapack("p", v26_2, undefined, {
      optimize: { unroll: false },
    });
    off.public("f").build((ctx) => ctx.repeat(3, (c) => c.say("hi")));
    off.report();
    expect(lines(off, "f")[1]).toMatch(
      /run function p:zzzprivate\/f\/while_0\/pass_0$/,
    );
  });

  it("unrolls while with a small max into guarded copies", () => {
    const dp = new Datapack("p", v26_2);
    const s = dp.objective("s").score("#s");
    dp.public("f").build(
      (ctx) => void ctx.while(s.equal(1), (c) => c.say("x"), { max: 3 }),
    );
    dp.report();
    expect(lines(dp, "f")).toEqual(
      Array(3).fill("execute if score #s s matches 1 run say x"),
    );
  });

  it("keeps while with max a counted loop when it advances or has an else", () => {
    const dp = new Datapack("p", v26_2);
    const s = dp.objective("s").score("#s");
    dp.public("f").build((ctx) => {
      ctx
        .while(s.equal(1), (c) => c.say("x"), { max: 3 })
        .else((c) => c.say("done"));
    });
    dp.report();
    expect(lines(dp, "f")).toEqual([
      "scoreboard players set #f.0 helix.var 3",
      "function p:zzzprivate/f/while_0",
    ]);
    expect(lines(dp, "zzzprivate/f/while_0")[0]).toBe(
      "execute if score #s s matches 1 if score #f.0 helix.var matches 1.. run return run function p:zzzprivate/f/while_0/pass_0",
    );
    expect(lines(dp, "zzzprivate/f/while_0/pass_0")).toEqual([
      "say x",
      "scoreboard players remove #f.0 helix.var 1",
      "return run function p:zzzprivate/f/while_0",
    ]);
  });

  it("unrolls on versions without return run", () => {
    const dp = new Datapack("p", v1_20_1);
    dp.public("f").build((ctx) => ctx.repeat(2, (c) => c.say("hi")));
    dp.report();
    expect(lines(dp, "f")).toEqual(["say hi", "say hi"]);
  });

  it("unrolls in place with a compile-time i", () => {
    const dp = new Datapack("p", v26_2);
    dp.public("f").build((ctx) =>
      ctx.repeat(3, (c, i) => c.say(`hi ${i}`), { unroll: true }),
    );
    dp.report();
    expect(lines(dp, "f")).toEqual(["say hi 0", "say hi 1", "say hi 2"]);
  });

  it("advances each pass and returns the exit from where the loop stopped", () => {
    const dp = new Datapack("p", v26_2);
    const s = dp.objective("s").score("#s");
    dp.public("f").build((ctx) => {
      ctx
        .while(
          Detect.block(Pos.here(), Block("#minecraft:air")),
          () => void s.remove(1),
          {
            advance: (e) => e.positioned(Pos.local(0, 0, 0.5)),
          },
        )
        .else((c) => c.say("hit"));
      ctx.say("after");
    });
    dp.report();
    expect(lines(dp, "f")).toEqual([
      "function p:zzzprivate/f/while_0",
      "say after",
    ]);
    expect(lines(dp, "zzzprivate/f/while_0")).toEqual([
      "execute if block ~ ~ ~ #minecraft:air run return run function p:zzzprivate/f/while_0/pass_0",
      "return run say hit",
    ]);
    expect(lines(dp, "zzzprivate/f/while_0/pass_0")).toEqual([
      "scoreboard players remove #s s 1",
      "execute positioned ^ ^ ^0.5 run return run function p:zzzprivate/f/while_0",
    ]);
  });

  it("runs one pass however many chains of an or() pass", () => {
    const dp = new Datapack("p", v26_2);
    const s = dp.objective("s").score("#s");
    dp.public("f").build(
      (ctx) => void ctx.while(or(s.equal(1), s.equal(2)), (c) => c.say("x")),
    );
    dp.report();
    expect(lines(dp, "zzzprivate/f/while_0")).toEqual([
      "execute if score #s s matches 1 run return run function p:zzzprivate/f/while_0/pass_0",
      "execute if score #s s matches 2 run return run function p:zzzprivate/f/while_0/pass_0",
    ]);
  });

  it("refuses versions without return run", () => {
    const dp = new Datapack("p", v1_20_1);
    const s = dp.objective("s").score("#s");
    dp.public("f").build((ctx) => void ctx.while(s.equal(1), () => {}));
    expect(() => dp.report()).toThrow(/return run/);
  });
});

import { describe, it, expect } from "vitest";
import { Datapack } from "../ir/datapack";
import { buildDatapack, createHandlerMap } from "../codegen/codegen";
import { FunctionContext } from "../frontend";
import { Block, Pos } from "../values";
import { macroArg } from "../values/macro";
import { Range } from "../ir/node";
import {
  CodegenContext,
  Dispatcher,
  withMacroParams,
} from "../ir/commandhandler";
import { IfElseNode, IfHandler, ScoreRangeNode } from "./if";
import { SetblockNode } from "./setblock";
import { FunctionNode } from "../ir/node";
import { Objective } from "../frontend";
import { Selector } from "../frontend/nodes/selector";
import { v1_20_1, v1_21_4 } from "../../versions/profiles";

const build = (
  main: (ctx: FunctionContext, dp: Datapack) => void,
  v = v1_21_4,
) => {
  const dp = new Datapack("p", v);
  dp.public("m").build((ctx) => main(ctx, dp));
  return buildDatapack(dp);
};
const lines = (main: (ctx: FunctionContext, dp: Datapack) => void) =>
  build(main).get("data/p/function/m.mcfunction")!.split("\n");

const place = (dp: Datapack) =>
  dp.macro(
    "place",
    (ctx, a: { pos: Pos; block: Block }) => ctx.setblock(a.pos, a.block),
    { public: true },
  );

describe("function macros", () => {
  it("leaves a literal $( in a plain function alone", () => {
    expect(lines((ctx) => ctx.say("costs $(5)"))).toEqual(["say costs $(5)"]);
  });

  it("prefixes a line reading an arg with $", () => {
    const files = build((_, dp) => void place(dp));
    expect(files.get("data/p/function/place.mcfunction")).toBe(
      "$setblock $(pos) $(block)",
    );
  });

  it("puts the $ at the front of a composed execute line, not mid-command", () => {
    const dp = new Datapack("p", v1_21_4);
    const ctx = new CodegenContext(dp, new Dispatcher(createHandlerMap()));
    const body = new FunctionNode("then");
    body.push(
      new SetblockNode({
        pos: macroArg("pos") as Pos,
        block: Block("minecraft:stone"),
      }),
    );
    const cond = new ScoreRangeNode("@s", new Objective("hp"), new Range(1, 1));
    const macro = { root: { macroParams: new Set(["pos"]) } };
    withMacroParams(macro, () =>
      new IfHandler().generate(new IfElseNode(cond, body), ctx),
    );
    expect(ctx.lines[0]).toBe(
      "$execute if score @s hp matches 1 run setblock $(pos) minecraft:stone",
    );
  });

  it("renders a number arg as a coordinate", () => {
    const files = build((_, dp) => {
      dp.macro(
        "ahead",
        (ctx, a: { dist: number }) =>
          ctx.setblock(Pos.local(0, 0, a.dist), Block.STONE),
        { public: true },
      );
    });
    expect(files.get("data/p/function/ahead.mcfunction")).toBe(
      "$setblock ^ ^ ^$(dist) minecraft:stone",
    );
  });

  it("passes typed values inline", () => {
    expect(
      lines((ctx, dp) =>
        ctx.invoke(place(dp), { pos: Pos(1, 2, 3), block: Block.STONE }),
      ),
    ).toEqual(['function p:place {pos:"1 2 3",block:"minecraft:stone"}']);
  });

  it("stages score args in storage, scaled ones as real values", () => {
    expect(
      lines((ctx, dp) => {
        const height = dp.macro(
          "height",
          (ctx, a: { y: number; block: Block }) =>
            ctx.setblock(Pos.rel(0, a.y, 0), a.block),
          { public: true },
        );
        const hp = new Objective("hp").score(Selector.self());
        ctx.invoke(height, { y: hp, block: Block.STONE });
        ctx.invoke(height, { y: hp.scaled(10), block: Block.STONE });
      }),
    ).toEqual([
      'data modify storage helix:macro args set value {block:"minecraft:stone"}',
      "execute store result storage helix:macro args.y int 1 run scoreboard players get @s hp",
      "function p:height with storage helix:macro args",
      'data modify storage helix:macro args set value {block:"minecraft:stone"}',
      "execute store result storage helix:macro args.y double 0.1 run scoreboard players get @s hp",
      "function p:height with storage helix:macro args",
    ]);
  });

  it("throws when an arg the body reads is missing", () => {
    expect(() =>
      lines((ctx, dp) =>
        // @ts-expect-error - block is required
        ctx.invoke(place(dp), { pos: Pos(1, 2, 3) }),
      ),
    ).toThrow("place needs args: block");
  });

  it("throws before 1.20.2, which has no macros", () => {
    expect(() =>
      build(
        (ctx, dp) =>
          ctx.invoke(place(dp), { pos: Pos(1, 2, 3), block: Block.STONE }),
        v1_20_1,
      ),
    ).toThrow("until Minecraft 1.20.2");
  });
});

describe("macro calls with NBT", () => {
  it("reads args from an entity", () => {
    expect(
      lines((ctx, dp) =>
        ctx.invoke(place(dp), ctx.entity(Selector.nearest().limit(1)).at()),
      ),
    ).toEqual(["function p:place with entity @p[limit=1]"]);
  });
});

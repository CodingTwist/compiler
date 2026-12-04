import { describe, it, expect } from "vitest";
import { ScoreTarget } from "../values/score_target";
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
import { v1_20_1, v1_21_4, v26_3 } from "../../versions/profiles";

const build = (
  main: (asCaller: FunctionContext, dp: Datapack) => void,
  version = v1_21_4,
) => {
  const dp = new Datapack("p", version);
  dp.public("m").build((asCaller) => main(asCaller, dp));
  return buildDatapack(dp);
};
const lines = (main: (asCaller: FunctionContext, dp: Datapack) => void) =>
  build(main).get("data/p/function/m.mcfunction")!.split("\n");

const place = (dp: Datapack) =>
  dp.macro(
    "place",
    (asCaller, args: { pos: Pos; block: Block }) => asCaller.setblock(args.pos, args.block),
    { public: true },
  );

describe("function macros", () => {
  it("leaves a literal $( in a plain function alone", () => {
    expect(lines((asCaller) => asCaller.say("costs $(5)"))).toEqual(["say costs $(5)"]);
  });

  it("prefixes a line reading an arg with $", () => {
    const files = build((_, dp) => void place(dp));
    expect(files.get("data/p/function/place.mcfunction")).toBe(
      "$setblock $(pos) $(block)",
    );
  });

  it("puts the $ at the front of a composed execute line, not mid-command", () => {
    const dp = new Datapack("p", v1_21_4);
    const codegen = new CodegenContext(dp, new Dispatcher(createHandlerMap()));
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
      new IfHandler().generate(new IfElseNode(cond, body), codegen),
    );
    expect(codegen.lines[0]).toBe(
      "$execute if score @s hp matches 1 run setblock $(pos) minecraft:stone",
    );
  });

  it("renders a number arg as a coordinate", () => {
    const files = build((_, dp) => {
      dp.macro(
        "ahead",
        (asCaller, args: { dist: number }) =>
          asCaller.setblock(Pos.local(0, 0, args.dist), Block.STONE),
        { public: true },
      );
    });
    expect(files.get("data/p/function/ahead.mcfunction")).toBe(
      "$setblock ^ ^ ^$(dist) minecraft:stone",
    );
  });

  it("passes typed values inline", () => {
    expect(
      lines((asCaller, dp) =>
        asCaller.invoke(place(dp), { pos: Pos(1, 2, 3), block: Block.STONE }),
      ),
    ).toEqual(['function p:place {pos:"1 2 3",block:"minecraft:stone"}']);
  });

  it("stages score args in storage, scaled ones as real values", () => {
    expect(
      lines((asCaller, dp) => {
        const height = dp.macro(
          "height",
          (asMacro, args: { y: number; block: Block }) =>
            asMacro.setblock(Pos.rel(0, args.y, 0), args.block),
          { public: true },
        );
        const hp = new Objective("hp").score(Selector.self());
        asCaller.invoke(height, { y: hp, block: Block.STONE });
        asCaller.invoke(height, { y: hp.scaled(10), block: Block.STONE });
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
      lines((asCaller, dp) =>
        // @ts-expect-error - block is required
        asCaller.invoke(place(dp), { pos: Pos(1, 2, 3) }),
      ),
    ).toThrow("place needs args: block");
  });

  it("throws before 1.20.2, which has no macros", () => {
    expect(() =>
      build(
        (asCaller, dp) =>
          asCaller.invoke(place(dp), { pos: Pos(1, 2, 3), block: Block.STONE }),
        v1_20_1,
      ),
    ).toThrow("until Minecraft 1.20.2");
  });
});

describe("macro calls with NBT", () => {
  it("reads args from an entity", () => {
    expect(
      lines((asCaller, dp) =>
        asCaller.invoke(place(dp), Selector.nearest().limit(1).data.at()),
      ),
    ).toEqual(["function p:place with entity @p[limit=1]"]);
  });
});

describe("macro args in branches", () => {
  it("refuse an arg read inside an if body, which runs without the args", () => {
    const dp = new Datapack("t", v26_3);
    const flag = dp.objective("flag").score(ScoreTarget("#on"));
    dp.macro("say", (asSay, args: { text: string }) => {
      asSay.if(flag.equal(1), (asOn) => {
        asOn.say(args.text);
        asOn.say("twice");
      });
    });
    expect(() => buildDatapack(dp)).toThrow(/macro arg is read inside a branch/);
  });
});

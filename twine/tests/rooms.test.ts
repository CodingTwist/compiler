import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { buildDatapack, type FunctionContext } from "@helix-mc/helix";
import { Module, defineModule } from "../src/core/module.decorator";
import { DatapackFactory } from "../src/core/factory";

const door = (x: number) => ({
  shape: "cuboid" as const,
  from: [x, 0, 0] as [number, number, number],
  to: [x + 1, 2, 0] as [number, number, number],
});
const hall = defineModule(
  {
    name: "hall",
    area: true,
    trigger: { kind: "entrances", zones: [door(0), door(10)], group: "where" },
  },
  {
    onEnter: (asCaller: FunctionContext) => asCaller.say("hi"),
    onTick: (asCaller: FunctionContext) => asCaller.say("tick"),
  },
);
const yard = defineModule(
  {
    name: "yard",
    area: true,
    trigger: { kind: "entrances", zones: [door(20)], group: "where" },
  },
  {},
);

@Module({ name: "root", imports: [hall, yard] })
class Root {}

const files = buildDatapack(
  DatapackFactory.create(Root as never, { name: "t" }),
);
const fn = (path: string) =>
  [...files].find(([file]) => file.endsWith(`zzzprivate/${path}.mcfunction`))?.[1] ??
  "";
const all = [...files.values()].join("\n");

describe("entrances areas", () => {
  // `hall/place` has one caller, `hall/enter`, so its lines are inlined there.
  it("numbers rooms within their group", () => {
    expect(fn("hall/enter")).toContain("scoreboard players set @s where 1");
    expect(fn("yard/place")).toContain("scoreboard players set @s where 2");
  });

  it("walking in someone not already inside runs enter, which places them and runs onEnter", () => {
    expect(fn("hall/enter_1")).toContain(
      "unless score @s where matches 1 run function t:zzzprivate/hall/enter",
    );
    expect(fn("hall/enter")).toContain("scoreboard players set @s where 1");
    expect(fn("hall/enter")).toContain("say hi");
    expect(
      [...files.keys()].some((path) => path.endsWith("zzzprivate/hall/enter_1.json")),
    ).toBe(true);
  });

  it("is on while anyone is a member", () => {
    expect(all).toContain(
      "if score #hall active matches 0 if entity @a[scores={where=1},limit=1] run function t:zzzprivate/hall/activate",
    );
    expect(fn("hall/tick")).toContain(
      "unless entity @a[scores={where=1},limit=1] run scoreboard players set #hall active 0",
    );
    expect(fn("hall/enter")).toContain(
      "if score #hall active matches 0 run function t:zzzprivate/hall/activate",
    );
  });
});

describe("entrances area names", () => {
  it("refuses a function of the module's own with a room function's name", () => {
    const clash = defineModule(
      {
        name: "den",
        area: true,
        trigger: { kind: "entrances", zones: [door(0)] },
      },
      {
        register: (dp) =>
          dp.getOrCreateFunction("enter").build((asCaller) => asCaller.say("mine")),
      },
    );
    @Module({ name: "root2", imports: [clash] })
    class Root2 {}
    expect(() => DatapackFactory.create(Root2 as never, { name: "t" })).toThrow(
      /den\/enter/,
    );
  });
});

import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { buildDatapack, Item, Selector, Slot, v26_3 } from "helix";
import type { FunctionContext } from "helix";
import { Module } from "../src/core/module.decorator";
import { DatapackFactory } from "../src/core/factory";
import { CustomItem } from "../src/item/decorator";
import type { ItemParts } from "../src/item/types";

describe("CustomItem mods and onTap", () => {
  it("registers mods named after the item, a bench, the F-tap flip, and lets bodies check mods", () => {
    @CustomItem({
      name: "wand",
      item: Item("minecraft:stick"),
      mods: {
        sockets: { core: 2 },
        mods: [{ id: "fire", socket: "core", look: "minecraft:blaze_powder", name: "Fire Core", lore: "Burns" }],
      },
      bench: { title: "Wandsmith", filler: Item("minecraft:stone"), base: 11, out: 15, strip: 24, carry: {} },
    })
    class Wand {
      onTap(ctx: FunctionContext) {
        ctx.say("tap");
      }
      onUse(ctx: FunctionContext, wand: ItemParts) {
        ctx.execute().ifItems(Selector.self(), Slot.MAINHAND, wand.fitted("fire")).run((b) => b.say("fire"));
      }
    }
    @Module({ name: "root", imports: [Wand] })
    class Root {}

    const files = buildDatapack(DatapackFactory.create(Root as never, { name: "test", env: "dev", version: v26_3 }));
    const names = [...files.keys()];
    expect(names).toContain("data/test/function/wand/give_bench.mcfunction");
    expect(names).toContain("data/test/function/wand/give_mods.mcfunction");
    expect(names.some((n) => n.endsWith("wand/flip.mcfunction"))).toBe(true);
    const all = [...files.values()].join("\n");
    expect(all).toContain("test:wand_fire");
    expect(all).toContain("unless entity @s[tag=wand.in_off]");
  });
});

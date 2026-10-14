import { describe, expect, it } from "vitest";
import { Datapack, Item, Selector, Slot, v26_3 } from "helix";
import { defineItem } from "../src/item/builder";

describe("defineItem mods and onTap", () => {
  it("registers mods named after the item, a bench, the F-tap flip, and lets bodies check mods", () => {
    const dp = new Datapack("test", v26_3);
    const wand = defineItem(Item("minecraft:stick"));
    wand
      .give()
      .mods(
        {
          sockets: { core: 2 },
          mods: [{ id: "fire", socket: "core", look: "minecraft:blaze_powder", name: "Fire Core", lore: "Burns" }],
        },
        { title: "Wandsmith", filler: Item("minecraft:stone"), base: 11, out: 15, strip: 24, carry: {} },
      )
      .onTap((ctx) => ctx.say("tap"))
      .onUse((ctx) => ctx.execute().ifItems(Selector.self(), Slot.MAINHAND, wand.fitted("fire")).run((b) => b.say("fire")));
    wand.register(dp);
    dp.report();

    const names = [...dp.files.keys()];
    expect(names).toContain("item/stick/give_bench");
    expect(names).toContain("item/stick/give_mods");
    expect(names.some((n) => n.endsWith("item/stick/flip"))).toBe(true);
    const all = [...dp.files.values()].join("\n");
    expect(all).toContain("test:stick_fire");
    expect(all).toContain("unless entity @s[tag=stick.in_off]");
  });
});

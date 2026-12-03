import { describe, expect, it } from "vitest";
import { Datapack, Item, v26_3 } from "@helix-mc/helix";
import { installKit } from "../../kit";
import { gui } from "../gui";
import { raycast } from "../raycast";
import { guiPlacer } from "../gui";
import { defineMod, defineMods, modBench, modSet } from ".";

installKit([raycast, gui]);

const spec = {
  base: Item.CROSSBOW,
  sockets: { sight: 2, barrel: 12 },
  mods: [
    {
      id: "scope",
      socket: "sight",
      look: "minecraft:spyglass",
      name: "Scope",
      lore: "Zoom",
    },
    {
      id: "split",
      socket: "barrel",
      look: "minecraft:lightning_rod",
      name: "Split Barrel",
      lore: "3 bolts",
      ghost: false,
    },
  ],
  conflicts: [["scope", "split"]],
} as const;

describe("defineMods", () => {
  it("registers an enchantment and install/remove modifiers per mod, under the prefix", () => {
    const dp = new Datapack("test", v26_3);
    const mods = defineMods(dp, { ...spec, prefix: "bow" });
    expect(mods.get("scope").enchantment.render()).toBe("test:bow_scope");
    expect(mods.get("split").install.render()).toBe("test:bow_split_install");
  });

  it("stacks the base item with mods installed, and refuses a clashing pair", () => {
    const dp = new Datapack("test", v26_3);
    const mods = defineMods(dp, { ...spec, conflicts: [] });
    dp.public("give").build((asCaller) =>
      asCaller.self.inventory.give(mods.stack("scope", "split")),
    );
    dp.report();
    expect([...dp.files.values()].join("\n")).toMatch(
      /give @s minecraft:crossbow\[.*"test:mod_scope":1.*"test:mod_split":1/,
    );
    expect(() =>
      defineMods(new Datapack("t", v26_3), spec).stack("scope", "split"),
    ).toThrow("don't fit together");
  });

  it("rejects a conflict naming a mod that doesn't exist", () => {
    const dp = new Datapack("test", v26_3);
    expect(() =>
      defineMods(dp, { ...spec, conflicts: [["scope", "nope"]] }),
    ).toThrow('No mod "nope"');
  });
});

describe("defineMod / modSet", () => {
  it("shares one mod's enchantment between two items, each with its own slot", () => {
    const dp = new Datapack("test", v26_3);
    const scope = defineMod(dp, spec.mods[0], {
      supportedItems: Item.tag("test:scoped"),
    });
    const bow = modSet({ base: Item.BOW, slots: [{ part: scope, at: 4 }] });
    const crossbow = modSet({
      base: Item.CROSSBOW,
      slots: [{ part: scope, at: 2 }],
    });
    expect(scope.enchantment.render()).toBe("test:scope");
    expect(bow.slotOf(scope)).toBe(4);
    expect(crossbow.slotOf(scope)).toBe(2);
    dp.public("give").build((asCaller) =>
      asCaller.self.inventory.give(bow.stack("scope")),
    );
    dp.report();
    expect([...dp.files.values()].join("\n")).toMatch(
      /give @s minecraft:bow\[.*"test:scope":1/,
    );
  });
});

describe("modBench", () => {
  it("hands out the same placer guiPlacer predicts", () => {
    const dp = new Datapack("test", v26_3);
    const opts = {
      title: "Bench",
      filler: Item.STONE,
      base: 11,
      out: 15,
      strip: 24,
    };
    const predicted = guiPlacer(dp, "bench", opts);
    const placer = modBench(dp, defineMods(dp, spec), opts).placer;
    dp.public("a").build((asCaller) => asCaller.self.inventory.give(predicted));
    dp.public("b").build((asCaller) => asCaller.self.inventory.give(placer));
    dp.report();
    expect(dp.files.get("a")).toBe(dp.files.get("b"));
  });

  it("clears the output and bounces the newer mod of a clashing pair", () => {
    const dp = new Datapack("test", v26_3);
    const mods = defineMods(dp, spec);
    modBench(dp, mods, {
      title: "Bench",
      filler: Item.STONE,
      base: 11,
      out: 15,
      strip: 24,
      carry: {},
    });
    dp.report();
    const all = [...dp.files.values()].join("\n");
    expect(all).toContain("The Scope and Split Barrel don't fit together");
    expect(all).toContain("minecraft:entity.villager.no");
  });

  it("tells only the bench's viewers about a clash", () => {
    const dp = new Datapack("test", v26_3);
    modBench(dp, defineMods(dp, spec), {
      title: "Bench",
      filler: Item.STONE,
      base: 11,
      out: 15,
      strip: 24,
      carry: {},
    });
    dp.report();
    const all = [...dp.files.values()].join("\n");
    expect(all).toMatch(/as @a if score @s gui\.view = #viewer gui\.view run /);
    expect(all).toMatch(/title @s actionbar .*don't fit/);
    expect(all).not.toContain("@p");
  });

  it("compares each carried editor against its own cart's marker", () => {
    const dp = new Datapack("test", v26_3);
    modBench(dp, defineMods(dp, spec), {
      title: "Bench",
      filler: Item.STONE,
      base: 11,
      out: 15,
      strip: 24,
      carry: {},
    });
    dp.report();
    const check = [...dp.files].find(([name]) => name.endsWith("/check"))![1];
    expect(check).toContain(
      "store success score #dirty gui.work on passengers run data modify entity @s data.items set from storage gui:snap",
    );
  });

  it("reads a carried editor's NBT only after a cheap sign of change", () => {
    const dp = new Datapack("test", v26_3);
    modBench(dp, defineMods(dp, spec), {
      title: "Bench",
      filler: Item.STONE,
      base: 11,
      out: 15,
      strip: 24,
      carry: {},
    });
    dp.report();
    const sync = [...dp.files].find(([name]) => name.endsWith("/sync"))![1];
    expect(sync).not.toContain("from entity");
    expect(sync).toContain(
      "store result score #now gui.seen if items entity @s container.* *",
    );
    expect(sync).toMatch(
      /if items entity @a\[tag=gui\.holder,limit=1\] player\.cursor \* run scoreboard players set #dirty gui\.work 1/,
    );
  });

  it("gives stripped mods back to the player who clicked strip", () => {
    const dp = new Datapack("test", v26_3);
    modBench(dp, defineMods(dp, spec), {
      title: "Bench",
      filler: Item.STONE,
      base: 11,
      out: 15,
      strip: 24,
    });
    dp.report();
    const all = [...dp.files.values()].join("\n");
    expect(all).toContain("give @a[tag=gui.clicker,limit=1]");
    expect(all).not.toContain("give @p");
  });
});

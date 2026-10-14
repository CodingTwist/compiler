import { describe, expect, it } from "vitest";
import { Datapack, Item, v26_3 } from "helix";
import { installKit } from "../../kit";
import { gui } from "../gui";
import { raycast } from "../raycast";
import { defineMods, modBench } from ".";

installKit([raycast, gui]);

const spec = {
  base: Item("minecraft:crossbow"),
  sockets: { sight: 2, barrel: 12 },
  mods: [
    { id: "scope", socket: "sight", look: "minecraft:spyglass", name: "Scope", lore: "Zoom" },
    { id: "split", socket: "barrel", look: "minecraft:lightning_rod", name: "Split Barrel", lore: "3 bolts", ghost: false },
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

  it("rejects a conflict naming a mod that doesn't exist", () => {
    const dp = new Datapack("test", v26_3);
    expect(() => defineMods(dp, { ...spec, conflicts: [["scope", "nope"]] })).toThrow('No mod "nope"');
  });
});

describe("modBench", () => {
  it("clears the output and bounces the newer mod of a clashing pair", () => {
    const dp = new Datapack("test", v26_3);
    const mods = defineMods(dp, spec);
    modBench(dp, mods, { title: "Bench", filler: Item("minecraft:stone"), base: 11, out: 15, strip: 24, carry: {} });
    dp.report();
    const all = [...dp.files.values()].join("\n");
    expect(all).toContain("The Scope and Split Barrel don't fit together");
    expect(all).toContain("minecraft:entity.villager.no");
  });
});

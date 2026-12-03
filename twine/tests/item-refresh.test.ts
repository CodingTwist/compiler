import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { buildDatapack, Item, text, v26_3 } from "@helix-mc/helix";
import { Module } from "../src/core/module.decorator";
import { DatapackFactory } from "../src/core/factory";
import { CustomItem } from "../src/item/decorators";

const build = (lore: string) => {
  @CustomItem({
    name: "trap",
    item: Item.STICK.lore(text(lore)).customData({ lv: 1 }),
    variants: {
      2: (i) => i.customData({ lv: 2 }).replaceLore(text(`${lore} II`)),
    },
  })
  class Trap {}
  @Module({ name: "root", imports: [Trap] })
  class Root {}
  return buildDatapack(
    DatapackFactory.create(Root as never, {
      name: "test",
      env: "dev",
      version: v26_3,
    }),
  );
};

describe("item refresh", () => {
  const files = build("old");
  const all = [...files.entries()].map(([key, text]) => `== ${key}\n${text}`).join("\n");

  it("rewrites each item's parts on stacks matched by custom_data, base before variants", () => {
    const mod = JSON.parse(
      files.get("data/test/item_modifier/twine/refresh_items.json")!,
    ).functions;
    expect(mod).toHaveLength(2);
    const [base, lv2] = mod;
    expect(base.type).toBe("minecraft:filtered");
    expect(base.item_filter.items).toBeUndefined();
    expect(base.item_filter.predicates["minecraft:custom_data"]).toContain(
      "lv:1",
    );
    expect(lv2.item_filter.predicates["minecraft:custom_data"]).toContain(
      "lv:2",
    );
    const fns = base.on_pass.map((fn: { type: string }) => fn.type);
    expect(fns).toEqual([
      "minecraft:set_item",
      "minecraft:set_components",
      "minecraft:set_custom_data",
    ]);
    expect(base.on_pass[1].components["minecraft:custom_data"]).toBeUndefined();
    expect(JSON.stringify(lv2.on_pass[1].components)).toContain("old II");
  });

  it("runs once per build for each player, over every carried slot", () => {
    expect(all).toMatch(
      /as @a unless score @s twine\.items matches -?\d+ run function test:\S*items\/refresh/,
    );
    expect(all).toContain(
      "item modify entity @s enderchest.26 test:twine/refresh_items",
    );
    expect(all).toContain(
      "item modify entity @s weapon.offhand test:twine/refresh_items",
    );
  });

  it("changes the build stamp when an item changes", () => {
    const stamp = (pack: Map<string, string>) =>
      [...pack.values()].join().match(/twine\.items matches (-?\d+)/)![1];
    expect(stamp(build("new"))).not.toBe(stamp(files));
    expect(stamp(build("old"))).toBe(stamp(files));
  });
});

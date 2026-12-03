import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { buildDatapack, Item, v26_3 } from "@helix-mc/helix";
import { Module } from "../src/core/module.decorator";
import { DatapackFactory } from "../src/core/factory";
import { CustomItem } from "../src/item/decorators";

@CustomItem({
  name: "scrap",
  look: Item.ANCIENT_DEBRIS,
  label: "Scrap",
  rarity: "rare",
  group: "Materials",
  tags: ["upgrade"],
})
class Scrap {}
@CustomItem({
  name: "trap",
  item: Item.STICK,
  group: "Traps",
  variants: { 1: (i) => i.named("Trap I"), 2: (i) => i.named("Trap II") },
})
class Trap {}
@CustomItem({ name: "filler", item: Item.STICK, menu: false })
class Filler {}
@Module({ name: "root", imports: [Scrap, Trap, Filler] })
class Root {}

describe("item menu", () => {
  const files = buildDatapack(
    DatapackFactory.create(Root as never, {
      name: "test",
      env: "dev",
      version: v26_3,
    }),
  );
  const dialog = (name: string) =>
    JSON.parse(files.get(`data/test/dialog/${name}.json`)!);

  it("opens a home page of groups, then tags", () => {
    expect(files.get("data/test/function/items.mcfunction")).toContain(
      "dialog show @s test:items",
    );
    const labels = dialog("items").actions.map(
      (action: { label: { text: string } }) => action.label.text,
    );
    expect(labels).toEqual(["Materials (1)", "Traps (2)", "#upgrade (1)"]);
  });

  it("gives each item, one button per variant, from its pages", () => {
    const [scrap] = dialog("items/materials").actions;
    expect(scrap).toMatchObject({
      label: { text: "Scrap" },
      tooltip: { text: "Rare", color: "aqua" },
    });
    expect(scrap.action).toEqual({
      type: "run_command",
      command: "function test:scrap/give",
    });
    expect(dialog("items/tag_upgrade").actions[0].action).toEqual(scrap.action);
    const trap = dialog("items/traps").actions;
    expect(trap.map((action: { label: { text: string } }) => action.label.text)).toEqual([
      "Trap I",
      "Trap II",
    ]);
    expect(trap[1].action.command).toBe("function test:trap/2/give");
    expect([...files.values()].join()).not.toContain('filler/give"');
  });
});

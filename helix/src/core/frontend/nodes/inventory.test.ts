import { describe, expect, it } from "vitest";
import { Datapack, EntityType, Item, Selector, v26_3 } from "../../../index";

describe("InventoryRef", () => {
  it("gives, checks and clears through the target's inventory", () => {
    const dp = new Datapack("t", v26_3);
    const arrow = Item.ARROW;
    dp.public("f").build((asCaller) => {
      Selector.allPlayers().inventory.give(arrow, 16);
      asCaller.if(asCaller.self.inventory.has(Item.STICK), () =>
        asCaller.self.inventory.clear(Item.STICK, 2),
      );
      asCaller.if(asCaller.self.inventory.lacks(Item.BOW), () =>
        asCaller.self.inventory.clear(),
      );
    });
    dp.report();
    const out = [...dp.files.values()].join("\n");
    expect(out).toContain("give @a minecraft:arrow 16");
    expect(out).toContain(
      "execute if items entity @s container.* minecraft:stick run clear @s minecraft:stick 2",
    );
    expect(out).toContain(
      "execute unless items entity @s container.* minecraft:bow run clear @s",
    );
    expect(arrow.getCount()).toBeUndefined();
  });

  it("refuses give and clear for selectors that can match non-players", () => {
    const dp = new Datapack("t", v26_3);
    dp.public("f").build(() => {
      expect(() => Selector.allEntities().inventory.give(Item.STICK)).toThrow(
        /only players/,
      );
      expect(() => Selector.allEntities().inventory.clear()).toThrow(
        /only players/,
      );
      expect(() => Selector.allEntities().sendMessage("hi")).toThrow(
        /only players/,
      );
      Selector.allEntities().type(EntityType.PLAYER).inventory.give(Item.STICK);
    });
    dp.report();
    expect([...dp.files.values()].join("\n")).toContain(
      "give @e[type=minecraft:player] minecraft:stick 1",
    );
  });
});

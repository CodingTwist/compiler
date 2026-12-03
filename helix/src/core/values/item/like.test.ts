import { describe, expect, it } from "vitest";
import {
  Datapack,
  Item,
  RecipeDef,
  Selector,
  Slot,
  v26_3,
} from "../../../index";
import { asItem, provideItem } from "./like";

class Ruby {}
provideItem(Ruby, () => Item.EMERALD.named("Ruby"));

describe("ItemLike", () => {
  it("lets a provided class stand in for its item in commands, checks and recipes", () => {
    const dp = new Datapack("t", v26_3);
    dp.recipe("ruby", RecipeDef.shapeless([Item.DIAMOND], Ruby, 2));
    dp.public("f").build((asCaller) => {
      Selector.self().inventory.give(Ruby, 3);
      asCaller.if(Selector.self().slot(Slot.MAINHAND).has(Ruby), () =>
        Selector.self().inventory.clear(Ruby),
      );
    });
    dp.report();
    const all = [...dp.files.values()].join("\n");
    expect(all).toMatch(/give @s minecraft:emerald\[custom_name=.*Ruby.*\] 3/);
    expect(all).toMatch(
      /if items entity @s weapon\.mainhand minecraft:emerald\[custom_name=/,
    );
    expect(all).toMatch(/clear @s minecraft:emerald\[custom_name=/);
  });

  it("throws for a class nothing provided", () => {
    class Stone {}
    expect(() => asItem(Stone)).toThrow("Stone isn't an item");
  });
});

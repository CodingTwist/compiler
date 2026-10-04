import { describe, it, expect } from "vitest";
import { Item } from "../../../values/item";
import { itemStack } from "./forms";
import { v1_21_4, v26_2 } from "../../../../versions/profiles";

describe("typed item components", () => {
  it("renders max_stack_size, damage_resistant and tooltip_display", () => {
    const book = Item.WRITTEN_BOOK.maxStackSize(96)
      .damageResistant("#is_fire")
      .hideTooltip("written_book_content");
    expect(itemStack(book, v26_2)).toBe(
      'minecraft:written_book[tooltip_display={hidden_components:["minecraft:written_book_content"]},max_stack_size=96,damage_resistant={types:"#minecraft:is_fire"}]',
    );
  });

  it("throws for hideTooltip before 1.21.5", () => {
    expect(() =>
      itemStack(Item.WRITTEN_BOOK.hideTooltip("lore"), v1_21_4),
    ).toThrow("1.21.5+");
  });

  it("renders item_name", () => {
    expect(itemStack(Item.BUNDLE.itemName("Satchel"), v26_2)).toMatch(/^minecraft:bundle\[item_name=/);
  });
});

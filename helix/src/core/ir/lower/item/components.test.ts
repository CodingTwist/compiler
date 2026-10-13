import { describe, it, expect } from "vitest";
import { Item, ItemPredicateArg } from "../../../values/item";
import { renderValue } from "../render";
import { componentsJson, itemPredicate, itemPredicateArg, itemStack } from "./forms";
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

  it("renders custom_data, container and a hidden tooltip", () => {
    const pane = Item.GRAY_STAINED_GLASS_PANE.hideTooltip().customData({ gui: 1 });
    expect(itemStack(pane, v26_2)).toBe(
      "minecraft:gray_stained_glass_pane[tooltip_display={hide_tooltip:true},custom_data={gui:1}]",
    );
    expect(itemStack(Item.BARREL.container({ 3: Item.STONE }), v26_2)).toBe(
      'minecraft:barrel[container=[{slot:3,item:{id:"minecraft:stone",count:1}}]]',
    );
    expect(componentsJson(Item.BARREL.container({ 3: Item.STONE.customData({ a: "b" }) }).s, v26_2)).toEqual({
      "minecraft:container": [
        { slot: 3, item: { id: "minecraft:stone", count: 1, components: { "minecraft:custom_data": { a: "b" } } } },
      ],
    });
  });

  it("matches charged_projectiles in predicates, so an empty list means unloaded", () => {
    expect(itemPredicate(Item("minecraft:crossbow").chargedProjectiles(), v26_2)).toEqual({
      items: "minecraft:crossbow",
      components: { "minecraft:charged_projectiles": [] },
    });
    expect(itemPredicate(Item("minecraft:crossbow").chargedProjectiles(Item("minecraft:arrow")), v26_2)).toEqual({
      items: "minecraft:crossbow",
      components: { "minecraft:charged_projectiles": [{ id: "minecraft:arrow", count: 1 }] },
    });
  });

  it("renders sub-predicates and the * wildcard as a command item predicate", () => {
    const any = Item("*").subPredicate("custom_data", { gui: { preview: 1 } });
    expect(itemPredicateArg(any, v26_2)).toBe("*[custom_data~{gui:{preview:1}}]");
    const named = Item.CROSSBOW.itemName("X").subPredicate("enchantments", [{ enchantments: "a:b" }]);
    expect(itemPredicateArg(named, v26_2)).toMatch(
      /^minecraft:crossbow\[item_name=.*,enchantments~\[\{enchantments:"a:b"\}\]\]$/,
    );
  });

  it("keeps sub-predicates where a command takes an item predicate (`clear`)", () => {
    const marked = Item.CROSSBOW.subPredicate("custom_data", { shown: 1 });
    expect(renderValue(new ItemPredicateArg(marked), v26_2)).toBe("minecraft:crossbow[custom_data~{shown:1}]");
  });
});

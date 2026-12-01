import { describe, it, expect } from "vitest";
import { Item } from "../../../values/item";
import { ItemData } from "../../../values/item-data";
import { holdingPredicateName } from "../../../values/holding";
import { Datapack } from "../../datapack";
import { itemPredicate, itemPredicateArg, itemStack } from "./forms";
import { v26_3 } from "../../../../versions/profiles";

const scrap = () =>
  Item.RECOVERY_COMPASS.itemName("Scrap")
    .customData({ smithed: { id: "map:scrap" } })
    .matchByData();

describe("customData", () => {
  it("merges into what's there", () => {
    const item = Item.STICK.customData({ a: 1 }).customData({ b: 2 });
    expect(itemStack(item, v26_3)).toBe(
      "minecraft:stick[custom_data={a:1,b:2}]",
    );
  });

  it("replaces raw SNBT", () => {
    const item = Item.STICK.customData("{a:1}").customData({ b: 2 });
    expect(itemStack(item, v26_3)).toBe("minecraft:stick[custom_data={b:2}]");
  });
});

describe("matchByData", () => {
  it("matches on the id and custom_data only", () => {
    expect(itemStack(scrap(), v26_3)).toContain("item_name=");
    expect(itemPredicateArg(scrap(), v26_3)).toBe(
      'minecraft:recovery_compass[custom_data~{smithed:{id:"map:scrap"}}]',
    );
    expect(itemPredicate(scrap(), v26_3)).toEqual({
      items: "minecraft:recovery_compass",
      predicates: { "minecraft:custom_data": '{smithed:{id:"map:scrap"}}' },
    });
  });

  it("folds in a custom_data sub-predicate", () => {
    const lv2 = ItemData<{ lv: number }>(scrap()).is({ lv: 2 });
    expect(itemPredicateArg(lv2, v26_3)).toBe(
      'minecraft:recovery_compass[custom_data~{smithed:{id:"map:scrap"},lv:2}]',
    );
  });

  it("gets its own holding predicate", () => {
    const dp = new Datapack("t", v26_3);
    expect(holdingPredicateName(scrap(), {}, dp)).not.toBe(
      holdingPredicateName(Item.RECOVERY_COMPASS, {}, dp),
    );
  });
});

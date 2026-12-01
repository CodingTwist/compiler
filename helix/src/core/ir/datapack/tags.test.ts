import { describe, expect, it } from "vitest";
import { Datapack } from "./datapack";
import { buildDatapack } from "../../codegen/codegen";
import { Block } from "../../values/block";
import { Item } from "../../values/item";
import { v26_3 } from "../../../versions/profiles";

describe("typed registry tags", () => {
  it("blockTag and itemTag write the tag and return a reference to it", () => {
    const dp = new Datapack("p", v26_3);
    const water = dp.blockTag("water", [
      Block.WATER,
      Block.tag("minecraft:ice"),
    ]);
    const loot = dp.itemTag("loot", [Item.DIAMOND], { replace: true });
    expect(water.baseId()).toBe("#p:water");
    expect(loot.baseId()).toBe("#p:loot");
    const files = buildDatapack(dp);
    expect(JSON.parse(files.get("data/p/tags/block/water.json")!)).toEqual({
      replace: false,
      values: ["minecraft:water", "#minecraft:ice"],
    });
    expect(JSON.parse(files.get("data/p/tags/item/loot.json")!).replace).toBe(
      true,
    );
  });
});

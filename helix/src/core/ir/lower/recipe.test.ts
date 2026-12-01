import { describe, it, expect } from "vitest";
import { RecipeDef } from "../../values/recipe";
import { Item } from "../../values/item";
import { recipeJson } from "./recipe";
import { v26_2 } from "../../../versions/profiles";

describe("recipeJson", () => {
  it("keeps a typed result's components and the category", () => {
    const pick = Item.WOODEN_PICKAXE.maxStackSize(1);
    const json = recipeJson(
      RecipeDef.shaped(["XXX"], { X: Item.OAK_PLANKS }, pick, 1, "equipment"),
      v26_2,
    );
    expect(json).toEqual({
      type: "minecraft:crafting_shaped",
      category: "equipment",
      pattern: ["XXX"],
      key: { X: "minecraft:oak_planks" },
      result: {
        id: "minecraft:wooden_pickaxe",
        count: 1,
        components: { "minecraft:max_stack_size": 1 },
      },
    });
  });
});

describe("namespaced data files", () => {
  it("writes a minecraft: recipe, tag and registry file outside the pack", async () => {
    const { Datapack } = await import("../datapack");
    const { buildDatapack } = await import("../../codegen/codegen");
    const dp = new Datapack("p", v26_2);
    const ref = dp.recipe(
      "minecraft:stick",
      RecipeDef.of("minecraft:crafting_special_repairitem", {}),
    );
    dp.tag("block", "minecraft:mineable/axe", {
      values: ["minecraft:stone"],
      replace: true,
    });
    dp.registryFile("dimension_type", "minecraft:overworld", { a: 1 });
    dp.registryFile("damage_type", "own", { b: 1 });
    const files = buildDatapack(dp);
    expect(ref.render()).toBe("minecraft:stick");
    expect(files.has("data/minecraft/recipe/stick.json")).toBe(true);
    expect(files.has("data/minecraft/tags/block/mineable/axe.json")).toBe(true);
    expect(files.has("data/minecraft/dimension_type/overworld.json")).toBe(
      true,
    );
    expect(files.has("data/p/damage_type/own.json")).toBe(true);
  });
});

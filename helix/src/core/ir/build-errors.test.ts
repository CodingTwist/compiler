import { describe, expect, it } from "vitest";
import { buildDatapack } from "../codegen/codegen";
import { Datapack } from "./datapack";
import { HelixBuildError } from "./build-errors";
import { v1_20_4, v26_3 } from "../../versions/profiles";
import { unsupported } from "../../versions/registry";
import { Block } from "../values/block";
import { Item } from "../values/item";
import { ItemModifier } from "../values/item-modifier";
import { LootFunction } from "../values/loot-function";
import { EntityType } from "../values/resource.generated";
import { itemPredicate } from "./lower/item/forms";
import { Selector } from "../frontend/nodes/selector";

/** The build's errors, or [] when it succeeds. */
function errorsOf(dp: Datapack) {
  try {
    buildDatapack(dp);
    return [];
  } catch (err) {
    if (!(err instanceof HelixBuildError)) throw err;
    return err.errors;
  }
}

describe("version errors", () => {
  it("says what isn't supported until when", () => {
    expect(() => unsupported("X", "1.21", { id: "1.20.4" })).toThrow(
      "X isn't supported until Minecraft 1.21 (this pack targets 1.20.4)",
    );
    expect(() => unsupported("X", undefined, { id: "1.20.4" }, "do Y")).toThrow(
      "X isn't in Minecraft 1.20.4; do Y",
    );
  });

  it("rejects ids the version's registries lack, in tags and loot functions", () => {
    const dp = new Datapack("p", v1_20_4);
    dp.entityTypeTag("hostile", [EntityType.ZOMBIE, EntityType.CREAKING]);
    dp.itemModifier(
      "swap",
      new ItemModifier().apply(LootFunction.setItem(Item.STICK)),
    );
    expect(errorsOf(dp).map((problem) => problem.message)).toEqual([
      `Loot function minecraft:set_item isn't supported until Minecraft 1.21.4 (this pack targets 1.20.4)`,
      `"minecraft:creaking" in tag entity_type/hostile isn't supported until Minecraft 1.21.4 (this pack targets 1.20.4)`,
    ]);
    const ok = new Datapack("p", v26_3);
    ok.entityTypeTag("hostile", [EntityType.CREAKING]);
    expect(errorsOf(ok)).toEqual([]);
  });

  it("collects every error in one build, each with the line behind it", () => {
    const dp = new Datapack("p", v1_20_4, undefined, {
      debug: { sources: true },
    });
    dp.public("a").build(() =>
      Selector.self().inventory.give(Item.STICK.itemName("Wand")),
    );
    dp.blockTag("soft", [Block.FIREFLY_BUSH]);
    const errors = errorsOf(dp);
    expect(errors.map((problem) => problem.message)).toEqual([
      "Item.itemName() isn't supported until Minecraft 1.20.5 (this pack targets 1.20.4)",
      `"minecraft:firefly_bush" in tag block/soft isn't supported until Minecraft 26.1.2 (this pack targets 1.20.4)`,
    ]);
    for (const problem of errors)
      expect(problem.source).toMatch(/build-errors\.test\.ts:\d+:\d+$/);
  });
});

describe("item predicates before 1.20.5", () => {
  it("lists the item, and puts a tag in `tag`", () => {
    expect(itemPredicate(Item.STICK, v1_20_4)).toEqual({
      items: ["minecraft:stick"],
    });
    expect(itemPredicate(Item.tag("minecraft:planks"), v1_20_4)).toEqual({
      tag: "minecraft:planks",
    });
    expect(itemPredicate(Item.STICK, v26_3)).toEqual({
      items: "minecraft:stick",
    });
  });
});

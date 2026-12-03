import { NbtPath } from "./nbt/path";
import { describe, it, expect } from "vitest";
import { Datapack } from "../ir/datapack";
import { buildDatapack } from "../codegen/codegen";
import { v1_21_4 } from "../../versions/profiles";
import { v1_20_4, v26_3 } from "../../versions/profiles";
import { ITEM_TAGS, Item } from "./item";
import { LootTableDef, LootPool, LootTableRef } from "./loot-table";
import { LootFunction } from "./loot-function";
import { ItemModifier, ItemModifierRef } from "./item-modifier";
import { RecipeDef, RecipeRef } from "./recipe";
import { DataComponentType, Enchantment } from "./resource.generated";
import { Id } from "./id";
import { Storage } from "./storage";
import { NbtRef } from "../frontend/nodes/nbt_ref";
import { text } from "../frontend/nodes/text";
import { renderValue } from "../ir/lower/render";

/** Build `dp` and return the parsed JSON at `path` (fails if missing). */
function emitted(dp: Datapack, path: string): any {
  const files = buildDatapack(dp);
  expect(files.has(path), `expected file ${path}`).toBe(true);
  return JSON.parse(files.get(path)!);
}

describe("loot tables", () => {
  it("emits to the singular folder on 1.21+ with auto set_count from the item", () => {
    const dp = new Datapack("testpack", v1_21_4);
    const ref = dp.lootTable(
      "chests/reward",
      new LootTableDef("chest").pool(
        new LootPool().rolls(1).item(Item.DIAMOND.count(3)),
      ),
    );
    expect(ref).toBeInstanceOf(LootTableRef);
    expect(ref.id).toBe("testpack:chests/reward");

    const json = emitted(dp, "data/testpack/loot_table/chests/reward.json");
    expect(json.type).toBe("minecraft:chest");
    const entry = json.pools[0].entries[0];
    expect(entry).toMatchObject({
      type: "minecraft:item",
      name: "minecraft:diamond",
    });
    expect(entry.functions[0]).toMatchObject({
      function: "minecraft:set_count",
      count: 3,
    });
  });

  it("writes functions as one modifier and typed roll ranges from 26.3", () => {
    const dp = new Datapack("testpack", v26_3);
    dp.lootTable(
      "x",
      new LootTableDef("chest").pool(
        new LootPool()
          .rolls({ min: 1, max: 3 })
          .item(Item.DIAMOND.count(3))
          .item(Item.STICK.count(2).named("Rod")),
      ),
    );
    const pool = emitted(dp, "data/testpack/loot_table/x.json").pools[0];
    expect(pool.rolls).toEqual({ type: "minecraft:uniform", min: 1, max: 3 });
    expect(pool.entries[0].functions).toBeUndefined();
    expect(pool.entries[0].modifier).toMatchObject({
      type: "minecraft:set_count",
      count: 3,
    });
    expect(pool.entries[1].modifier.type).toBe("minecraft:sequence");
    expect(pool.entries[1].modifier.functions).toHaveLength(2);
  });

  it("uses the plural folder on pre-1.21", () => {
    const dp = new Datapack("testpack", v1_20_4);
    dp.lootTable("x", new LootTableDef().pool(new LootPool().item(Item.STICK)));
    const files = buildDatapack(dp);
    expect(files.has("data/testpack/loot_tables/x.json")).toBe(true);
    expect(files.has("data/testpack/loot_table/x.json")).toBe(false);
  });

  it("set_components reuses the item's own components (single source)", () => {
    const dp = new Datapack("testpack", v1_21_4);
    dp.lootTable(
      "named",
      new LootTableDef().pool(
        new LootPool().item(Item.DIAMOND_SWORD.named("Excalibur")),
      ),
    );
    const json = emitted(dp, "data/testpack/loot_table/named.json");
    const fn = json.pools[0].entries[0].functions.find(
      (entry: any) => entry.function === "minecraft:set_components",
    );
    expect(fn.components["minecraft:custom_name"]).toBeTruthy();
  });

  it("throws when a name is reused with a different definition", () => {
    const dp = new Datapack("testpack", v1_21_4);
    dp.lootTable("dup", new LootTableDef());
    expect(() => dp.lootTable("dup", new LootTableDef())).toThrow(
      /already registered/,
    );
  });
});

describe("item modifiers", () => {
  it("emits a single function bare, and reuses loot-function vocabulary", () => {
    const dp = new Datapack("testpack", v1_21_4);
    const ref = dp.itemModifier(
      "sharpen",
      new ItemModifier().apply(LootFunction.setCount(2)),
    );
    expect(ref).toBeInstanceOf(ItemModifierRef);
    const json = emitted(dp, "data/testpack/item_modifier/sharpen.json");
    expect(json).toMatchObject({ function: "minecraft:set_count", count: 2 });
  });

  it("emits multiple functions as an array", () => {
    const dp = new Datapack("testpack", v1_21_4);
    dp.itemModifier(
      "chain",
      new ItemModifier()
        .apply(LootFunction.setCount(2))
        .apply(LootFunction.furnaceSmelt()),
    );
    const json = emitted(dp, "data/testpack/item_modifier/chain.json");
    expect(Array.isArray(json)).toBe(true);
    expect(json).toHaveLength(2);
  });

  it("emits set_item as the bare item id", () => {
    const dp = new Datapack("testpack", v26_3);
    dp.itemModifier(
      "swap",
      new ItemModifier().apply(LootFunction.setItem(Item.SPYGLASS)),
    );
    expect(emitted(dp, "data/testpack/item_modifier/swap.json")).toEqual({
      type: "minecraft:set_item",
      item: "minecraft:spyglass",
    });
  });

  it("rejects set_item with components, which it would drop", () => {
    expect(() => LootFunction.setItem(Item.SPYGLASS.named("x"))).toThrow(
      /setComponents/,
    );
  });

  it("keys each function by type from 26.3", () => {
    const dp = new Datapack("testpack", v26_3);
    dp.itemModifier("two", new ItemModifier().apply(LootFunction.setCount(2)));
    expect(emitted(dp, "data/testpack/item_modifier/two.json")).toEqual({
      type: "minecraft:set_count",
      count: 2,
    });
  });

  it("wraps several functions in a sequence from 26.3", () => {
    const dp = new Datapack("testpack", v26_3);
    dp.itemModifier(
      "two",
      new ItemModifier()
        .apply(LootFunction.setCount(2))
        .apply(LootFunction.setCustomData({ a: 1 })),
    );
    expect(emitted(dp, "data/testpack/item_modifier/two.json")).toEqual({
      type: "minecraft:sequence",
      functions: [
        { type: "minecraft:set_count", count: 2 },
        { type: "minecraft:set_custom_data", tag: "{a:1}" },
      ],
    });
  });

  it("writes a removed component as !id in set_components", () => {
    const dp = new Datapack("testpack", v26_3);
    const fresh = Item.STONE.set("enchantment_glint_override", true).remove(
      DataComponentType("enchantment_glint_override"),
    );
    dp.itemModifier(
      "unglint",
      new ItemModifier().apply(LootFunction.setComponents(fresh)),
    );
    expect(emitted(dp, "data/testpack/item_modifier/unglint.json")).toEqual({
      type: "minecraft:set_components",
      components: { "!minecraft:enchantment_glint_override": {} },
    });
    expect(
      renderValue(Item.STONE.remove(DataComponentType("lore")), v26_3),
    ).toBe("minecraft:stone[!minecraft:lore]");
  });

  it("emits set_enchantments and set_custom_data", () => {
    const dp = new Datapack("testpack", v1_21_4);
    dp.itemModifier(
      "mod",
      new ItemModifier()
        .apply(
          LootFunction.setEnchantments(
            [[Enchantment("testpack:scope"), 0]],
            true,
          ),
        )
        .apply(LootFunction.setCustomData({ gui: { preview: 1 } })),
    );
    expect(emitted(dp, "data/testpack/item_modifier/mod.json")).toEqual([
      {
        function: "minecraft:set_enchantments",
        enchantments: { "testpack:scope": 0 },
        add: true,
      },
      { function: "minecraft:set_custom_data", tag: "{gui:{preview:1}}" },
    ]);
  });
  it("emits copy_custom_data from storage", () => {
    const dp = new Datapack("testpack", v1_21_4);
    dp.itemModifier(
      "mag",
      new ItemModifier().apply(
        LootFunction.copyCustomData(Id("testpack:tmp"), [
          [NbtPath("it"), NbtPath("mag")],
        ]),
      ),
    );
    expect(emitted(dp, "data/testpack/item_modifier/mag.json")).toEqual({
      function: "minecraft:copy_custom_data",
      source: { type: "minecraft:storage", source: "testpack:tmp" },
      ops: [{ source: "it", target: "mag", op: "replace" }],
    });
  });
  it("emits set_lore with storage text resolved as this", () => {
    const dp = new Datapack("testpack", v1_21_4);
    const count = NbtRef.storage(new Storage("testpack:tmp"), NbtPath("n"));
    dp.itemModifier(
      "tip",
      new ItemModifier().apply(
        LootFunction.setLore(["Ammo", [text("Left: "), count]]),
      ),
    );
    expect(emitted(dp, "data/testpack/item_modifier/tip.json")).toEqual({
      function: "minecraft:set_lore",
      lore: [
        { text: "Ammo" },
        {
          text: "",
          extra: [{ text: "Left: " }, { nbt: "n", storage: "testpack:tmp" }],
        },
      ],
      mode: "replace_all",
      entity: "this",
    });
  });
});

describe("recipes", () => {
  it("shaped recipe uses the `id` result key on 1.21+", () => {
    const dp = new Datapack("testpack", v1_21_4);
    const ref = dp.recipe(
      "ruby_block",
      RecipeDef.shaped(
        ["##", "##"],
        { "#": Item.of("mypack:ruby") },
        Item.of("mypack:ruby_block"),
      ),
    );
    expect(ref).toBeInstanceOf(RecipeRef);
    const json = emitted(dp, "data/testpack/recipe/ruby_block.json");
    expect(json.type).toBe("minecraft:crafting_shaped");
    expect(json.key["#"]).toBe("mypack:ruby");
    expect(json.result).toMatchObject({ id: "mypack:ruby_block", count: 1 });
  });

  it("uses the legacy `{item}` ingredient/result shape + plural folder on pre-1.21", () => {
    const dp = new Datapack("testpack", v1_20_4);
    dp.recipe("sticks", RecipeDef.shapeless([Item.OAK_PLANKS], Item.STICK, 4));
    const json = emitted(dp, "data/testpack/recipes/sticks.json");
    expect(json.ingredients[0]).toEqual({ item: "minecraft:oak_planks" });
    expect(json.result).toMatchObject({ item: "minecraft:stick", count: 4 });
    dp.recipe(
      "planks",
      RecipeDef.shapeless([Item.tag(ITEM_TAGS.PLANKS)], Item.STICK),
    );
    expect(
      emitted(dp, "data/testpack/recipes/planks.json").ingredients[0],
    ).toEqual({ tag: "minecraft:planks" });
  });
});

describe("registry tags and raw registry files", () => {
  it("emits a registry tag, pluralizing the registry folder pre-1.21", () => {
    const modern = new Datapack("testpack", v1_21_4);
    modern.tag("block", "minable/pickaxe", { values: ["minecraft:stone"] });
    expect(
      emitted(modern, "data/testpack/tags/block/minable/pickaxe.json"),
    ).toEqual({
      replace: false,
      values: ["minecraft:stone"],
    });

    const legacy = new Datapack("testpack", v1_20_4);
    legacy.tag("block", "x", { values: ["minecraft:stone"] });
    const files = buildDatapack(legacy);
    expect(files.has("data/testpack/tags/blocks/x.json")).toBe(true);
  });

  it("appends values when the same tag is declared twice", () => {
    const dp = new Datapack("testpack", v1_21_4);
    dp.tag("item", "gems", { values: ["minecraft:diamond"] });
    dp.tag("item", "gems", { values: ["minecraft:emerald"] });
    expect(emitted(dp, "data/testpack/tags/item/gems.json").values).toEqual([
      "minecraft:diamond",
      "minecraft:emerald",
    ]);
  });

  it("writes a raw registry file verbatim at its folder", () => {
    const dp = new Datapack("testpack", v1_21_4);
    dp.registryFile("damage_type", "spikes", {
      message_id: "spikes",
      exhaustion: 0.1,
    });
    expect(emitted(dp, "data/testpack/damage_type/spikes.json")).toEqual({
      message_id: "spikes",
      exhaustion: 0.1,
    });
  });
});

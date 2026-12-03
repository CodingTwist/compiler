import { describe, expect, it } from "vitest";
import {
  v1_20_4,
  v1_21_4,
  v26_3,
  v26_4_snapshot_8,
} from "../../../../versions/profiles";
import { text } from "../../../frontend/nodes/text";
import { Item } from "../../../values/item";
import { LootFunction } from "../../../values/loot-function";
import { Predicate } from "../../../values/predicate/predicate";
import { SoundEvent } from "../../../values/sound";
import { itemPredicate, itemStack } from "../item/forms";
import { lootFunctionJson } from "../loot";
import { predicateJson } from "../predicate";

describe("LootFunction.of", () => {
  it("lowers typed arguments, text included", () => {
    expect(
      lootFunctionJson(
        LootFunction.of("set_name", {
          name: text("Boss"),
          target: "item_name",
        }),
        v26_3,
      ),
    ).toEqual({
      type: "minecraft:set_name",
      name: { text: "Boss" },
      target: "item_name",
    });
  });

  it("writes its condition as a list before 26.3 and alone from 26.3", () => {
    const lootFunction = LootFunction.of("furnace_smelt", {
      condition: Predicate.killedByPlayer(),
    });
    expect(lootFunctionJson(lootFunction, v1_21_4)).toEqual({
      function: "minecraft:furnace_smelt",
      conditions: [{ condition: "minecraft:killed_by_player" }],
    });
    expect(lootFunctionJson(lootFunction, v26_3)).toEqual({
      type: "minecraft:furnace_smelt",
      condition: { type: "minecraft:killed_by_player" },
    });
  });

  it("picks a dispatch case by its key", () => {
    const lootFunction = LootFunction.of("apply_bonus", {
      enchantment: "minecraft:fortune",
      formula: "uniform_bonus_count",
      parameters: { bonusMultiplier: 2 },
    });
    expect(lootFunctionJson(lootFunction, v1_21_4)).toMatchObject({
      formula: "uniform_bonus_count",
      parameters: { bonusMultiplier: 2 },
    });
  });

  it("lowers nested items and functions with their own lowerers", () => {
    const lootFunction = LootFunction.of("filtered", {
      itemFilter: Item.STICK,
      onPass: LootFunction.setCount(2),
    });
    expect(lootFunctionJson(lootFunction, v26_3)).toEqual({
      type: "minecraft:filtered",
      item_filter: { items: "minecraft:stick" },
      on_pass: { type: "minecraft:set_count", count: 2 },
    });
  });

  it("throws on a function or field the version doesn't have", () => {
    expect(() => lootFunctionJson(LootFunction.of("discard"), v1_21_4)).toThrow(
      /until Minecraft 1\.21\.11/,
    );
    // `mode` didn't exist before 1.20.5; leaving the dispatch key out means the plain fields.
    expect(lootFunctionJson(LootFunction.setLore(["a"]), v1_20_4)).toEqual({
      function: "minecraft:set_lore",
      entity: "this",
      lore: [{ text: "a" }],
    });
    expect(() =>
      lootFunctionJson(
        LootFunction.of("filtered", {
          itemFilter: Item.STICK,
          onPass: LootFunction.furnaceSmelt(),
        }),
        v1_20_4,
      ),
    ).toThrow(/filtered/);
  });

  it("refuses an unknown key or id", () => {
    expect(() =>
      lootFunctionJson(
        LootFunction.of("set_count", { count: 1, ad: true } as never),
        v26_3,
      ),
    ).toThrow(/has no ad/);
    expect(() => LootFunction.of("set_cont" as never)).toThrow(
      /LootFunction\.raw/,
    );
  });

  it("refuses a form the version doesn't take", () => {
    expect(() =>
      lootFunctionJson(
        LootFunction.of("set_count", { count: "minecraft:x" }),
        v1_21_4,
      ),
    ).toThrow(/isn't a form 1\.21\.4 takes/);
  });
});

describe("Predicate.of", () => {
  it("lowers a condition with the version's type key", () => {
    expect(
      predicateJson(Predicate.of("weather_check", { raining: true }), v1_21_4),
    ).toEqual({
      condition: "minecraft:weather_check",
      raining: true,
    });
    expect(
      predicateJson(Predicate.of("weather_check", { raining: true }), v26_3),
    ).toEqual({ type: "minecraft:weather_check", raining: true });
  });

  it("nests predicates", () => {
    const predicate = Predicate.of("inverted", {
      term: Predicate.of("weather_check", { thundering: true }),
    });
    expect(predicateJson(predicate, v26_3)).toEqual({
      type: "minecraft:inverted",
      term: { type: "minecraft:weather_check", thundering: true },
    });
  });
});

describe("Item.set", () => {
  const stack = (i: ReturnType<typeof Item>, version: typeof v26_3) =>
    itemStack(i, version);

  it("writes a typed component in stack and predicate form", () => {
    const i = Item.STICK.set("max_damage", 5);
    expect(stack(i, v26_3)).toBe("minecraft:stick[max_damage=5]");
    expect(itemPredicate(i, v26_3)).toEqual({
      items: "minecraft:stick",
      components: { "minecraft:max_damage": 5 },
    });
  });

  it("writes text as JSON text before 1.21.5 and as a compound from it", () => {
    const i = Item.STICK.set("item_name", text("Wand"));
    expect(stack(i, v1_21_4)).toBe(
      `minecraft:stick[item_name="{\\"text\\":\\"Wand\\"}"]`,
    );
    expect(stack(i, v26_3)).toBe('minecraft:stick[item_name={text:"Wand"}]');
  });

  it("keeps the last of a component set twice", () => {
    const i = Item.STICK.maxStackSize(1).set("max_stack_size", 16);
    expect(stack(i, v26_3)).toBe("minecraft:stick[max_stack_size=16]");
  });

  it("writes a silent sound as the empty sound, and leaves it out once that's gone", () => {
    const i = Item.SADDLE.set("equippable", {
      slot: "saddle",
      equipSound: SoundEvent.SILENT,
    });
    expect(stack(i, v26_3)).toBe(
      `minecraft:saddle[equippable={slot:"saddle",equip_sound:"minecraft:intentionally_empty"}]`,
    );
    expect(stack(i, v26_4_snapshot_8)).toBe(
      `minecraft:saddle[equippable={slot:"saddle"}]`,
    );
    expect(() =>
      stack(Item.STICK.set("break_sound", SoundEvent.SILENT), v26_4_snapshot_8),
    ).toThrow(/can't be left out/);
  });

  it("throws where the version lacks the component, or components at all", () => {
    expect(() => stack(Item.STICK.set("attack_range", {}), v1_21_4)).toThrow(
      /until Minecraft 1\.21\.11/,
    );
    expect(() => stack(Item.STICK.set("max_damage", 5), v1_20_4)).toThrow(
      /1\.20\.5/,
    );
  });
});

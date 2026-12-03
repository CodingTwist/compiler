import { describe, it, expect } from "vitest";
import { Trigger } from "../../../values/advancement";
import { Item } from "../../../values/item";
import { Block } from "../../../values/block";
import { Predicate } from "../../../values/predicate";
import { v1_20_1, v1_21_4, v26_3 } from "../../../../versions/profiles";
import { itemPredicate } from "../item/forms";
import { predicateJson } from "../predicate";
import { renderEntitySpec } from "../predicate/entity";
import { criterionJson } from ".";

describe("Trigger.of", () => {
  it("writes every condition of a trigger with no shortcut", () => {
    const json = criterionJson(
      Trigger.of("bred_animals", {
        child: { type: "minecraft:mule" },
        player: Predicate.holding(Item.WHEAT),
      }),
      v1_21_4,
    );
    expect(json.trigger).toBe("minecraft:bred_animals");
    expect(json.conditions!.child).toEqual({ type: "minecraft:mule" });
    expect((json.conditions!.player as unknown[])[0]).toMatchObject({
      condition: "minecraft:entity_properties",
    });
  });

  it("takes the id with or without minecraft:", () => {
    expect(criterionJson(Trigger.of("minecraft:tick"), v1_21_4)).toEqual({
      trigger: "minecraft:tick",
    });
    expect(criterionJson(Trigger.of("tick"), v1_21_4)).toEqual({
      trigger: "minecraft:tick",
    });
  });

  it("lowers items, bounds, bound structs, distances and effects", () => {
    const rod = Item.FISHING_ROD;
    const conditions = (trigger: Trigger) => criterionJson(trigger, v1_21_4).conditions;
    expect(conditions(Trigger.of("fishing_rod_hooked", { rod }))).toEqual({
      rod: itemPredicate(rod, v1_21_4),
    });
    expect(conditions(Trigger.of("enchanted_item", { levels: { min: 30 } }))).toEqual({
      levels: { min: 30 },
    });
    expect(conditions(Trigger.of("inventory_changed", { slots: { empty: 0 } }))).toEqual(
      { slots: { empty: 0 } },
    );
    expect(
      conditions(Trigger.of("levitation", { distance: { y: { min: 50 } } })),
    ).toEqual({ distance: { y: { min: 50 } } });
    expect(
      conditions(
        Trigger.of("effects_changed", {
          effects: [{ effect: "minecraft:speed", amplifier: 1 }],
        }),
      ),
    ).toEqual({
      effects: { "minecraft:speed": { amplifier: 1 } },
    });
    expect(
      conditions(
        Trigger.of("player_hurt_entity", {
          damage: { dealt: { min: 5 }, blocked: false },
        }),
      ),
    ).toEqual({
      damage: { dealt: { min: 5 }, blocked: false },
    });
  });

  it("renames keys per version", () => {
    const trigger = Trigger.of("player_generates_container_loot", {
      lootTables: "minecraft:chests/simple_dungeon",
    });
    expect(criterionJson(trigger, v1_21_4).conditions).toEqual({
      loot_table: "minecraft:chests/simple_dungeon",
    });
    expect(criterionJson(trigger, v26_3).conditions).toEqual({
      loot_tables: "minecraft:chests/simple_dungeon",
    });
  });

  it("takes an id list only where the version's key does", () => {
    const trigger = Trigger.of("recipe_unlocked", {
      recipes: ["minecraft:stick", "minecraft:torch"],
    });
    expect(criterionJson(trigger, v26_3).conditions).toEqual({
      recipes: ["minecraft:stick", "minecraft:torch"],
    });
    expect(() => criterionJson(trigger, v1_21_4)).toThrow(/one id/);
  });

  it("writes a potion as an id before 26.3 and a potions predicate since", () => {
    const trigger = Trigger.of("brewed_potion", { potion: "minecraft:swiftness" });
    expect(criterionJson(trigger, v1_21_4).conditions).toEqual({
      potion: "minecraft:swiftness",
    });
    expect(criterionJson(trigger, v26_3).conditions).toEqual({
      potion: { potions: "minecraft:swiftness" },
    });
  });

  it("writes a block's states beside it", () => {
    const trigger = Trigger.of("slide_down_block", { block: Block("honey_block") });
    expect(criterionJson(trigger, v26_3).conditions).toEqual({
      blocks: "minecraft:honey_block",
    });
  });

  it("throws for a trigger or condition the version lacks", () => {
    expect(() => criterionJson(Trigger.of("any_block_use"), v1_20_1)).toThrow(
      /1\.20\.5/,
    );
    expect(() =>
      criterionJson(Trigger.of("killed_by_crossbow"), v26_3),
    ).toThrow(/gone/);
  });

  it("throws for a condition the trigger doesn't have", () => {
    expect(() => Trigger.of("tick", { nope: 1 } as never)).toThrow(
      /no condition nope/,
    );
  });
});

describe("shortcuts keep their pre-generation output", () => {
  const at = { biome: "minecraft:plains" };
  it("defaultBlockUse", () => {
    expect(criterionJson(Trigger.defaultBlockUse(at), v1_21_4)).toEqual({
      trigger: "minecraft:default_block_use",
      conditions: {
        location: [predicateJson(Predicate.location(at), v1_21_4)],
      },
    });
  });

  it("entityHurtPlayer", () => {
    const spec = { type: "minecraft:zombie" };
    expect(criterionJson(Trigger.entityHurtPlayer(spec), v26_3)).toEqual({
      trigger: "minecraft:entity_hurt_player",
      conditions: { damage: { source_entity: renderEntitySpec(spec, v26_3) } },
    });
  });

  it("itemUsedOnBlock", () => {
    const stick = Item.STICK;
    expect(criterionJson(Trigger.itemUsedOnBlock(at, stick), v1_21_4)).toEqual({
      trigger: "minecraft:item_used_on_block",
      conditions: {
        location: [
          predicateJson(Predicate.location(at), v1_21_4),
          predicateJson(Predicate.matchTool(stick), v1_21_4),
        ],
      },
    });
    expect(
      criterionJson(Trigger.itemUsedOnBlock(at, stick), v26_3).conditions!
        .location,
    ).toEqual(
      predicateJson(
        Predicate.all(Predicate.location(at), Predicate.matchTool(stick)),
        v26_3,
      ),
    );
  });
});

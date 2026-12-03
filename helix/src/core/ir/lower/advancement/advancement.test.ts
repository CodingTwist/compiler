import { describe, it, expect } from "vitest";
import { itemPredicate } from "../item/forms";
import { predicateJson } from "../predicate";
import { AdvancementDef, Trigger } from "../../../values/advancement";
import { Item } from "../../../values/item";
import { Block } from "../../../values/block";
import {
  Advancement,
  Dimension,
  FunctionId,
} from "../../../values/resource.generated";
import { Predicate } from "../../../values/predicate";
import { v1_21_4, v26_3 } from "../../../../versions/profiles";
import { advancementJson, criterionJson } from ".";

describe("Trigger", () => {
  it("renders using_item with the item's predicate form", () => {
    const wand = Item.STICK.named("Frost Wand").modelData(7);
    expect(criterionJson(Trigger.usingItem(wand), v1_21_4)).toEqual({
      trigger: "minecraft:using_item",
      conditions: { item: itemPredicate(wand, v1_21_4) },
    });
  });

  it("renders player_hurt_entity gated by holding the item (reuses Predicate.holding)", () => {
    const wand = Item.STICK.named("Frost Wand");
    const json = criterionJson(Trigger.playerHurtEntity(wand), v1_21_4);
    expect(json.trigger).toBe("minecraft:player_hurt_entity");
    const player = (json.conditions as Record<string, unknown>)
      .player as Record<string, unknown>[];
    expect(player[0].condition).toBe("minecraft:entity_properties");
    expect((player[0].predicate as Record<string, unknown>).equipment).toEqual({
      mainhand: itemPredicate(wand, v1_21_4),
    });
  });

  it("renders player_hurt_entity gated by the attacked entity", () => {
    expect(
      criterionJson(
        Trigger.playerHurtEntityMatching({ type: "minecraft:interaction" }),
        v26_3,
      ),
    ).toEqual({
      trigger: "minecraft:player_hurt_entity",
      conditions: {
        entity: {
          type: "minecraft:entity_properties",
          entity: "this",
          predicate: { entity_type: "minecraft:interaction" },
        },
      },
    });
  });
});

describe("Trigger location/entity/block helpers", () => {
  it("location renders through the same shape as an entity_properties location check", () => {
    const trigger = Trigger.location({
      dimension: "minecraft:the_end",
      position: { x: { min: 1, max: 2 } },
    });
    expect(criterionJson(trigger, v1_21_4)).toEqual({
      trigger: "minecraft:location",
      conditions: {
        player: {
          location: {
            dimension: "minecraft:the_end",
            position: { x: { min: 1, max: 2 } },
          },
        },
      },
    });
  });

  it("enterBlock renders the block id", () => {
    expect(
      criterionJson(Trigger.enterBlock(Block.END_GATEWAY), v1_21_4),
    ).toEqual({
      trigger: "minecraft:enter_block",
      conditions: { block: "minecraft:end_gateway" },
    });
  });

  it("placedBlock takes a Block, and a typed Dimension in its location", () => {
    const json = criterionJson(
      Trigger.placedBlock(Block.STONE_BUTTON, {
        dimension: Dimension.THE_END,
      }),
      v1_21_4,
    );
    expect(JSON.stringify(json.conditions?.location)).toContain(
      '"block":"minecraft:stone_button"',
    );
    expect(JSON.stringify(json.conditions?.location)).toContain(
      '"dimension":"minecraft:the_end"',
    );
  });

  it("consumeItem renders the item's predicate form", () => {
    const fruit = Item.CHORUS_FRUIT;
    expect(criterionJson(Trigger.consumeItem(fruit), v1_21_4)).toEqual({
      trigger: "minecraft:consume_item",
      conditions: { item: itemPredicate(fruit, v1_21_4) },
    });
  });

  it("recipeCrafted names the recipe by version and matches ingredients", () => {
    const trap = Item.IRON_NUGGET.customData({ lv: 1 });
    expect(criterionJson(Trigger.recipeCrafted("p:up", trap), v1_21_4)).toEqual(
      {
        trigger: "minecraft:recipe_crafted",
        conditions: {
          recipe_id: "p:up",
          ingredients: [itemPredicate(trap, v1_21_4)],
        },
      },
    );
    expect(criterionJson(Trigger.recipeCrafted("p:up"), v26_3)).toEqual({
      trigger: "minecraft:recipe_crafted",
      conditions: { recipes: "p:up" },
    });
  });

  it("recipeUnlocked uses `recipes` since 26.3", () => {
    expect(criterionJson(Trigger.recipeUnlocked("p:up"), v26_3)).toEqual({
      trigger: "minecraft:recipe_unlocked",
      conditions: { recipes: "p:up" },
    });
  });

  it("shotCrossbow renders the item's predicate form", () => {
    const bow = Item.CROSSBOW;
    expect(criterionJson(Trigger.shotCrossbow(bow), v1_21_4)).toEqual({
      trigger: "minecraft:shot_crossbow",
      conditions: { item: itemPredicate(bow, v1_21_4) },
    });
  });

  it("playerKilledEntity renders the entity spec, or omits conditions entirely", () => {
    expect(
      criterionJson(
        Trigger.playerKilledEntity({ type: "minecraft:ender_dragon" }),
        v1_21_4,
      ),
    ).toEqual({
      trigger: "minecraft:player_killed_entity",
      conditions: { entity: { type: "minecraft:ender_dragon" } },
    });
    expect(criterionJson(Trigger.playerKilledEntity(), v1_21_4)).toEqual({
      trigger: "minecraft:player_killed_entity",
    });
  });

  it("placedBlock puts the block, location and item in the location conditions", () => {
    const item = Item.BARREL.customData({ gui: "bench" });
    expect(
      criterionJson(
        Trigger.placedBlock(
          Block.STONE_BUTTON,
          { dimension: "minecraft:the_end" },
          item,
        ),
        v1_21_4,
      ),
    ).toEqual({
      trigger: "minecraft:placed_block",
      conditions: {
        location: [
          Predicate.blockState("minecraft:stone_button"),
          Predicate.location({ dimension: "minecraft:the_end" }),
          Predicate.matchTool(item),
        ].map((predicate) => predicateJson(predicate, v1_21_4)),
      },
    });
  });

  it("inventoryChanged and impossible take no conditions", () => {
    expect(criterionJson(Trigger.inventoryChanged(), v1_21_4)).toEqual({
      trigger: "minecraft:inventory_changed",
    });
    expect(criterionJson(Trigger.impossible(), v1_21_4)).toEqual({
      trigger: "minecraft:impossible",
    });
  });
});

describe("Trigger on 26.3", () => {
  it("location takes one entity_properties condition keyed by type", () => {
    expect(
      criterionJson(Trigger.location({ position: { x: 1 } }), v26_3),
    ).toEqual({
      trigger: "minecraft:location",
      conditions: {
        player: {
          type: "minecraft:entity_properties",
          entity: "this",
          predicate: { location: { position: { x: 1 } } },
        },
      },
    });
  });
});

describe("AdvancementDef", () => {
  it("renders criteria + reward function", () => {
    const wand = Item.STICK.named("Frost Wand");
    const def = new AdvancementDef()
      .criterion("trigger", Trigger.usingItem(wand))
      .reward("mypack:zzz/item/stick/on_use");
    expect(advancementJson(def, v1_21_4)).toEqual({
      criteria: { trigger: criterionJson(Trigger.usingItem(wand), v1_21_4) },
      rewards: { function: "mypack:zzz/item/stick/on_use" },
    });
  });

  it("takes a typed parent and reward", () => {
    const def = new AdvancementDef()
      .criterion("t", Trigger.impossible())
      .parent(Advancement("p:root"))
      .reward(FunctionId("p:go"));
    expect(advancementJson(def, v1_21_4)).toMatchObject({
      parent: "p:root",
      rewards: { function: "p:go" },
    });
  });

  it("omits rewards when none is set", () => {
    const def = new AdvancementDef().criterion(
      "t",
      Trigger.of("minecraft:tick"),
    );
    expect(advancementJson(def, v1_21_4)).toEqual({
      criteria: { t: { trigger: "minecraft:tick" } },
    });
  });

  it("renders parent and a full display block", () => {
    const icon = Item.STONE_BRICKS;
    const def = new AdvancementDef()
      .criterion("t", Trigger.impossible())
      .parent("mypack:core/root")
      .display({
        title: { text: "Title", color: "white" },
        description: { text: "Desc", color: "dark_gray" },
        icon,
        frame: "challenge",
        hidden: true,
      });
    expect(advancementJson(def, v1_21_4)).toEqual({
      criteria: { t: { trigger: "minecraft:impossible" } },
      parent: "mypack:core/root",
      display: {
        icon: { id: "minecraft:stone_bricks" },
        title: { text: "Title", color: "white" },
        description: { text: "Desc", color: "dark_gray" },
        frame: "challenge",
        show_toast: true,
        announce_to_chat: true,
        hidden: true,
      },
    });
  });

  it("keeps the icon's components", () => {
    const icon = Item.DRAGON_EGG.maxStackSize(1);
    const def = new AdvancementDef()
      .criterion("t", Trigger.impossible())
      .display({ title: "T", description: "D", icon });
    expect(
      (advancementJson(def, v1_21_4).display as { icon: unknown }).icon,
    ).toEqual({
      id: "minecraft:dragon_egg",
      components: { "minecraft:max_stack_size": 1 },
    });
  });
});

describe("interaction and item triggers", () => {
  it("renders player_interacted_with_entity as a condition list before 26.3", () => {
    const json = criterionJson(
      Trigger.playerInteractedWithEntity({ type: "minecraft:interaction" }),
      v1_21_4,
    );
    expect(json).toEqual({
      trigger: "minecraft:player_interacted_with_entity",
      conditions: {
        entity: [
          predicateJson(
            Predicate.entity({ type: "minecraft:interaction" }, "this"),
            v1_21_4,
          ),
        ],
      },
    });
  });

  it("renders item_durability_changed with a durability", () => {
    expect(
      criterionJson(Trigger.itemDurabilityChanged(Item.IRON_HOE, 0), v1_21_4),
    ).toEqual({
      trigger: "minecraft:item_durability_changed",
      conditions: {
        item: itemPredicate(Item.IRON_HOE, v1_21_4),
        durability: 0,
      },
    });
  });

  it("renders requirements and experience", () => {
    const def = new AdvancementDef()
      .criterion("a", Trigger.impossible())
      .criterion("b", Trigger.impossible())
      .anyOf()
      .experience(100);
    expect(advancementJson(def, v1_21_4)).toEqual({
      criteria: {
        a: { trigger: "minecraft:impossible" },
        b: { trigger: "minecraft:impossible" },
      },
      requirements: [["a", "b"]],
      rewards: { experience: 100 },
    });
  });
});

describe("player and block-state triggers", () => {
  it("renders enter_block with its states as strings", () => {
    expect(
      criterionJson(
        Trigger.enterBlock(Block.SPRUCE_DOOR.state({ open: true })),
        v1_21_4,
      ),
    ).toEqual({
      trigger: "minecraft:enter_block",
      conditions: { block: "minecraft:spruce_door", state: { open: "true" } },
    });
  });

  it("renders playerMatches as a location trigger on the player", () => {
    const json = criterionJson(
      Trigger.playerMatches({
        typeSpecific: { type: "player", advancements: { "p:a": true } },
      }),
      v1_21_4,
    );
    expect(json.trigger).toBe("minecraft:location");
    expect(json.conditions).toEqual({
      player: {
        type_specific: {
          type: "minecraft:player",
          advancements: { "p:a": true },
        },
      },
    });
  });
});

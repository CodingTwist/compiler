import { describe, it, expect } from "vitest";
import {
  ConsumeEffect,
  Item,
  ItemPredicateArg,
  ItemUseAnimation,
} from "../../../values/item";
import {
  DataComponentType,
  MobEffect,
} from "../../../values/resource.generated";
import { SoundEvent } from "../../../values/sound";
import { renderValue } from "../render";
import {
  componentsJson,
  itemPredicate,
  itemPredicateArg,
  itemStack,
} from "./forms";
import {
  v1_20_4,
  v1_21_4,
  v26_2,
  v26_4_snapshot_8,
} from "../../../../versions/profiles";

describe("typed item components", () => {
  it("renders max_stack_size, damage_resistant and tooltip_display", () => {
    const book = Item.WRITTEN_BOOK.maxStackSize(96)
      .damageResistant("#is_fire")
      .hideTooltip("written_book_content");
    expect(itemStack(book, v26_2)).toBe(
      'minecraft:written_book[tooltip_display={hidden_components:["minecraft:written_book_content"]},max_stack_size=96,damage_resistant={types:"#minecraft:is_fire"}]',
    );
  });

  it("writes a set() UUID as an int array in the stack and a plain list in JSON", () => {
    const head = Item.PLAYER_HEAD.set("profile", { id: [1, 2, 3, 4] });
    expect(itemStack(head, v26_2)).toBe(
      "minecraft:player_head[profile={id:[I;1,2,3,4]}]",
    );
    expect(JSON.stringify(componentsJson(head.state, v26_2))).toBe(
      '{"minecraft:profile":{"id":[1,2,3,4]}}',
    );
  });

  it("replaces a component set twice", () => {
    expect(
      itemStack(Item.STONE.customData({ lv: 1 }).customData({ lv: 2 }), v26_2),
    ).toBe("minecraft:stone[custom_data={lv:2}]");
  });

  it("throws for hideTooltip before 1.21.5", () => {
    expect(() =>
      itemStack(Item.WRITTEN_BOOK.hideTooltip("lore"), v1_21_4),
    ).toThrow("until Minecraft 1.21.5");
  });

  it("renders consumable with floats in the stack and plain numbers in predicates", () => {
    const wand = Item.STICK.consumable({
      consumeSeconds: 1e6,
      animation: ItemUseAnimation.NONE,
      hasConsumeParticles: false,
      onConsumeEffects: [
        ConsumeEffect.applyEffects(
          [{ id: MobEffect.SPEED, duration: 20 }],
          0.5,
        ),
        ConsumeEffect.playSound({
          id: SoundEvent.ENTITY_PLAYER_BURP,
          range: 8,
        }),
      ],
    });
    expect(itemStack(wand, v26_2)).toBe(
      'minecraft:stick[consumable={consume_seconds:1000000.0f,animation:"none",has_consume_particles:false,on_consume_effects:[{type:"minecraft:apply_effects",effects:[{id:"minecraft:speed",duration:20}],probability:0.5f},{type:"minecraft:play_sound",sound:{sound_id:"minecraft:entity.player.burp",range:8.0f}}]}]',
    );
    expect(componentsJson(wand.state, v26_2)["minecraft:consumable"]).toMatchObject(
      { consume_seconds: 1e6, animation: "none" },
    );
  });

  it("writes the trident animation as spear before 1.21.11, and throws before 1.21.2", () => {
    expect(
      itemStack(
        Item.STICK.consumable({ animation: ItemUseAnimation.TRIDENT }),
        v1_21_4,
      ),
    ).toBe('minecraft:stick[consumable={animation:"spear"}]');
    expect(() => itemStack(Item.STICK.consumable({}), v1_20_4)).toThrow(
      "until Minecraft 1.21.2",
    );
  });

  it("writes a silent consume sound as the empty sound, and leaves it out from 26.4", () => {
    const wand = Item.STICK.consumable({
      sound: SoundEvent.INTENTIONALLY_EMPTY,
    });
    expect(itemStack(wand, v26_2)).toBe(
      'minecraft:stick[consumable={sound:"minecraft:intentionally_empty"}]',
    );
    expect(itemStack(wand, v26_4_snapshot_8)).toBe(
      "minecraft:stick[consumable={}]",
    );
    expect(() =>
      itemStack(
        Item.STICK.consumable({
          onConsumeEffects: [ConsumeEffect.playSound(SoundEvent.SILENT)],
        }),
        v26_4_snapshot_8,
      ),
    ).toThrow(/needs a sound/);
  });

  it("renders item_name", () => {
    expect(itemStack(Item.BUNDLE.itemName("Satchel"), v26_2)).toMatch(
      /^minecraft:bundle\[item_name=/,
    );
  });

  it("renders custom_data, container and a hidden tooltip", () => {
    const pane = Item.GRAY_STAINED_GLASS_PANE.hideTooltip().customData({
      gui: 1,
    });
    expect(itemStack(pane, v26_2)).toBe(
      "minecraft:gray_stained_glass_pane[tooltip_display={hide_tooltip:true},custom_data={gui:1}]",
    );
    expect(itemStack(Item.BARREL.container({ 3: Item.STONE }), v26_2)).toBe(
      'minecraft:barrel[container=[{slot:3,item:{id:"minecraft:stone",count:1}}]]',
    );
    expect(
      componentsJson(
        Item.BARREL.container({ 3: Item.STONE.customData({ a: "b" }) }).state,
        v26_2,
      ),
    ).toEqual({
      "minecraft:container": [
        {
          slot: 3,
          item: {
            id: "minecraft:stone",
            count: 1,
            components: { "minecraft:custom_data": '{a:"b"}' },
          },
        },
      ],
    });
    // As SNBT, so a number keeps its type: JSON's `2` would read as `2b` and not match.
    expect(componentsJson(Item.STONE.customData({ lv: 2 }).state, v26_2)).toEqual({
      "minecraft:custom_data": "{lv:2}",
    });
  });

  it("matches charged_projectiles in predicates, so an empty list means unloaded", () => {
    expect(itemPredicate(Item.CROSSBOW.chargedProjectiles(), v26_2)).toEqual({
      items: "minecraft:crossbow",
      components: { "minecraft:charged_projectiles": [] },
    });
    expect(
      itemPredicate(Item.CROSSBOW.chargedProjectiles(Item.ARROW), v26_2),
    ).toEqual({
      items: "minecraft:crossbow",
      components: {
        "minecraft:charged_projectiles": [{ id: "minecraft:arrow", count: 1 }],
      },
    });
  });

  it("renders sub-predicates and the * wildcard as a command item predicate", () => {
    const any = Item.ANY.subPredicate("custom_data", { gui: { preview: 1 } });
    expect(itemPredicateArg(any, v26_2)).toBe(
      "*[custom_data~{gui:{preview:1}}]",
    );
    const named = Item.CROSSBOW.itemName("X").subPredicate("enchantments", [
      { enchantments: "a:b" },
    ]);
    expect(itemPredicateArg(named, v26_2)).toMatch(
      /^minecraft:crossbow\[item_name=.*,enchantments~\[\{enchantments:"a:b"\}\]\]$/,
    );
  });

  it("tests that a component is present in a command predicate only", () => {
    const loaded = Item.ANY.hasComponent(DataComponentType.CHARGED_PROJECTILES);
    expect(itemPredicateArg(loaded, v26_2)).toBe("*[charged_projectiles]");
    expect(() => itemPredicate(loaded, v26_2)).toThrow(/present/);
  });

  it("keeps sub-predicates where a command takes an item predicate (`clear`)", () => {
    const marked = Item.CROSSBOW.subPredicate("custom_data", { shown: 1 });
    expect(renderValue(new ItemPredicateArg(marked), v26_2)).toBe(
      "minecraft:crossbow[custom_data~{shown:1}]",
    );
  });
});

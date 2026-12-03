import { NbtPath } from "./nbt/path";
import { Path } from "./paths";
import { describe, it, expect } from "vitest";
import { renderValue } from "../ir/lower/render";
import { v26_3 } from "../../versions/profiles";
import { Item, ItemPredicateArg } from "./item";
import { ItemData } from "./item-data";
import { ItemModel } from "./item-model";
import { Byte } from "./nbt";
import { Slot } from "./enums";
import { Enchantment, MobEffect } from "./resource.generated";

const Bow = ItemData<{
  pick?: number;
  mag?: { Slot: ReturnType<typeof Byte>; count: number }[];
}>(Item.CROSSBOW);

describe("NbtPath", () => {
  it("filters a list, takes every element, and quotes keys that need it", () => {
    expect(
      NbtPath("mag")
        .where({ Slot: Byte(6) })
        .child("count")
        .render(),
    ).toBe("mag[{Slot:6b}].count");
    expect(NbtPath("Items").all().render()).toBe("Items[]");
    expect(NbtPath("components").child("minecraft:custom_data").render()).toBe(
      'components."minecraft:custom_data"',
    );
  });

  it("finds a player's held item by slot", () => {
    expect(Path.Player.held(Slot.MAINHAND).render()).toBe("SelectedItem");
    expect(Path.Player.held(Slot.OFFHAND).render()).toBe("equipment.offhand");
  });
});

describe("ItemData", () => {
  it("matches, paths and models its custom_data", () => {
    expect(
      renderValue(
        new ItemPredicateArg(Bow.is({ mag: [{ Slot: Byte(6) }] })),
        v26_3,
      ),
    ).toBe("minecraft:crossbow[custom_data~{mag:[{Slot:6b}]}]");
    expect(Bow.on(Path.Player.held(Slot.OFFHAND), "mag").render()).toBe(
      'equipment.offhand.components."minecraft:custom_data".mag',
    );
    expect(Bow.key("pick").render()).toBe("pick");
    expect(
      Bow.model({ pick: 1 }, ItemModel.model("ns:a")).toJson(),
    ).toMatchObject({
      property: "minecraft:component",
      predicate: "minecraft:custom_data",
      value: "{pick:1}",
    });
  });

  it("switchModel checks each value but the first, which is the fallback", () => {
    const json = Bow.switchModel("pick", [0, 1, 2], (pick) =>
      ItemModel.model(`ns:${pick}`),
    ).toJson() as Record<string, any>;
    expect(json.value).toBe("{pick:1}");
    expect(json.on_false.value).toBe("{pick:2}");
    expect(json.on_false.on_false.model).toBe("ns:0");
  });

  it("leaves its base item alone", () => {
    Bow.is({ pick: 1 });
    expect(renderValue(new ItemPredicateArg(Bow.item), v26_3)).toBe(
      "minecraft:crossbow",
    );
  });
});

describe("item sugar", () => {
  it("hasEnchantment and potionContents", () => {
    expect(
      renderValue(
        new ItemPredicateArg(
          Item.CROSSBOW.hasEnchantment(Enchantment("ns:scope")),
        ),
        v26_3,
      ),
    ).toBe('minecraft:crossbow[enchantments~[{enchantments:"ns:scope"}]]');
    const arrow = Item.TIPPED_ARROW.potionContents({
      color: 1,
      effects: [{ id: MobEffect.SLOWNESS, duration: 60 }],
    });
    expect(renderValue(arrow, v26_3)).toBe(
      'minecraft:tipped_arrow[potion_contents={custom_color:1,custom_effects:[{id:"minecraft:slowness",duration:60}]}]',
    );
  });
});

import { describe, it, expect } from "vitest";
import { renderValue } from "../render";
import { itemStackNbt } from "./forms";
import { Item } from "../../../values/item";
import { Nbt } from "../../../values/nbt";
import { EntityType } from "../../../values/resource.generated";
import { v26_1_2 } from "../../../../versions/profiles";
import { v1_20_1 } from "../../../../versions/profiles";

describe("ItemValue.toStackNbt", () => {
  it("renders the modern count/components stack compound", () => {
    const door = Item.SPRUCE_DOOR.named("???");
    expect(itemStackNbt(door, v26_1_2)).toBe(
      '{id:"minecraft:spruce_door",count:1,components:{"minecraft:custom_name":{"text":"???"}}}',
    );
  });

  it("falls back to Count/tag before data components", () => {
    const door = Item.SPRUCE_DOOR.named("???");
    expect(itemStackNbt(door, v1_20_1)).toBe(
      '{id:"minecraft:spruce_door",Count:1b,tag:{display:{Name:\'{"text":"???"}\'}}}',
    );
  });

  it("carries the item's own count", () => {
    expect(itemStackNbt(Item.STONE.count(16), v26_1_2)).toBe(
      '{id:"minecraft:stone",count:16}',
    );
  });

  it("keeps only the id and custom_data of a matchByData item when matching", () => {
    const dart = Item.SNOWBALL.named("Dart")
      .lore("Thrown")
      .customData({ id: "dart" })
      .matchByData();
    expect(renderValue(dart.stackNbt({ match: true }), v26_1_2)).toBe(
      '{id:"minecraft:snowball",components:{"minecraft:custom_data":{id:"dart"}}}',
    );
  });

  it("embeds in a surrounding Nbt compound", () => {
    const frame = Nbt({
      Invulnerable: true,
      Item: Item.SPRUCE_DOOR.named("???").stackNbt(),
    });
    expect(renderValue(frame, v26_1_2)).toBe(
      '{Invulnerable:true,Item:{id:"minecraft:spruce_door",count:1,' +
        'components:{"minecraft:custom_name":{"text":"???"}}}}',
    );
  });
});

describe("embedded CommandValues in SNBT", () => {
  it("quotes an id, which SNBT would not accept bare", () => {
    expect(renderValue(Nbt({ id: EntityType.ENDERMAN }), v26_1_2)).toBe(
      '{id:"minecraft:enderman"}',
    );
  });

  it("leaves a compound or list rendering alone", () => {
    expect(renderValue(Nbt({ Item: Item.STONE.stackNbt() }), v26_1_2)).toBe(
      '{Item:{id:"minecraft:stone",count:1}}',
    );
  });
});

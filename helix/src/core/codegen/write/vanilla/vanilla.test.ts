import { describe, expect, it } from "vitest";
import { decodePng, encodePng, itemIcon, type Jar } from ".";

const jar = (files: Record<string, unknown>): Jar => ({
  read: (file) => (file in files ? Buffer.from(JSON.stringify(files[file])) : undefined),
});

describe("vanilla textures", () => {
  it("round-trips RGBA through a PNG", () => {
    const img = {
      width: 2,
      height: 2,
      data: new Uint8Array([
        255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 0, 9, 9, 9, 9,
      ]),
    };
    expect(decodePng(encodePng(img))).toEqual(img);
  });

  it("finds an item's gui icon up the model chain, and rejects block models", () => {
    const files = {
      "assets/minecraft/items/spyglass.json": {
        model: {
          type: "minecraft:select",
          property: "minecraft:display_context",
          cases: [
            {
              when: ["gui", "ground"],
              model: {
                type: "minecraft:model",
                model: "minecraft:item/spyglass",
              },
            },
          ],
          fallback: {
            type: "minecraft:model",
            model: "minecraft:item/spyglass_in_hand",
          },
        },
      },
      "assets/minecraft/models/item/spyglass.json": {
        parent: "item/generated",
        textures: { layer0: "item/spyglass" },
      },
      "assets/minecraft/items/lightning_rod.json": {
        model: {
          type: "minecraft:model",
          model: "minecraft:block/lightning_rod",
        },
      },
      "assets/minecraft/models/block/lightning_rod.json": {
        parent: "block/template_lightning_rod",
      },
    };
    expect(itemIcon(jar(files), "minecraft:spyglass")).toBe(
      "minecraft:item/spyglass",
    );
    expect(() => itemIcon(jar(files), "minecraft:lightning_rod")).toThrow(
      "no flat icon",
    );
    expect(() => itemIcon(jar(files), "minecraft:nope")).toThrow(
      'no item "minecraft:nope"',
    );
  });
});

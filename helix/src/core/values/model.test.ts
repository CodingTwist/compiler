import { describe, it, expect } from "vitest";
import { renderValue } from "../ir/lower/render";
import { modelJson } from "../ir/lower/model";
import { Datapack } from "../ir/datapack";
import { buildResourcePack } from "../codegen/resource-pack";
import { buildPackMcmeta } from "../codegen/mcmeta";
import { v26_2, v26_3 } from "../../versions/profiles";
import { v1_21_4 } from "../../versions/profiles";
import { v1_20_4 } from "../../versions/profiles";
import { Item } from "./item";
import { DisplayContext, Model, ModelRef } from "./model";
import { BlockState } from "./block-state";
import { ItemModel } from "./item-model";
import { Texture } from "./texture";

/** Build the resource pack and return the parsed JSON at `path` (fails if missing). */
function emitted(dp: Datapack, path: string): any {
  const files = buildResourcePack(dp);
  expect(files.has(path), `expected file ${path}`).toBe(true);
  return JSON.parse(files.get(path)!);
}

describe("Model builder", () => {
  it("display sets one context's transform", () => {
    expect(
      new Model()
        .parent("item/crossbow")
        .display(DisplayContext.HEAD, {
          rotation: [-90, 0, 45],
          scale: [1, 1, 1],
        })
        .toJson(),
    ).toEqual({
      parent: "minecraft:item/crossbow",
      display: { head: { rotation: [-90, 0, 45], scale: [1, 1, 1] } },
    });
  });

  it("Model.item renders a flat generated sprite", () => {
    expect(
      Model.item(new Texture("minecraft:item/carrot_on_a_stick")).toJson(),
    ).toEqual({
      parent: "minecraft:item/generated",
      textures: { layer0: "minecraft:item/carrot_on_a_stick" },
    });
  });

  it("parent/texture normalize ids; bare texture gets minecraft:", () => {
    expect(
      new Model()
        .parent("block/cube_all")
        .texture("all", new Texture("block/stone"))
        .toJson(),
    ).toEqual({
      parent: "minecraft:block/cube_all",
      textures: { all: "minecraft:block/stone" },
    });
  });

  it("raw JSON wins over typed fields", () => {
    const json = { parent: "custom:thing", elements: [] };
    expect(new Model().parent("x").raw(json).toJson()).toBe(json);
  });
});

describe("dp.model registration + resource-pack codegen", () => {
  it("emits the model file and the 1.21.4+ item definition, returns a ModelRef", () => {
    const dp = new Datapack("testpack", v26_2);
    const ref = dp.model(
      "web",
      Model.item(new Texture("minecraft:item/carrot_on_a_stick")),
    );
    expect(ref).toBeInstanceOf(ModelRef);
    expect(ref.id).toBe("testpack:web");

    expect(emitted(dp, "assets/testpack/models/item/web.json")).toEqual({
      parent: "minecraft:item/generated",
      textures: { layer0: "minecraft:item/carrot_on_a_stick" },
    });
    expect(emitted(dp, "assets/testpack/items/web.json")).toEqual({
      model: { type: "minecraft:model", model: "testpack:item/web" },
    });
  });

  it("a dp.model ref works as a parent and in ItemModel.model, naming the model file", () => {
    const dp = new Datapack("testpack", v26_2);
    const base = dp.model(
      "base",
      Model.item(new Texture("minecraft:item/stick")),
    );
    expect(new Model().parent(base).toJson()).toEqual({
      parent: "testpack:item/base",
    });
    expect(ItemModel.model(base).toJson()).toEqual({
      type: "minecraft:model",
      model: "testpack:item/base",
    });
  });

  it("omits the item definition on versions predating it (pre-1.21.4)", () => {
    const dp = new Datapack("testpack", v1_20_4);
    dp.model(
      "web",
      Model.item(new Texture("minecraft:item/carrot_on_a_stick")),
    );
    const files = buildResourcePack(dp);
    expect(files.has("assets/testpack/models/item/web.json")).toBe(true);
    expect(files.has("assets/testpack/items/web.json")).toBe(false);
  });

  it("resourceFile writes verbatim under assets/", () => {
    const dp = new Datapack("testpack", v26_2);
    dp.resourceFile("blockstates", "foo", { variants: {} });
    expect(emitted(dp, "assets/testpack/blockstates/foo.json")).toEqual({
      variants: {},
    });
  });

  it("resourceFile and vanillaTexture take a namespaced name", () => {
    const dp = new Datapack("testpack", v26_2);
    dp.resourceFile("atlases", "minecraft:blocks", { sources: [] });
    expect(emitted(dp, "assets/minecraft/atlases/blocks.json")).toEqual({
      sources: [],
    });
    expect(
      dp
        .vanillaTexture(
          "minecraft:entity/minecart/minecart",
          { texture: "minecraft:entity/minecart/minecart" },
          { opacity: 0 },
        )
        .render(),
    ).toBe("minecraft:entity/minecart/minecart");
    expect(
      dp
        .vanillaTexture("block/minecart", {
          texture: "minecraft:entity/minecart/minecart",
        })
        .render(),
    ).toBe("testpack:block/minecart");
  });

  it("the resource pack.mcmeta uses the RESOURCE format, not the data one", () => {
    const dp = new Datapack("testpack", v26_2);
    const mcmeta = buildPackMcmeta(dp, dp.version.resourcePack).pack as any;
    const dataMcmeta = buildPackMcmeta(dp).pack as any;
    // 26.2: data 107 / resource 88 - they must differ.
    expect(mcmeta.min_format).not.toEqual(dataMcmeta.min_format);
    expect(mcmeta.min_format).toEqual([
      v26_2.resourcePack.kind === "range" ? v26_2.resourcePack.min[0] : 0,
      0,
    ]);
  });
});

describe("block models + blockstates", () => {
  it("Model.cubeAll builds a full-cube block model", () => {
    expect(
      Model.cubeAll(new Texture("modules_demo:block/glow")).toJson(),
    ).toEqual({
      parent: "minecraft:block/cube_all",
      textures: { all: "modules_demo:block/glow" },
    });
  });

  it("dp.blockModel emits under models/block and returns a block: ref", () => {
    const dp = new Datapack("testpack", v26_2);
    const ref = dp.blockModel(
      "glow",
      Model.cubeAll(new Texture("testpack:block/glow")),
    );
    expect(ref.id).toBe("testpack:block/glow");
    expect(emitted(dp, "assets/testpack/models/block/glow.json")).toEqual({
      parent: "minecraft:block/cube_all",
      textures: { all: "testpack:block/glow" },
    });
  });

  it("BlockState.variants renders variant models (ModelRef + string)", () => {
    const dp = new Datapack("testpack", v26_2);
    const glow = dp.blockModel(
      "glow",
      Model.cubeAll(new Texture("testpack:block/glow")),
    );
    // Blockstate id defaults to the minecraft namespace (it overrides a real block).
    dp.blockState(
      "note_block",
      BlockState.variants({ "note=0": { model: glow, y: 90 } }).variant(
        "note=1",
        {
          model: "testpack:block/glow",
        },
      ),
    );
    expect(emitted(dp, "assets/minecraft/blockstates/note_block.json")).toEqual(
      {
        variants: {
          "note=0": { model: "testpack:block/glow", y: 90 },
          "note=1": { model: "testpack:block/glow" },
        },
      },
    );
  });

  it("itemOverride writes under the item's own namespace", () => {
    const dp = new Datapack("testpack", v26_2);
    dp.itemOverride("crossbow", ItemModel.model("testpack:item/x"));
    expect(emitted(dp, "assets/minecraft/items/crossbow.json")).toEqual({
      model: { type: "minecraft:model", model: "testpack:item/x" },
    });
  });

  it("BlockState.part produces a multipart file", () => {
    const dp = new Datapack("testpack", v26_2);
    dp.blockState(
      "mycorp:wire",
      new BlockState().part({ apply: { model: "mycorp:block/wire" } }),
    );
    expect(emitted(dp, "assets/mycorp/blockstates/wire.json")).toEqual({
      multipart: [{ apply: { model: "mycorp:block/wire" } }],
    });
  });
});

describe("Item.model version-aware lowering", () => {
  it("renders the item_model component on 1.21.4+", () => {
    const ref = new ModelRef("testpack:web");
    expect(renderValue(Item.CARROT_ON_A_STICK.model(ref), v1_21_4)).toBe(
      'minecraft:carrot_on_a_stick[item_model="testpack:web"]',
    );
    expect(
      renderValue(Item.CARROT_ON_A_STICK.model("testpack:web"), v26_2),
    ).toContain('item_model="testpack:web"');
  });

  it("falls back to custom_model_data NBT on pre-components versions when a legacy number is given", () => {
    const ref = new ModelRef("testpack:web", 470030);
    expect(renderValue(Item.CARROT_ON_A_STICK.model(ref), v1_20_4)).toBe(
      "minecraft:carrot_on_a_stick{CustomModelData:470030}",
    );
  });

  it("throws on a legacy version when the handle carries no fallback number", () => {
    const ref = new ModelRef("testpack:web");
    expect(() =>
      renderValue(Item.CARROT_ON_A_STICK.model(ref), v1_20_4),
    ).toThrow(
      /item_model component\) isn't supported until Minecraft 1\.21\.4/,
    );
  });
});

describe("Model elements", () => {
  const face = { texture: "#all" };
  const tilted = new Model()
    .texture("all", new Texture("block/stone"))
    .element({
      from: [0, 0, 0],
      to: [16, 1, 16],
      faces: { up: face, down: face },
      rotation: { origin: [8, 0, 8], y: 22.5 },
      lightEmission: 4,
    });

  it("renders elements, multi-axis rotation on 26.x", () => {
    expect(modelJson(tilted, v26_2).elements).toEqual([
      {
        from: [0, 0, 0],
        to: [16, 1, 16],
        faces: { up: face, down: face },
        rotation: { origin: [8, 0, 8], y: 22.5 },
        light_emission: 4,
      },
    ]);
  });

  it("uses the single-axis rotation form before 1.21.11", () => {
    expect((modelJson(tilted, v1_21_4).elements as any)[0].rotation).toEqual({
      origin: [8, 0, 8],
      axis: "y",
      angle: 22.5,
    });
    const twoAxes = new Model().element({
      from: [0, 0, 0],
      to: [1, 1, 1],
      faces: {},
      rotation: { origin: [0, 0, 0], x: 10, y: 10 },
    });
    expect(() => modelJson(twoAxes, v1_21_4)).toThrow(/exactly one axis/);
  });

  it("gates shade and shadeDirection on 26.3", () => {
    const shaded = new Model().element({
      from: [0, 0, 0],
      to: [1, 1, 1],
      faces: {},
      shade: false,
    });
    expect((modelJson(shaded, v26_2).elements as any)[0].shade).toBe(false);
    expect(() => modelJson(shaded, v26_3)).toThrow(/shade is before 26.3 only/);
    const facing = new Model().element({
      from: [0, 0, 0],
      to: [1, 1, 1],
      faces: {},
      shadeDirection: "up",
    });
    expect(
      (modelJson(facing, v26_3).elements as any)[0].shade_direction_override,
    ).toBe("up");
    expect(() => modelJson(facing, v26_2)).toThrow(/26.3\+/);
  });

  it("emits elements through the resource pack", () => {
    const dp = new Datapack("testpack", v26_2);
    dp.model("slab", tilted);
    expect(
      emitted(dp, "assets/testpack/models/item/slab.json").elements,
    ).toHaveLength(1);
  });
});

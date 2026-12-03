// `Datapack` layer: resource pack registries (models, item definitions, block states, assets).
// Written by writeResourcePack, not writeDatapack; a resource pack is a separate pack.
import { Model, ModelRef } from "../../values/model";
import { ItemModel } from "../../values/item-model";
import { BlockState } from "../../values/block-state";
import { PostEffect } from "../../values/post-effect";
import { Texture } from "../../values/texture";
import { normalizeId } from "../../../versions/registry";
import { DatapackData, splitDefName } from "./data";

/** A registered item definition (`assets/<ns>/items/<name>.json`). */
export interface ItemDefinition {
  /** The client item-model union selecting how the stack renders. */
  model: ItemModel;
  /** Optional top-level item-definition flags (default vanilla behaviour when omitted). */
  options?: { handAnimationOnSwap?: boolean; oversizedInGui?: boolean };
}

/** Render an {@link ItemDefinition} to its `assets/<ns>/items/<name>.json` JSON. */
export function serializeItemDef(def: ItemDefinition): Record<string, unknown> {
  const options = def.options;
  return {
    model: def.model.toJson(),
    ...(options?.handAnimationOnSwap !== undefined
      ? { hand_animation_on_swap: options.handAnimationOnSwap }
      : {}),
    ...(options?.oversizedInGui !== undefined
      ? { oversized_in_gui: options.oversizedInGui }
      : {}),
  };
}

/** A texture copied from the vanilla client jar into the pack; see `dp.vanillaTexture`. */
export interface VanillaTexture {
  /** An item, drawn as its flat inventory icon, or a texture id like `minecraft:item/arrow`. */
  readonly from: { item: string } | { texture: string };
  /** Multiplies every pixel's alpha, 0-1. */
  readonly opacity: number;
  /**
   * Gives the last column an invisible pixel, so a font glyph made from it advances its full
   * width: fonts measure a glyph up to its last non-transparent column.
   */
  readonly fullWidth?: boolean;
}

export class DatapackAssets extends DatapackData {
  // Resource pack models by name; raw assets by `<folder>/<name>`; copied asset dirs.
  private models = new Map<string, Model>();
  // Item definitions by name: flat ones from `dp.model`, full ones from
  // `dp.itemDefinition`.
  private itemDefinitions = new Map<string, ItemDefinition>();
  // Block models by name; block states by the block id they override.
  private blockModels = new Map<string, Model>();
  private blockStates = new Map<string, BlockState>();
  // Item definitions by the vanilla item id they override.
  private itemOverrides = new Map<string, ItemModel>();
  private resourceFiles = new Map<string, unknown>();
  private assetDirs: string[] = [];
  private vanillaTextures = new Map<string, VanillaTexture>();
  private postEffects = new Set<string>();
  private textures = new Set<string>();

  /**
   * Registers a {@link Model} and (1.21.4+) its item definition, returning a ref for
   * `Item.X.model(ref)`.
   * `legacyModelData` also supports versions before `item_model`. A different model under
   * the same name throws.
   */
  model(name: string, def: Model, legacyModelData?: number): ModelRef {
    this.registerDef(this.models, "Model", name, def);
    // Register through `itemDefinition` so codegen has one source.
    const file = `${this.name}:item/${name}`;
    const ref = this.itemDefinition(
      name,
      ItemModel.model(file),
      undefined,
      legacyModelData,
    );
    return new ModelRef(ref.id, legacyModelData, file);
  }

  /**
   * Registered models (name -> definition), for resource-pack codegen.
   * @internal
   */
  get modelDefs(): ReadonlyMap<string, Model> {
    return this.models;
  }

  /**
   * Registers a full {@link ItemModel} item definition (1.21.4+) and returns a ref for
   * `Item.X.model(ref)`.
   *
   * For branching models and tints; {@link model} is the simple case. Referenced models
   * must come
   * from {@link model}, {@link blockModel} or {@link addAssets}.
   */
  itemDefinition(
    name: string,
    model: ItemModel,
    options?: ItemDefinition["options"],
    legacyModelData?: number,
  ): ModelRef {
    const def: ItemDefinition = { model, options };
    const existing = this.itemDefinitions.get(name);
    // Compare rendered JSON, since `model()` builds a new wrapper each call.
    if (
      existing &&
      JSON.stringify(serializeItemDef(existing)) !==
        JSON.stringify(serializeItemDef(def))
    ) {
      throw new Error(
        `Item definition "${name}" already registered with a different definition`,
      );
    }
    this.itemDefinitions.set(name, def);
    return new ModelRef(`${this.name}:${name}`, legacyModelData);
  }

  /**
   * Registered item definitions (name -> definition), for resource-pack codegen.
   * @internal
   */
  get itemDefinitionDefs(): ReadonlyMap<string, ItemDefinition> {
    return this.itemDefinitions;
  }

  /** Registers a block {@link Model} and returns a ref for {@link BlockState} variants. */
  blockModel(name: string, def: Model): ModelRef {
    this.registerDef(this.blockModels, "Block model", name, def);
    const file = `${this.name}:block/${name}`;
    return new ModelRef(file, undefined, file);
  }

  /**
   * Registered block models (name -> definition), for resource-pack codegen.
   * @internal
   */
  get blockModelDefs(): ReadonlyMap<string, Model> {
    return this.blockModels;
  }

  /**
   * Overrides an existing block's appearance. `block` defaults to the `minecraft:`
   * namespace.
   */
  blockState(block: string, def: BlockState): void {
    const id = normalizeId(block);
    const existing = this.blockStates.get(id);
    if (existing && existing !== def) {
      throw new Error(
        `Block state "${id}" already registered with a different definition`,
      );
    }
    this.blockStates.set(id, def);
  }

  /**
   * Overrides an existing item's appearance (1.21.4+). `item` defaults to the `minecraft:`
   * namespace.
   */
  itemOverride(item: string, model: ItemModel): void {
    const id = normalizeId(item);
    const existing = this.itemOverrides.get(id);
    if (
      existing &&
      JSON.stringify(existing.toJson()) !== JSON.stringify(model.toJson())
    ) {
      throw new Error(
        `Item override "${id}" already registered with a different model`,
      );
    }
    this.itemOverrides.set(id, model);
  }

  /**
   * Registered item overrides (`<ns>:<item>` -> model), for codegen.
   * @internal
   */
  get itemOverrideDefs(): ReadonlyMap<string, ItemModel> {
    return this.itemOverrides;
  }

  /**
   * Registered block states (`<ns>:<block>` -> definition), for codegen.
   * @internal
   */
  get blockStateDefs(): ReadonlyMap<string, BlockState> {
    return this.blockStates;
  }

  /**
   * Escape hatch for resource pack files without a builder: writes `json` to
   * `assets/<ns>/<folder>/<name>.json`. A namespaced `name` (`minecraft:blocks`) writes into
   * that namespace instead, for files whose id is fixed, like atlases.
   */
  resourceFile(folder: string, name: string, json: unknown): void {
    this.resourceFiles.set(`${folder}/${name}`, json);
  }

  /**
   * Registered raw resource files (`<folder>/<name>` -> JSON), for codegen.
   * @internal
   */
  get resourceFileDefs(): ReadonlyMap<string, unknown> {
    return this.resourceFiles;
  }

  /**
   * Copies every file under `dir` into the resource pack's `assets/`, keeping subfolders.
   * `dir` should contain `<ns>/...` folders.
   */
  addAssets(dir: string): this {
    this.assetDirs.push(dir);
    return this;
  }

  /**
   * The id of a post effect shipped in an {@link addAssets} folder, for `ctx.self.postEffects`.
   * Writing the resource pack fails if no folder has its `<ns>/post_effect/<name>.json`, so a
   * typo is caught at build time instead of silently showing nothing.
   */
  postEffect(name: string): PostEffect {
    const { namespace, path } = splitDefName(this, name);
    const id = `${namespace}:${path}`;
    this.postEffects.add(id);
    return new PostEffect(id);
  }

  /**
   * Post effects requested via {@link postEffect}, for the resource-pack writer.
   * @internal
   */
  get postEffectIds(): ReadonlySet<string> {
    return this.postEffects;
  }

  /**
   * A texture shipped in an {@link addAssets} folder, for {@link Model}: `dp.texture("item/wand")`.
   * Writing the resource pack fails if no folder has its `<ns>/textures/<path>.png`.
   */
  texture(name: string): Texture {
    const { namespace, path } = splitDefName(this, name);
    const id = `${namespace}:${path}`;
    this.textures.add(id);
    return new Texture(id);
  }

  /**
   * Textures requested via {@link texture}, for the resource-pack writer.
   * @internal
   */
  get textureIds(): ReadonlySet<string> {
    return this.textures;
  }

  /**
   * Copies a vanilla texture into the pack as `assets/<ns>/textures/<name>.png` and returns
   * its id, e.g. `dp.vanillaTexture("gui/arrow", { item: "minecraft:arrow" }, { opacity: 0.4 })`.
   * A namespaced `name` (`minecraft:entity/minecart/minecart`) replaces that texture.
   *
   * Read from the client jar at `MC_CLIENT_JAR`, or one downloaded once into the cache, when the
   * resource pack is written. An item with no flat icon (most blocks) fails the write.
   */
  vanillaTexture(
    name: string,
    from: VanillaTexture["from"],
    opts: { opacity?: number; fullWidth?: boolean } = {},
  ): Texture {
    const def: VanillaTexture = {
      from,
      opacity: opts.opacity ?? 1,
      ...(opts.fullWidth && { fullWidth: true }),
    };
    const existing = this.vanillaTextures.get(name);
    if (existing && JSON.stringify(existing) !== JSON.stringify(def))
      throw new Error(
        `Vanilla texture "${name}" already registered with a different source`,
      );
    this.vanillaTextures.set(name, def);
    const { namespace, path } = splitDefName(this, name);
    return new Texture(`${namespace}:${path}`);
  }

  /**
   * Registered vanilla textures (name -> source), for the resource-pack writer.
   * @internal
   */
  get vanillaTextureDefs(): ReadonlyMap<string, VanillaTexture> {
    return this.vanillaTextures;
  }

  /**
   * Source directories registered via {@link addAssets}, for codegen.
   * @internal
   */
  get assetSources(): readonly string[] {
    return this.assetDirs;
  }
}

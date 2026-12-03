import { normalizeId } from "../../versions/registry";
import { type ModelElement, elementJson } from "./model-element";
import { CommandValue } from "./value";
import type { Texture } from "./texture";

/** Where an item model is being drawn, for {@link Model.display}. Use `DisplayContext.HEAD`. */
export const DisplayContext = {
  THIRDPERSON_RIGHTHAND: "thirdperson_righthand",
  THIRDPERSON_LEFTHAND: "thirdperson_lefthand",
  FIRSTPERSON_RIGHTHAND: "firstperson_righthand",
  FIRSTPERSON_LEFTHAND: "firstperson_lefthand",
  GUI: "gui",
  /** Worn on the head, and also a spyglass (or anything using its model) held to the eye. */
  HEAD: "head",
  GROUND: "ground",
  FIXED: "fixed",
  ON_SHELF: "on_shelf",
} as const;
export type DisplayContext =
  (typeof DisplayContext)[keyof typeof DisplayContext];

/** A model's placement in one {@link DisplayContext}: degrees, pixels, and size multipliers. */
export interface DisplayTransform {
  rotation?: [number, number, number];
  translation?: [number, number, number];
  scale?: [number, number, number];
}

/**
 * A resource pack model. `Model.item(texture)` is a flat item sprite; `.parent`/`.texture`
 * for
 * others, `.raw(json)` as an escape hatch. Registered with {@link Datapack.model}.
 *
 *   dp.model("web_shooter", Model.item(Texture.vanilla("item/carrot_on_a_stick")))
 */
export class Model {
  private parentId?: string;
  private textureMap: Record<string, string> = {};
  private displayMap: Partial<Record<DisplayContext, DisplayTransform>> = {};
  private elementList: ModelElement[] = [];
  private ambientOcclusionOn?: boolean;
  private guiLightMode?: "front" | "side";
  private rawJson?: Record<string, unknown>;

  /** A flat sprite item model (`parent: item/generated`, `textures.layer0 = texture`). */
  static item(texture: Texture): Model {
    return new Model()
      .parent("minecraft:item/generated")
      .texture("layer0", texture);
  }

  /** A full-cube block model with one texture on every face (`block/cube_all`). */
  static cubeAll(texture: Texture): Model {
    return new Model()
      .parent("minecraft:block/cube_all")
      .texture("all", texture);
  }

  /** A column block model - `end` on top/bottom, `side` around (`block/cube_column`). */
  static cubeColumn(side: Texture, end: Texture): Model {
    return new Model()
      .parent("minecraft:block/cube_column")
      .texture("side", side)
      .texture("end", end);
  }

  /** Set the `parent` model: a registered model's ref, or an id (namespace defaults to `minecraft:`). */
  parent(id: ModelRef | string): this {
    this.parentId = modelId(id);
    return this;
  }

  /** Binds a texture `slot` (e.g. `layer0`, `all`) to a texture. */
  texture(slot: string, texture: Texture): this {
    this.textureMap[slot] = texture.render();
    return this;
  }

  /** Sets how the model sits in `context`; other contexts keep the parent's. */
  display(context: DisplayContext, transform: DisplayTransform): this {
    this.displayMap[context] = transform;
    return this;
  }

  /** Adds a cuboid; a model with elements draws them instead of its parent's. */
  element(element: ModelElement): this {
    this.elementList.push(element);
    return this;
  }

  /** Turns ambient occlusion on or off (default on). */
  ambientOcclusion(on: boolean): this {
    this.ambientOcclusionOn = on;
    return this;
  }

  /** Lights the model in the GUI from the front (flat items) or the side (blocks). */
  guiLight(mode: "front" | "side"): this {
    this.guiLightMode = mode;
    return this;
  }

  /** Verbatim model JSON escape hatch; wins over the typed fields. */
  raw(json: Record<string, unknown>): this {
    this.rawJson = json;
    return this;
  }

  /** The added elements, for version-specific rendering. @internal */
  get elements(): readonly ModelElement[] {
    return this.elementList;
  }

  /** Whether `.raw(json)` replaced the typed fields. @internal */
  get isRaw(): boolean {
    return this.rawJson !== undefined;
  }

  /** The model-file JSON (`assets/<ns>/models/item/<name>.json`) in the latest format. */
  toJson(): Record<string, unknown> {
    if (this.rawJson) return this.rawJson;
    return {
      ...(this.parentId !== undefined
        ? { parent: normalizeId(this.parentId) }
        : {}),
      ...(this.ambientOcclusionOn !== undefined
        ? { ambientocclusion: this.ambientOcclusionOn }
        : {}),
      ...(this.guiLightMode !== undefined
        ? { gui_light: this.guiLightMode }
        : {}),
      ...(Object.keys(this.textureMap).length
        ? { textures: this.textureMap }
        : {}),
      ...(Object.keys(this.displayMap).length
        ? { display: this.displayMap }
        : {}),
      ...(this.elementList.length
        ? { elements: this.elementList.map(elementJson) }
        : {}),
    };
  }
}

/**
 * A handle to a registered {@link Model}, for `Item.X.model(ref)`.
 * Renders as `item_model` on 1.21.4+; older versions need {@link legacyModelData}.
 */
export class ModelRef implements CommandValue {
  constructor(
    readonly id: string,
    /** Fallback `custom_model_data` for versions predating the `item_model` component. */
    readonly legacyModelData?: number,
    /** The model file this ref draws, for `parent`s and `ItemModel.model`. Unset for item definitions with no single model. */
    readonly model?: string,
  ) {}

  render(): string {
    return normalizeId(this.id);
  }
}

/**
 * The model file id `ref` names; throws for an item-definition ref, which isn't a model.
 * @internal
 */
export function modelId(ref: ModelRef | string): string {
  if (typeof ref === "string") return ref;
  if (ref.model === undefined)
    throw new Error(
      `ModelRef "${ref.id}" is an item definition, not a model; pass the ref from dp.model() or dp.blockModel()`,
    );
  return ref.model;
}

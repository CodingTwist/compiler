import { normalizeId } from "../../versions/registry";
import { CommandValue } from "./value";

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
export type DisplayContext = (typeof DisplayContext)[keyof typeof DisplayContext];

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
 *   dp.model("web_shooter", Model.item("minecraft:item/carrot_on_a_stick"))
 */
export class Model {
  private parentId?: string;
  private textureMap: Record<string, string> = {};
  private displayMap: Partial<Record<DisplayContext, DisplayTransform>> = {};
  private rawJson?: Record<string, unknown>;

  /** A flat sprite item model (`parent: item/generated`, `textures.layer0 = texture`). */
  static item(texture: string): Model {
    return new Model()
      .parent("minecraft:item/generated")
      .texture("layer0", texture);
  }

  /** A full-cube block model with one texture on every face (`block/cube_all`). */
  static cubeAll(texture: string): Model {
    return new Model()
      .parent("minecraft:block/cube_all")
      .texture("all", texture);
  }

  /** A column block model - `end` on top/bottom, `side` around (`block/cube_column`). */
  static cubeColumn(side: string, end: string): Model {
    return new Model()
      .parent("minecraft:block/cube_column")
      .texture("side", side)
      .texture("end", end);
  }

  /** Set the `parent` model id (namespace defaults to `minecraft:`). */
  parent(id: string): this {
    this.parentId = id;
    return this;
  }

  /** Bind a texture `slot` (e.g. `layer0`, `all`) to a texture id. */
  texture(slot: string, id: string): this {
    this.textureMap[slot] = normalizeId(id);
    return this;
  }

  /** Sets how the model sits in `context`; other contexts keep the parent's. */
  display(context: DisplayContext, transform: DisplayTransform): this {
    this.displayMap[context] = transform;
    return this;
  }

  /** Verbatim model JSON escape hatch; wins over the typed fields. */
  raw(json: Record<string, unknown>): this {
    this.rawJson = json;
    return this;
  }

  /** The model-file JSON (`assets/<ns>/models/item/<name>.json`). */
  toJson(): Record<string, unknown> {
    if (this.rawJson) return this.rawJson;
    return {
      ...(this.parentId !== undefined
        ? { parent: normalizeId(this.parentId) }
        : {}),
      ...(Object.keys(this.textureMap).length
        ? { textures: this.textureMap }
        : {}),
      ...(Object.keys(this.displayMap).length
        ? { display: this.displayMap }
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
  ) {}

  render(): string {
    return normalizeId(this.id);
  }
}

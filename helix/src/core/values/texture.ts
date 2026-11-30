import { IdValue } from "./id";

/** A resource pack texture (`assets/<ns>/textures/<path>.png`); get one from `dp.texture` or {@link Texture.vanilla}. */
export class Texture extends IdValue {
  // Makes the class nominal, so a plain Id can't be passed where a texture is expected.
  private declare readonly brand: "texture";

  /** A texture from the base game, e.g. `Texture.vanilla("item/arrow")`. */
  static vanilla(path: string): Texture {
    return new Texture(`minecraft:${path}`);
  }
}

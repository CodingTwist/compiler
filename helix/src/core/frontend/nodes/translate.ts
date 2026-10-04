import { TellrawPart } from "./tellraw_part";

/** A `{"translate": key}` span: text from the player's language file. */
export class Translate extends TellrawPart {
  constructor(public readonly key: string) {
    super();
  }
}

/** Build a translated span: `translate("block.minecraft.stone")`. */
export const translate = (key: string): Translate => new Translate(key);

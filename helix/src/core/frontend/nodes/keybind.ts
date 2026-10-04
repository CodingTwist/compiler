import { TellrawPart } from "./tellraw_part";

/** A `{"keybind": key}` span: the key the player has bound, e.g. `key.jump`. */
export class Keybind extends TellrawPart {
  constructor(public readonly key: string) {
    super();
  }
}

/** Build a keybind span: `keybind("key.use")`. */
export const keybind = (key: string): Keybind => new Keybind(key);

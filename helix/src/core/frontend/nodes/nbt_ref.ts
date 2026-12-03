import { Storage } from "../../values/storage";
import { TellrawPart } from "./tellraw_part";
import type { ArgInput } from "../../values/value";
import type { NbtPath } from "../../values/nbt";
import type { NbtTargetSpec, DataSourceSpec } from "../../commands/data_op";

/**
 * A reference to NBT at a holder and path, usable as a copy source or a tellraw component.
 *
 * Its own module so the tellraw handler can import it without data.ts's prototype
 * augmentation.
 */
export class NbtRef extends TellrawPart {
  /** @internal What goes between values when the path matches several, as text. */
  joiner?: TellrawPart;
  /** @internal Whether each value is parsed as a text component. */
  parsed = false;

  constructor(
    readonly target: NbtTargetSpec,
    readonly path?: ArgInput,
  ) {
    super();
  }

  /**
   * A path in storage `id`, outside any function: for text in data files such as lore.
   * @internal
   */
  static storage(id: Storage, path?: NbtPath): NbtRef {
    return new NbtRef({ kind: "storage", locator: id }, path);
  }

  /**
   * Sets what goes between values when the path matches several (`list[]`), as text; the
   * game's default is `", "`.
   */
  separator(part: TellrawPart): this {
    this.joiner = part;
    return this;
  }

  /**
   * Shows each value as a text component instead of as SNBT, so a string tag prints without
   * quotes.
   */
  interpret(): this {
    this.parsed = true;
    return this;
  }

  /** Use a substring of the referenced string tag as the source. */
  slice(start?: number, end?: number): DataSourceSpec {
    return { via: "string", target: this.target, path: this.path, start, end };
  }
}

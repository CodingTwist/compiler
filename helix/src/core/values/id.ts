import { normalizeId } from "../../versions/registry";
import { CommandValue } from "./value";

/**
 * A namespaced id. Defaults to `minecraft:`, supports `#tags`.
 *
 *   Id("overworld")  -> "minecraft:overworld"
 *   Id("#logs")      -> "#minecraft:logs"
 *   Id("ns:thing")   -> "ns:thing"
 */
export class IdValue implements CommandValue {
  constructor(private readonly id: string) {}

  render(): string {
    if (this.id.startsWith("#")) return "#" + normalizeId(this.id.slice(1));
    return normalizeId(this.id);
  }
}

export type Id = IdValue;

/** A namespaced id, e.g. `Id("overworld")` -> `minecraft:overworld`. Prefer a typed one like `Dimension.OVERWORLD`. */
export const Id = (id: string): IdValue => new IdValue(id);

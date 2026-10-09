import { normalizeId } from "../../versions/registry";
import { LoweredValue } from "./value";
import { NbtValue } from "./nbt";
import { withMembers } from "./members";
import { BLOCK_IDS } from "../../versions/data/ids";
import { warnRawBlockEntityNbt } from "./block-entities";
import type { BlockEntityDataByBlockId } from "./block-entities.generated";
import type { BlockStatesById } from "../../versions/data/block-states";

/** Typed vanilla block tag ids for `Block.tag(...)`, e.g. `BLOCK_TAGS.AIR`. Generated. */
export { BLOCK_TAGS } from "../../versions/data/ids";

/**
 * A block with optional state properties and block-entity data:
 *
 *   Block("stone")                        -> "minecraft:stone"
 *   Block("furnace", { facing: "north" }) -> "minecraft:furnace[facing=north]"
 *   Block("furnace").state({ facing: "north" })
 *                                         -> "minecraft:furnace[facing=north]"
 *   Block("chest").data('{Lock:"key"}')   -> 'minecraft:chest{Lock:"key"}'
 *   Block("#logs")                        -> "#minecraft:logs" (predicate tag)
 */
export type BlockStates = Record<string, string | number | boolean>;

/** The state properties block `Id` accepts; any record for an id helix doesn't know. */
export type StatesOf<Id extends string> = Id extends keyof BlockStatesById
  ? BlockStatesById[Id]
  : BlockStates;

export class BlockValue<Id extends string = string> extends LoweredValue {
  readonly states: BlockStates = {};
  /** Block-entity data: raw SNBT or an `Nbt` value. */
  nbt?: string | NbtValue;

  constructor(
    readonly id: Id,
    states?: StatesOf<Id>,
  ) {
    super();
    if (states) Object.assign(this.states, states);
  }

  /** Sets state properties, e.g. `Block.OAK_DOOR.state({ half: "upper", open: true })`. */
  state(props: StatesOf<Id>): this {
    Object.assign(this.states, props);
    return this;
  }

  /**
   * Block-entity NBT. A block with a typed factory (`Chest`, `DecoratedPot`, ... - see
   * `block-entities.generated.ts`) only accepts that factory's output; a bare `Nbt(...)` or
   * raw SNBT string is a compile error there, so fix it at the call site. A dynamic/unknown
   * block id keeps the permissive `string | Nbt` form, with a runtime warning instead (the
   * type can't see which block it is).
   */
  data(
    nbt: Id extends keyof BlockEntityDataByBlockId
      ? BlockEntityDataByBlockId[Id]
      : string | NbtValue,
  ): this {
    warnRawBlockEntityNbt(nbt as string | NbtValue, this.baseId());
    this.nbt = nbt as string | NbtValue;
    return this;
  }

  /** The namespaced id or tag, without state or data. */
  baseId(): string {
    return normalizeBlockId(this.id);
  }
}

/** Block ids may be a tag (`#...`); only namespace plain ids. */
export function normalizeBlockId(id: string): string {
  if (id.startsWith("#")) {
    const body = id.slice(1);
    return "#" + normalizeId(body);
  }
  return normalizeId(id);
}

export type Block = BlockValue;

/**
 * A block tag (`#namespace:path`). Prefer `Block.tag(BLOCK_TAGS.AIR)`; the `#` and
 * `minecraft:` are optional.
 */
function blockTag(id: string): BlockValue {
  return new BlockValue(id.startsWith("#") ? id : `#${id}`);
}

/**
 * `withMembers` types every member (and the callable form) as one plain `BlockValue`,
 * discarding the per-key literal id `BLOCK_IDS`'s `as const` already has - this re-derives
 * it as a type-only overlay (no runtime change) so `Block.CHEST` and `Block("minecraft:chest")`
 * keep their literal id, which is what lets `.data()` above hard-check a known block's NBT.
 */
type BlockFactory = (<const Id extends string>(
  id: Id,
  states?: StatesOf<Id>,
) => BlockValue<Id>) & {
  readonly [K in keyof typeof BLOCK_IDS]: BlockValue<(typeof BLOCK_IDS)[K]>;
} & { tag: typeof blockTag };

/**
 * A block from any id, or a generated member like `Block.GRASS_BLOCK`. Prefer
 * `Block.tag(...)` for tags.
 */
export const Block = Object.assign(
  withMembers(
    (id: string, states?: BlockStates): BlockValue =>
      new BlockValue(id, states),
    BLOCK_IDS,
    (id) => new BlockValue(id),
  ),
  { tag: blockTag },
) as BlockFactory;

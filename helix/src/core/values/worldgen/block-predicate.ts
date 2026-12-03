import type { Block } from "../block";
import type { Direction } from "../enums";
import type { Fluid } from "../fluid";
import { jsonKind, type JsonValue } from "../json-value";
import type { Biome } from "../resource.generated";
import type { VerticalAnchor } from "./vertical-anchor";

/** A test on the block at a position, used by worldgen features and enchantments. */
export type BlockPredicate = JsonValue<"block_predicate">;

/** Blocks from the tested one, each within -16..16. */
type Offset = { readonly offset?: readonly [number, number, number] };

const make = jsonKind<"block_predicate">();
const ids = (x: { baseId(): string } | readonly { baseId(): string }[]) =>
  Array.isArray(x)
    ? x.map((asCaller) => asCaller.baseId())
    : (x as { baseId(): string }).baseId();
const idList = (x: { render(): string } | readonly { render(): string }[]) =>
  Array.isArray(x)
    ? x.map((value) => value.render())
    : (x as { render(): string }).render();

export const BlockPredicate = {
  allOf: (predicates: readonly BlockPredicate[]) =>
    make("all_of", { predicates }),
  anyOf: (predicates: readonly BlockPredicate[]) =>
    make("any_of", { predicates }),
  not: (predicate: BlockPredicate) => make("not", { predicate }),
  /** The block's `direction` face is sturdy. */
  hasSturdyFace: (fields: Offset & { direction: Direction }) =>
    make("has_sturdy_face", fields),
  heightRange: (fields: {
    minInclusive: VerticalAnchor;
    maxInclusive: VerticalAnchor;
  }) => make("height_range", fields, { since: "26.3" }),
  insideWorldBounds: (fields: Offset = {}) => make("inside_world_bounds", fields),
  /** `tag` is a block tag, e.g. `Block.tag(BLOCK_TAGS.LOGS)`. */
  matchingBlockTag: (fields: Offset & { tag: Block }) =>
    make("matching_block_tag", { ...fields, tag: fields.tag.baseId().replace(/^#/, "") }),
  matchingBiomes: (biomes: Biome | readonly Biome[]) =>
    make("matching_biomes", { biomes: idList(biomes) }, { since: "26.2" }),
  /** Blocks, or a tag. */
  matchingBlocks: (fields: Offset & { blocks: Block | readonly Block[] }) =>
    make("matching_blocks", { ...fields, blocks: ids(fields.blocks) }),
  matchingFluids: (fields: Offset & { fluids: Fluid | readonly Fluid[] }) =>
    make("matching_fluids", { ...fields, fluids: idList(fields.fluids) }),
  /** No entity is in the block's space. */
  unobstructed: (fields: { offset?: readonly [number, number, number] } = {}) =>
    make("unobstructed", fields, { since: "1.21" }),
  /** `state` could stay placed here. */
  wouldSurvive: (fields: Offset & { state: Block }) => make("would_survive", fields),
  /** The block can be replaced, like air, grass or water. */
  replaceable: (fields: Offset = {}) => make("replaceable", fields),
  /** The block is solid. */
  solid: (fields: Offset = {}) => make("solid", fields),
  /** Always matches (vanilla's `true`). */
  alwaysTrue: () => make("true", {}),
  /** Every block in the box from offset `min` to `max` matches `match`. */
  volumeMatch: (fields: {
    min: readonly [number, number, number];
    max: readonly [number, number, number];
    match: BlockPredicate;
  }) => make("volume_match", fields, { since: "26.3" }),
};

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
    ? x.map((b) => b.baseId())
    : (x as { baseId(): string }).baseId();
const idList = (x: { render(): string } | readonly { render(): string }[]) =>
  Array.isArray(x)
    ? x.map((f) => f.render())
    : (x as { render(): string }).render();

export const BlockPredicate = {
  allOf: (predicates: readonly BlockPredicate[]) =>
    make("all_of", { predicates }),
  anyOf: (predicates: readonly BlockPredicate[]) =>
    make("any_of", { predicates }),
  not: (predicate: BlockPredicate) => make("not", { predicate }),
  /** The block's `direction` face is sturdy. */
  hasSturdyFace: (f: Offset & { direction: Direction }) =>
    make("has_sturdy_face", f),
  heightRange: (f: {
    minInclusive: VerticalAnchor;
    maxInclusive: VerticalAnchor;
  }) => make("height_range", f, { since: "26.3" }),
  insideWorldBounds: (f: Offset = {}) => make("inside_world_bounds", f),
  /** `tag` is a block tag, e.g. `Block.tag(BLOCK_TAGS.LOGS)`. */
  matchingBlockTag: (f: Offset & { tag: Block }) =>
    make("matching_block_tag", { ...f, tag: f.tag.baseId().replace(/^#/, "") }),
  matchingBiomes: (biomes: Biome | readonly Biome[]) =>
    make("matching_biomes", { biomes: idList(biomes) }, { since: "26.2" }),
  /** Blocks, or a tag. */
  matchingBlocks: (f: Offset & { blocks: Block | readonly Block[] }) =>
    make("matching_blocks", { ...f, blocks: ids(f.blocks) }),
  matchingFluids: (f: Offset & { fluids: Fluid | readonly Fluid[] }) =>
    make("matching_fluids", { ...f, fluids: idList(f.fluids) }),
  /** No entity is in the block's space. */
  unobstructed: (f: { offset?: readonly [number, number, number] } = {}) =>
    make("unobstructed", f, { since: "1.21" }),
  /** `state` could stay placed here. */
  wouldSurvive: (f: Offset & { state: Block }) => make("would_survive", f),
  /** The block can be replaced, like air, grass or water. */
  replaceable: (f: Offset = {}) => make("replaceable", f),
  /** The block is solid. */
  solid: (f: Offset = {}) => make("solid", f),
  /** Always matches (vanilla's `true`). */
  alwaysTrue: () => make("true", {}),
  /** Every block in the box from offset `min` to `max` matches `match`. */
  volumeMatch: (f: {
    min: readonly [number, number, number];
    max: readonly [number, number, number];
    match: BlockPredicate;
  }) => make("volume_match", f, { since: "26.3" }),
};

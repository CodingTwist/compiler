// Ground blocks: what feet and placed things pass through, and floors lower than a full block.
import { BLOCK_TAGS, Block } from "@helix-mc/helix";
import type { Datapack } from "@helix-mc/helix";

/** Blocks a probe falls through and something can stand in, and low floors with the height of their top face. */
export interface GroundBlocks {
  /** `#replaceable` plus the small plants it leaves out. */
  readonly through: Block;
  readonly low: readonly (readonly [Block, number])[];
}

const tag = (id: string) => Block.tag(id);

/** Floors lower than a full block, and the height of their top face. */
const LOW: (readonly [Block, number])[] = [
  [tag(BLOCK_TAGS.SLABS).state({ type: "bottom" }), 0.5],
  [tag(BLOCK_TAGS.WOOL_CARPETS), 1 / 16],
  [tag(BLOCK_TAGS.PRESSURE_PLATES), 1 / 16],
  [tag(BLOCK_TAGS.TRAPDOORS).state({ half: "bottom" }), 3 / 16],
  [tag(BLOCK_TAGS.BEDS), 9 / 16],
  ...([2, 3, 4, 5, 6, 7] as const).map(
    (layers) => [Block.SNOW.state({ layers }), layers / 8] as const,
  ),
];

const cache = new WeakMap<object, GroundBlocks>();

/** The pack's ground blocks. The tag is registered once per pack, since registering it again appends. */
export function groundBlocks(dp: Datapack): GroundBlocks {
  let ground = cache.get(dp.root);
  if (!ground) {
    const through = dp.root.blockTag("ground/passable", [
      tag(BLOCK_TAGS.REPLACEABLE),
      ...[
        BLOCK_TAGS.SMALL_FLOWERS,
        BLOCK_TAGS.SAPLINGS,
        BLOCK_TAGS.CROPS,
        BLOCK_TAGS.CORALS,
      ].map(tag),
      Block.BROWN_MUSHROOM,
      Block.RED_MUSHROOM,
      Block.SWEET_BERRY_BUSH,
      // Only in `#flowers`, which also holds leaves.
      Block.PINK_PETALS,
      Block.WILDFLOWERS,
      Block.FIREFLY_BUSH,
      Block.SUNFLOWER,
      Block.LILAC,
      Block.PEONY,
      Block.ROSE_BUSH,
      Block.PITCHER_PLANT,
    ]);
    ground = { through, low: LOW };
    cache.set(dp.root, ground);
  }
  return ground;
}

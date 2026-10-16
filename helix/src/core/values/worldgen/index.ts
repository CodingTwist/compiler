/**
 * Worldgen values other data resources share: number providers, block-state providers, block
 * predicates, vertical anchors and noise. Each helper builds a `JsonValue` the IR lowers.
 *
 *   BlockStateProvider.weighted([{ weight: 3, data: Block.STONE }, { weight: 1, data: Block.ANDESITE }])
 *   BlockPredicate.matchingBlocks({ blocks: Block.AIR, offset: [0, 1, 0] })
 */
export * from "./float-provider";
export * from "./int-provider";
export * from "./vertical-anchor";
export * from "./noise";
export * from "./block-state-provider";
export * from "./block-predicate";

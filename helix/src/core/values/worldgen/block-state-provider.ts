import { BlockValue, type Block } from "../block";
import type { Direction } from "../enums";
import { JsonValue, type Gate } from "../json-value";
import type { BlockPredicate } from "./block-predicate";
import type { IntProvider } from "./int-provider";
import type { Noise } from "./noise";

/** The block a worldgen feature or enchantment places: a block is always that block. */
export type BlockStateProvider = Block | JsonValue<"block_state_provider">;

/** A provider, under the name it had before 26.3 dropped the `_provider` suffixes. */
const make = (old: string, fields: object, gate?: Gate) =>
  new JsonValue<"block_state_provider">(old, fields, gate, {
    renamed: {
      since: "26.3",
      type: old.replace(/(_state|_block)?_provider$/, ""),
    },
  });

/** `p` as a provider, a block standing for `simple_state_provider`. */
export const stateProvider = (
  p: BlockStateProvider,
): JsonValue<"block_state_provider"> =>
  p instanceof BlockValue ? make("simple_state_provider", { state: p }) : p;

interface NoiseBase {
  readonly seed: number;
  readonly noise: Noise;
  readonly scale: number;
}

export const BlockStateProvider = {
  simple: (state: Block) => make("simple_state_provider", { state }),
  /** Picks one of `entries` by weight. */
  weighted: (entries: readonly { weight: number; data: Block }[]) =>
    make("weighted_state_provider", { entries }),
  /** A random block from a list or tag. */
  randomBlock: (blocks: Block | readonly Block[]) =>
    make(
      "random_block",
      {
        blocks: Array.isArray(blocks)
          ? blocks.map((b) => b.baseId())
          : (blocks as Block).baseId(),
      },
      { since: "26.3" },
    ),
  /** Turns `state` to face the way it's placed; from 26.3, or to `direction`. */
  rotated: (state: BlockStateProvider, direction?: Direction) =>
    new JsonValue<"block_state_provider">(
      "rotated_block_provider",
      {},
      {},
      {
        renamed: { since: "26.3", type: "rotated" },
        byVersion: (atLeast) => {
          if (atLeast("26.3"))
            return { state: stateProvider(state), direction };
          if (direction !== undefined || !(state instanceof BlockValue))
            throw new Error(
              "rotated_block_provider takes a direction or a provider only on 26.3+",
            );
          return { state };
        },
      },
    ),
  /** `source` with `property` set to a random value. */
  randomizedInt: (f: {
    property: string;
    values: IntProvider;
    source: BlockStateProvider;
  }) =>
    make("randomized_int_state_provider", {
      ...f,
      source: stateProvider(f.source),
    }),
  /** One of `states`, chosen by noise. */
  noise: (f: NoiseBase & { states: readonly Block[] }) =>
    make("noise_provider", f),
  /** One of `states`, chosen by two noises, with `variety` states in each patch. */
  dualNoise: (
    f: NoiseBase & {
      variety: number | readonly [number, number];
      slowNoise: Noise;
      slowScale: number;
      states: readonly Block[];
    },
  ) => make("dual_noise_provider", f),
  /** `defaultState` under `threshold`; above it, `highStates` with `highChance`, else `lowStates`. */
  noiseThreshold: (
    f: NoiseBase & {
      threshold: number;
      highChance: number;
      defaultState: Block;
      lowStates: readonly Block[];
      highStates: readonly Block[];
    },
  ) => make("noise_threshold_provider", f),
  /** The first rule whose predicate matches, else `fallback`. */
  ruleBased: (f: {
    fallback?: BlockStateProvider;
    rules: readonly { ifTrue: BlockPredicate; then: BlockStateProvider }[];
  }) =>
    make(
      "rule_based_state_provider",
      {
        fallback: f.fallback && stateProvider(f.fallback),
        rules: f.rules.map((r) => ({
          ifTrue: r.ifTrue,
          then: stateProvider(r.then),
        })),
      },
      { since: "26.1" },
    ),
  /** `source`, keeping the replaced block's matching properties. */
  copyProperties: (source: BlockStateProvider) =>
    make(
      "copy_properties",
      { source: stateProvider(source) },
      { since: "26.3" },
    ),
};

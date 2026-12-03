// HAND-WRITTEN. Detectors: named, composable conditions.
//
// A detector appends guard clauses to an `execute` chain someone else finishes, so
// conditions
// can be passed around and combined into one command. Conditions are the costly part of a
// poll,
// so this lets whoever pays choose them. No latches or cadence here; those are
// spool/twine's.
import type { ExecuteBuilder } from "../commands/execute";
import { FunctionContext } from "./context";
import { Range } from "../ir/node";
import { Score } from "./nodes/score";
import { Selector } from "./nodes/selector";
import { Block, Id, Pos } from "../values";
import type { Predicate, PredicateRef } from "../values/predicate";

/** What {@link detect} runs where the condition held. */
export type OnHit = (asCaller: FunctionContext) => void;

/**
 * A condition, as clauses appended to an `execute` chain.
 *
 * Only guards and context shifts: no `run` or side effects, since detectors get combined
 * and
 * emitted at several sites. {@link detect} finishes the chain.
 *
 * ```ts
 * const pressed: Detector = (asCaller) => asCaller.ifBlock(pos, Block.STONE_BUTTON.state({ powered: true
 * }));
 * ```
 */
export type Detector = (chain: ExecuteBuilder) => void;

/** A registered predicate, an {@link Id}, a raw id string, or an inline {@link Predicate} (1.20.5+). */
type PredicateLike = PredicateRef | Id | string | Predicate;

/**
 * Emits `detector` and runs `hit` where it holds. With no clauses, `hit` is emitted bare.
 */
export function detect(
  asCaller: FunctionContext,
  detector: Detector,
  hit: OnHit,
): void {
  const chain = asCaller.execute();
  detector(chain);
  chain.runOrInline(hit);
}

/**
 * Built-in detectors and combinators. Any closure of the same shape works too.
 *
 * No `any`: a union can't merge into one chain and would run the body once per passing
 * branch.
 * Register two handlers instead.
 */
export const Detect = {
  /** `if block <pos> <block>` - the block at `pos` matches (id, state, or `#tag`). */
  block(pos: Pos, block: Block): Detector {
    return (chain) => void chain.ifBlock(pos, block);
  },

  /** `unless block <pos> <block>` - the block at `pos` does *not* match. */
  notBlock(pos: Pos, block: Block): Detector {
    return (chain) => void chain.unlessBlock(pos, block);
  },

  /** `if entity <sel>` - at least one entity matches. */
  entity(sel: Selector): Detector {
    return (chain) => void chain.ifEntity(sel);
  },

  /** `unless entity <sel>` - nothing matches. */
  noEntity(sel: Selector): Detector {
    return (chain) => void chain.unlessEntity(sel);
  },

  /** `if score <score> matches <range>`. */
  score(score: Score, range: Range): Detector {
    return (chain) => void chain.ifScoreMatches(score, range);
  },

  /** `unless score <score> matches <range>`. */
  notScore(score: Score, range: Range): Detector {
    return (chain) => void chain.unlessScoreMatches(score, range);
  },

  /** `if predicate <ref>` - a registered predicate, or an inline one on 1.20.5+. */
  predicate(ref: PredicateLike): Detector {
    return (chain) => void chain.ifPredicate(ref);
  },

  /** Always passes, adding no clauses. */
  always(): Detector {
    return () => {};
  },

  /**
   * Every detector must hold, in one chain.
   *
   * Order matters for cost: `execute` stops at the first failing clause, so put cheap,
   * usually-false checks first.
   */
  all(...detectors: Detector[]): Detector {
    return (chain) => {
      for (const detector of detectors) detector(chain);
    };
  },

  /** Evaluates `inner` in `dim`. */
  in(dim: Id, inner: Detector): Detector {
    return (chain) => {
      chain.in(dim);
      inner(chain);
    };
  },

  /** Evaluate what follows positioned at `pos` (for `~`/`^`-relative conditions). */
  at(pos: Pos, inner: Detector): Detector {
    return (chain) => {
      chain.positioned(pos);
      inner(chain);
    };
  },

  /**
   * Evaluates `inner` only while a player is within `radius` of `pos`, so empty rooms cost
   * one selector.
   */
  near(pos: Pos, radius: number, inner: Detector): Detector {
    return (chain) => {
      // Built per emission because selectors change in place.
      chain.positioned(pos).ifEntity(
        Selector.allPlayers().distance(new Range(undefined, radius)),
      );
      inner(chain);
    };
  },
} as const;

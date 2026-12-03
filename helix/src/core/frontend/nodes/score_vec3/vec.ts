// `ScoreVec3`: three score slots used as one vector, with NBT reads and writes.
import { Score } from "../score";
import { currentContext } from "../../context/ambient";
import type { FunctionContext } from "../../context";
import type { Selector } from "../selector";
import type { Vec3View } from "../data-view/vectors";
import type { ListView } from "../data-view/list";
// Type-only, to avoid the import cycle (see CLAUDE.md).
import { ScoreVec3Ops } from "./ops";

/** Axis names, in component order. */
const AXES = ["x", "y", "z"] as const;

/** Where a vector's NBT read/write emits, and from which position. */
export interface ScoreVec3NbtOptions {
  /**
   * Prefix with `at <sel>` so the selector resolves from there.
   * An option rather than a wrapper so it stays on the same `execute` as the `store`.
   */
  readonly at?: Selector;
  /** Emit here instead of the ambient context, exactly like {@link Score}. */
  readonly ctx?: FunctionContext;
  /** Units stored per real unit read. Defaults to the vector's own scale. */
  readonly scale?: number;
}

/**
 * Three score slots used as one vector, so vector maths reads as maths.
 *
 * Arithmetic lowers per axis to `/compute` or `operation`. Holds references to existing
 * slots,
 * emits into the ambient context (or `ctx`), and chains: `vec.assign(start).sub(end).scale(factor)`.
 * Division floors toward -infinity.
 */
export class ScoreVec3<S extends number = number> extends ScoreVec3Ops<S> {
  /**
   * Builds a vector from a per-axis score:
   *
   *   ScoreVec3.from((axis) => work.score(ScoreTarget(`#v${axis}`)))
   *   ScoreVec3.from((_, i) => objectives[i].score(self()))
   */
  static from(
    of: (axis: (typeof AXES)[number], index: number) => Score,
  ): ScoreVec3 {
    return new ScoreVec3(of("x", 0), of("y", 1), of("z", 2));
  }

  /** This vector holding `scale` units per real unit; see {@link Score.scaled}. */
  scaled<K extends number>(scale: K): ScoreVec3<K> {
    return new ScoreVec3(
      this.x.scaled(scale),
      this.y.scaled(scale),
      this.z.scaled(scale),
    );
  }

  /**
   * Reads a 3-number view into this vector, at its scale:
   *
   *   vec.set(asCaller.self.pos)
   */
  set(src: Vec3View | ListView<number>, opts: ScoreVec3NbtOptions = {}): this {
    const asAmbient = emitInto(opts.ctx);
    this.components.forEach((score, axis) => {
      const chain = asAmbient.execute();
      if (opts.at) chain.at(opts.at);
      chain.storeResultScore(score).run((asCaller) =>
        // A typed list view proxies unknown keys to children, so test for the method.
        (typeof (src as Vec3View).at === "function"
          ? (src as Vec3View).at(axis)
          : (src as ListView<number>).index(axis)
        ).emitGet(asCaller, opts.scale ?? score.scale),
      );
    });
    return this;
  }
}

/**
 * The context for NBT reads and writes, narrowed to `FunctionContext` since they build
 * `execute` chains.
 */
function emitInto(asCaller?: FunctionContext): FunctionContext {
  const target = asCaller ?? (currentContext() as FunctionContext | undefined);
  if (!target)
    throw new Error(
      "ScoreVec3: no active function context - pass `{ ctx }` when emitting outside a builder callback.",
    );
  return target;
}

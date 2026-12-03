// Aim and placement clauses for `execute`: short names for the clause groups packs repeat.
import { Selector } from "../../frontend/nodes/selector";
import { Range } from "../../ir/node";
import { EntityAnchor, Pos, PosValue } from "../../values";
import { ExecuteShifts } from "./shifts";

/** Rounds to 4 places, so a turn step or chord renders short. */
const round4 = (value: number) => Math.round(value * 1e4) / 1e4;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Aim and placement clauses of {@link ExecuteBuilder}, each built from vanilla clauses. */
export class ExecuteAim extends ExecuteShifts {
  /** Keeps the yaw and levels the pitch (`rotated ~ 0`). */
  level(): this {
    return this.rotated(Pos.rel(0, Pos.abs(0)));
  }

  /** Moves `blocks` forward along the current rotation (`positioned ^ ^ ^<blocks>`). */
  ahead(blocks: number): this {
    return this.positioned(Pos.local(0, 0, blocks));
  }

  /**
   * Moves to the executor's eyes (`anchored eyes positioned ^ ^ ^`).
   *
   * Later `^` offsets start from the eyes, not one eye height above: `positioned` puts the
   * anchor back on the feet.
   */
  eyes(): this {
    return this.anchored(EntityAnchor.EYES).positioned(Pos.local(0, 0, 0));
  }

  /** Moves to the centre of the current block's floor, raised `y` blocks (`align xyz positioned ~0.5 ~y ~0.5`). */
  blockCenter(y = 0): this {
    return this.align("xyz").positioned(Pos.rel(0.5, y, 0.5));
  }

  /**
   * Turns the level heading toward `target` by at most `maxDegrees`, then moves back to `@s`.
   *
   * Run as and at the entity: it turns from the current rotation and pivots on `@s`. A target
   * matching several entities forks, so give it `limit(1)`.
   */
  turnToward(
    target: Selector | Pos,
    opts: { maxDegrees: number; anchor?: EntityAnchor },
  ): this {
    // Point one block ahead, nudge it sideways toward the target, then face that point.
    return this.level()
      .ahead(1)
      .aimAt(target, opts.anchor)
      .level()
      .ahead(round4(Math.tan(radians(opts.maxDegrees))))
      .facingEntity(Selector.self(), EntityAnchor.FEET)
      .rotated(Pos.rel(180, Pos.abs(0)))
      .positionedAs(Selector.self());
  }

  /**
   * Passes when `@s`'s level heading is within `degrees` of `target`.
   *
   * Run as and at the entity. Leaves the chain at `@s`, facing its own level heading.
   */
  ifFacing(
    target: Selector | Pos,
    opts: { degrees: number; anchor?: EntityAnchor },
  ): this {
    return this.aimAt(target, opts.anchor)
      .level()
      .ifRotationMatches({ degrees: opts.degrees, level: true })
      .positionedAs(Selector.self());
  }

  /**
   * Passes when the chain's rotation is within `degrees` of `@s`'s, both levelled with `level`.
   *
   * Run at the entity. Leaves the chain facing `@s`'s rotation.
   */
  ifRotationMatches(opts: { degrees: number; level?: boolean }): this {
    // Step out along one rotation and back along the other: the gap is the chord between them.
    // 4 significant figures, since a tiny tolerance would round to 0 at 4 places.
    const chord = Number((2 * Math.sin(radians(opts.degrees) / 2)).toPrecision(4));
    this.ahead(1).rotatedAs(Selector.self());
    if (opts.level) this.level();
    this.ahead(-1);
    this.push({
      kind: "entity",
      mode: "if",
      sel: Selector.self().distance(Range.atMost(chord)),
    });
    return this;
  }

  private aimAt(
    target: Selector | Pos,
    anchor: EntityAnchor = EntityAnchor.FEET,
  ): this {
    return target instanceof PosValue
      ? this.facing(target)
      : this.facingEntity(target as Selector, anchor);
  }
}

import type { NbtTargetSpec } from "../../../commands/data_op";
import type { StoreNumType } from "../../../commands/execute";
import type { NbtPath } from "../../../values/nbt";
import { ScoreVec3 } from "../score_vec3";
import { emitInto } from "../item-slot";
import { NbtView, type ScaledSet } from "./view";
import type { Selector } from "../selector/selector";
import { argPart, litPart, single } from "../../../commands/base";
import { TreeCommandNode, type CommandPart } from "../../../ir/node";
import { Effect } from "../../../ir/line-info";
import { PosValue, type Pos } from "../../../values/pos";
import type { EntityAnchor } from "../../../values/enums";

/** A 3-number NBT list such as `Pos` or `Motion`, with a view per axis. */
export class Vec3View {
  /** The whole list, for exact copies and checks. */
  readonly list: NbtView;

  constructor(target: NbtTargetSpec, path: NbtPath, num: StoreNumType) {
    this.list = new NbtView(target, path, num);
  }

  /** The x component. */
  get x(): NbtView {
    return this.list.index(0);
  }

  /** The y component. */
  get y(): NbtView {
    return this.list.index(1);
  }

  /** The z component. */
  get z(): NbtView {
    return this.list.index(2);
  }

  /** Component `i`: 0 is x, 1 is y, 2 is z. */
  at(i: number): NbtView {
    return this.list.index(i);
  }

  /**
   * The vector in new local scores holding `scale` units per real unit.
   *
   *   const from = ctx.self.pos.get(Unit.MM);
   */
  get<K extends number = 1>(scale?: K): ScoreVec3<K> {
    const c = emitInto(undefined, "Vec3View");
    return ScoreVec3.from(() => c.let())
      .scaled((scale ?? 1) as K)
      .set(this);
  }

  /**
   * Copies `src` exactly, or, with options, each axis scaled. A score vector is stored in
   * real units.
   */
  set(src: Vec3View | ScoreVec3, opts?: ScaledSet): this {
    if (src instanceof Vec3View && !opts) this.list.set(src.list);
    else
      for (const i of [0, 1, 2])
        this.at(i).set(
          src instanceof Vec3View ? src.at(i) : src.components[i],
          opts ?? {},
        );
    return this;
  }
}

/** An entity's `Rotation`, in degrees. */
export class RotationView {
  /** The whole pair, for exact copies and checks. */
  readonly list: NbtView;

  constructor(
    private readonly target: NbtTargetSpec,
    path: NbtPath,
  ) {
    this.list = new NbtView(target, path, "float");
  }

  /** Turn left and right; 0 faces south (+z). */
  get yaw(): NbtView {
    return this.list.index(0);
  }

  /** Look up and down; -90 is straight up. */
  get pitch(): NbtView {
    return this.list.index(1);
  }

  /**
   * Copies `src` exactly, or turns the entity to a rotation with `rotate`, which works on
   * players too.
   *
   *   shot().rotation.set(Pos.rel(0, 0))   // the executing rotation
   */
  set(src: RotationView | Pos): this {
    if (src instanceof RotationView) this.list.set(src.list);
    else this.rotate([argPart(src)]);
    return this;
  }

  /**
   * Turns the entity to face a position, or another entity's `anchor` (feet by default).
   *
   *   ctx.self.rotation.face(prey(), EntityAnchor.EYES)
   */
  face(at: Pos | Selector, anchor?: EntityAnchor): this {
    if (at instanceof PosValue) this.rotate([litPart("facing"), argPart(at)]);
    else {
      const parts = [
        litPart("facing"),
        litPart("entity"),
        argPart(single(at, "rotation.face")),
      ];
      if (anchor !== undefined) parts.push(argPart(anchor));
      this.rotate(parts);
    }
    return this;
  }

  private rotate(rest: CommandPart[]): void {
    const node = new TreeCommandNode("rotate", { effect: Effect.MOVES });
    node.parts = [
      litPart("rotate"),
      argPart(single(this.entity(), "rotation")),
      ...rest,
    ];
    emitInto(undefined, "rotation").emit(node);
  }

  /** The entity this rotation belongs to. */
  private entity(): Selector {
    if (this.target.kind !== "entity")
      throw new Error("rotation: only an entity can be turned");
    return this.target.locator as Selector;
  }
}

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
import { Pos, PosValue } from "../../../values/pos";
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
   *   const from = asCaller.self.pos.get(Unit.MM);
   */
  get<K extends number = 1>(scale?: K): ScoreVec3<K> {
    const asAmbient = emitInto(undefined, "Vec3View");
    return ScoreVec3.from(() => asAmbient.let())
      .scaled((scale ?? 1) as K)
      .set(this);
  }

  /**
   * Copies `src` exactly, or, with options, each axis scaled. A score vector is stored in
   * real units.
   */
  set(src: Vec3View | ScoreVec3, opts?: ScaledSet): this;
  /**
   * Teleports the entities to `to`, which works on players too, optionally turning them.
   *
   *   asCaller.self.pos.set(Pos.local(0, 0, 1));
   *   asCaller.self.pos.set(Pos.here(), { facing: prey(), anchor: EntityAnchor.EYES });
   */
  set(to: Pos, turn?: Turn): this;
  /**
   * Teleports the entities to one entity, taking its rotation too.
   *
   *   Selector.self().pos.set(anchor())
   */
  set(to: Selector): this;
  set(
    src: Vec3View | ScoreVec3 | Pos | Selector,
    opts?: ScaledSet | Turn,
  ): this {
    if (src instanceof PosValue) {
      this.teleport(src, opts as Turn | undefined);
      return this;
    }
    if (!(src instanceof Vec3View) && !(src instanceof ScoreVec3)) {
      this.teleport(single(src as Selector, "pos.set"));
      return this;
    }
    const scaled = opts as ScaledSet | undefined;
    if (src instanceof Vec3View && !scaled) this.list.set(src.list);
    else
      for (const i of [0, 1, 2])
        this.at(i).set(
          src instanceof Vec3View ? src.at(i) : src.components[i],
          scaled ?? {},
        );
    return this;
  }

  private teleport(to: Pos | Selector, turn?: Turn): void {
    const target = this.list.target;
    if (target.kind !== "entity")
      throw new Error("pos.set: only entities can be teleported");
    const parts: CommandPart[] = [
      litPart("teleport"),
      argPart(target.locator as Selector),
      argPart(to),
    ];
    if (!turn || !("facing" in turn)) {
      if (turn?.rotation) parts.push(argPart(turn.rotation));
    } else if (turn.facing instanceof PosValue)
      parts.push(litPart("facing"), argPart(turn.facing));
    else {
      parts.push(
        litPart("facing"),
        litPart("entity"),
        argPart(single(turn.facing as Selector, "pos.set")),
      );
      if (turn.anchor !== undefined) parts.push(argPart(turn.anchor));
    }
    const node = new TreeCommandNode("teleport", { effect: Effect.MOVES });
    node.parts = parts;
    emitInto(undefined, "pos").emit(node);
  }
}

/** How a teleport turns the entity: to a rotation, or to face a point or another entity's `anchor`. */
export type Turn =
  | { rotation?: Pos }
  | { facing: Pos | Selector; anchor?: EntityAnchor };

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
   * Turns the entity to a rotation, or to another entity's rotation, with `rotate`, which works
   * on players too and reads no NBT. For an NBT copy, use `list.set`.
   *
   *   shot().rotation.set(Pos.rel(0, 0))   // the executing rotation
   *   shot().rotation.set(Selector.self().rotation)
   */
  set(src: RotationView | Pos): this {
    if (!(src instanceof RotationView)) {
      this.rotate([argPart(src)]);
      return this;
    }
    emitInto(undefined, "rotation")
      .execute()
      .rotatedAs(single(src.entity(), "rotation.set"))
      .run(() => this.rotate([argPart(Pos.rel(0, 0))]));
    return this;
  }

  /** Keeps the yaw and levels the pitch (`execute rotated as <e> run rotate <e> ~ 0`). */
  level(): this {
    // `rotated as`, or `~` is the run's yaw, not the entity's.
    emitInto(undefined, "rotation")
      .execute()
      .rotatedAs(single(this.entity(), "rotation.level"))
      .run(() => this.rotate([argPart(Pos.rel(0, Pos.abs(0)))]));
    return this;
  }

  /**
   * Turns the entity to face a position, or another entity's `anchor` (feet by default).
   *
   *   asCaller.self.rotation.face(prey(), EntityAnchor.EYES)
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

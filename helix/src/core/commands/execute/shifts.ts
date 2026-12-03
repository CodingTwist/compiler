// The context-shift half of an `execute` chain: who, where and facing which way.
import { FunctionContext } from "../../frontend/context";
import { Selector } from "../../frontend/nodes/selector";
import { EntityAnchor, Id, Pos, Relation, Swizzle } from "../../values";
import type { Clause, ExecuteNode, Heightmap } from "./types";
import type { EntityType } from "../../values/resource.generated";

/** Context-shift clauses of {@link ExecuteBuilder}; each adds a clause and returns the chain. */
export class ExecuteShifts {
  constructor(
    protected readonly asCaller: FunctionContext,
    protected readonly node: ExecuteNode,
  ) {}

  /**
   * Number of clauses added so far, so composed chains can tell "no conditions" from
   * "some".
   * @internal
   */
  get clauseCount(): number {
    return this.node.clauses.length;
  }

  protected push(clause: Clause): this {
    this.node.clauses.push(clause);
    return this;
  }

  /**
   * Adds clauses already built, such as a resolved condition's chain.
   * @internal
   */
  clauses(list: readonly Clause[]): this {
    this.node.clauses.push(...list);
    return this;
  }

  /** Runs as each entity `sel` matches (`as`), without moving. */
  as(sel: Selector): this {
    return this.push({ kind: "as", sel });
  }
  /** Moves to each entity `sel` matches (`at`): position, rotation and dimension. */
  at(sel: Selector): this {
    return this.push({ kind: "at", sel });
  }
  /** Moves to the same coordinates in dimension `dim`. */
  in(dim: Id): this {
    return this.push({ kind: "in", dim });
  }
  /** Moves the execution position to `pos`. */
  positioned(pos: Pos): this {
    return this.push({ kind: "positioned", pos });
  }
  /** Moves to the entity's position, keeping rotation. */
  positionedAs(sel: Selector): this {
    return this.push({ kind: "positionedAs", sel });
  }
  /** `positioned over <heightmap>` - keep x/z, move y to the top of that heightmap. */
  positionedOver(heightmap: Heightmap): this {
    return this.push({ kind: "positionedOver", heightmap });
  }
  /** `rotated <yaw> <pitch>` - e.g. `Pos.rel(0, Pos.abs(0))` keeps yaw, levels pitch. */
  rotated(rot: Pos): this {
    return this.push({ kind: "rotated", rot });
  }
  /** Takes the entity's rotation, keeping position. */
  rotatedAs(sel: Selector): this {
    return this.push({ kind: "rotatedAs", sel });
  }
  /** `facing <pos>` - rotate so `^`-local coords aim at `pos`. */
  facing(pos: Pos): this {
    return this.push({ kind: "facing", pos });
  }
  /** `facing entity <sel> eyes|feet` - rotate so `^`-local coords aim at the entity. */
  facingEntity(sel: Selector, anchor: EntityAnchor = EntityAnchor.FEET): this {
    return this.push({ kind: "facingEntity", sel, anchor });
  }
  /** `anchored eyes|feet` - which point on the executor `^`-local coords pivot on. */
  anchored(anchor: EntityAnchor): this {
    return this.push({ kind: "anchored", anchor });
  }
  /**
   * `on <relation>`: switch the executor to a related entity (target, vehicle, owner...)
   * without moving.
   *
   * If there's no such entity the chain does nothing, so `on target` also tests "is it
   * fighting?". `where` keeps only related entities it matches, e.g. `Selector.self().tag(t)`.
   */
  on(relation: Relation, where?: Selector): this {
    this.push({ kind: "on", relation });
    return where ? this.push({ kind: "entity", mode: "if", sel: where }) : this;
  }
  /** `align <axes>` - snap the position to the block grid on those axes (e.g. "xyz"). */
  align(axes: Swizzle): this {
    return this.push({ kind: "align", axes });
  }
  /** `summon <entity>`: summons one entity here and runs the rest of the chain as it. */
  summon(entity: EntityType): this {
    return this.push({ kind: "summon", entity });
  }
}

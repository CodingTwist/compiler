// The clause vocabulary of an `execute` chain and the node that holds one.
import { ASTNode, FunctionNode, Range } from "../../ir/node";
import { Score } from "../../frontend/nodes/score";
import { Selector } from "../../frontend/nodes/selector";
import {
  Block,
  EntityAnchor,
  Id,
  ItemSlot,
  NbtPath,
  Pos,
  Relation,
  Swizzle,
} from "../../values";
import { ItemValue } from "../../values/item";
import type { EntityType } from "../../values/resource.generated";
import { Predicate, PredicateRef } from "../../values/predicate";
// Type-only: erased at runtime, so it can't form the import cycle a value import would.
import type { FunctionRef } from "../../function_ref";

/** `if` or `unless` for a guard clause. */
export type Cond = "if" | "unless";
/** `result` (the value) or `success` (1/0) for a `store` clause. */
export type StoreMode = "result" | "success";
/** SNBT numeric type a `store ... storage` write coerces to. */
export type StoreNumType =
  | "byte"
  | "short"
  | "int"
  | "long"
  | "float"
  | "double";
/** A registered predicate, an {@link Id}, a raw id string, or an inline {@link Predicate} (1.20.5+). */
export type PredicateLike = PredicateRef | Id | string | Predicate;
/** A heightmap for `positioned over`. */
export type Heightmap =
  | "world_surface"
  | "motion_blocking"
  | "motion_blocking_no_leaves"
  | "ocean_floor";
/** Which number of a bossbar a `store ... bossbar` clause writes. */
export type BossbarField = "value" | "max";

/** One sub-command of an `execute` chain (context shift, store, or guard). */
export type Clause =
  | { kind: "as"; sel: Selector }
  | { kind: "at"; sel: Selector }
  | { kind: "in"; dim: Id }
  | { kind: "positioned"; pos: Pos }
  | { kind: "positionedAs"; sel: Selector }
  | { kind: "positionedOver"; heightmap: Heightmap }
  | { kind: "rotated"; rot: Pos }
  | { kind: "rotatedAs"; sel: Selector }
  | { kind: "facing"; pos: Pos }
  | { kind: "facingEntity"; sel: Selector; anchor: EntityAnchor }
  | { kind: "anchored"; anchor: EntityAnchor }
  | { kind: "on"; relation: Relation }
  | { kind: "align"; axes: Swizzle }
  | { kind: "summon"; entity: EntityType }
  | { kind: "scoreMatches"; mode: Cond; score: Score; range: Range }
  | {
      kind: "scoreCompare";
      mode: Cond;
      a: Score;
      op: "<" | "<=" | "=" | ">=" | ">";
      b: Score;
    }
  | { kind: "entity"; mode: Cond; sel: Selector }
  | { kind: "items"; mode: Cond; sel: Selector; slot: ItemSlot; item: ItemValue }
  | { kind: "block"; mode: Cond; pos: Pos; block: Block }
  | { kind: "itemsBlock"; mode: Cond; pos: Pos; slot: ItemSlot; item: ItemValue }
  | { kind: "dimension"; mode: Cond; dim: Id }
  | { kind: "entityData"; mode: Cond; sel: Selector; path: NbtPath }
  | { kind: "storageData"; mode: Cond; id: Id; path: NbtPath }
  | { kind: "blockData"; mode: Cond; pos: Pos; path: NbtPath }
  | { kind: "predicate"; mode: Cond; id: string | Predicate }
  | { kind: "callFunction"; mode: Cond; fn: FunctionRef }
  | { kind: "storeScore"; mode: StoreMode; score: Score }
  | {
      kind: "storeEntity";
      mode: StoreMode;
      sel: Selector;
      path: NbtPath;
      type: StoreNumType;
      scale: number;
    }
  | {
      kind: "storeStorage";
      mode: StoreMode;
      id: Id;
      path: NbtPath;
      type: StoreNumType;
      scale: number;
    }
  | {
      kind: "storeBlock";
      mode: StoreMode;
      pos: Pos;
      path: NbtPath;
      type: StoreNumType;
      scale: number;
    }
  | { kind: "storeBossbar"; mode: StoreMode; id: Id; field: BossbarField };

export class ExecuteNode extends ASTNode {
  readonly type = "execute";
  clauses: Clause[] = [];
  /** The body spliced into the terminal `run` clause (built by `ExecuteBuilder.run`). */
  runBody?: FunctionNode;
}

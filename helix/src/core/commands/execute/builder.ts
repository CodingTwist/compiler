// `ctx.execute()`'s chain builder: guards, stores and the terminal `run`.
import { Storage } from "../../values/storage";
import { Range } from "../../ir/node";
import { FunctionContext } from "../../frontend/context";
import { runInContext } from "../../frontend/context/ambient";
import { Score } from "../../frontend/nodes/score";
import { Selector } from "../../frontend/nodes/selector";
import { Block, Id, ItemSlot, NbtPath, Pos } from "../../values";
import { ItemValue } from "../../values/item";
import { Predicate, PredicateRef } from "../../values/predicate";
// Type-only: erased at runtime, so it can't form the import cycle a value import would.
import type { FunctionRef } from "../../function_ref";
import type { Detector } from "../../frontend/detect";
import { notePlumbing } from "../../debug/sources";
import { ExecuteAim } from "./aim";
import type { BossbarField, PredicateLike, StoreNumType } from "./types";
import { asItem, type ItemLike } from "../../values/item/like";

/** Clause kinds `ctx.if` covers, so a chain of just one of them is plumbing. */
const CONDITIONS = new Set(["scoreMatches", "scoreCompare", "entity", "predicate", "block"]);

const USE_SLOT = "use on.slot(slot).has(item) or .lacks(item) as the condition";

function predicateId(ref: PredicateLike): string | Predicate {
  if (ref instanceof Predicate) return ref;
  return ref instanceof PredicateRef
    ? ref.id
    : typeof ref === "string"
      ? Id(ref).render()
      : ref.render();
}

/**
 * An `execute` chain from `ctx.execute()`: each method adds a clause, and `run` ends it, e.g.
 * `ctx.execute().as(sel).at(Selector.self()).run((asTarget) => ...)`.
 */
export class ExecuteBuilder extends ExecuteAim {
  /** Passes when `score` is in `range` (`if score ... matches`). */
  ifScoreMatches(score: Score, range: Range): this {
    return this.push({ kind: "scoreMatches", mode: "if", score, range });
  }
  /** Passes when `score` is outside `range`. */
  unlessScoreMatches(score: Score, range: Range): this {
    return this.push({ kind: "scoreMatches", mode: "unless", score, range });
  }
  /** Passes when `a op b` holds between two scores. */
  ifScore(score: Score, op: "<" | "<=" | "=" | ">=" | ">", other: Score): this {
    return this.push({ kind: "scoreCompare", mode: "if", a: score, op, b: other });
  }
  /** Passes when `a op b` does not hold. */
  unlessScore(score: Score, op: "<" | "<=" | "=" | ">=" | ">", other: Score): this {
    return this.push({ kind: "scoreCompare", mode: "unless", a: score, op, b: other });
  }
  /** Passes when `sel` matches at least one entity. */
  ifEntity(sel: Selector): this {
    return this.push({ kind: "entity", mode: "if", sel });
  }
  /** Passes when `sel` matches no entity. */
  unlessEntity(sel: Selector): this {
    return this.push({ kind: "entity", mode: "unless", sel });
  }
  /**
   * `if function <fn>`: runs `fn` and passes if it returns non-zero.
   * Note this calls the function.
   */
  ifFunction(fn: FunctionRef): this {
    return this.push({ kind: "callFunction", mode: "if", fn });
  }
  /** `unless function <fn>`: runs `fn` and passes if it returns zero or fails. */
  unlessFunction(fn: FunctionRef): this {
    return this.push({ kind: "callFunction", mode: "unless", fn });
  }
  /** Adds `detector`'s clauses, so a condition can sit in a `store` chain. */
  when(detector: Detector): this {
    detector(this);
    return this;
  }
  /**
   * `if items entity <sel> <slot> <item>`: tests one specific inventory slot.
   * The item predicate is built from the same {@link ItemValue} you give, so components
   * match exactly.
   */
  ifItems(sel: Selector, slot: ItemSlot, item: ItemLike): this {
    notePlumbing(this.asCaller.fn, "ifItems", USE_SLOT);
    return this.push({ kind: "items", mode: "if", sel, slot, item: asItem(item) });
  }
  /** Passes when that slot does not hold `item`. */
  unlessItems(sel: Selector, slot: ItemSlot, item: ItemLike): this {
    notePlumbing(this.asCaller.fn, "unlessItems", USE_SLOT);
    return this.push({
      kind: "items",
      mode: "unless",
      sel,
      slot,
      item: asItem(item),
    });
  }
  /** `if block <pos> <block>` - true when the block at `pos` matches (id, state, or `#tag`). */
  ifBlock(pos: Pos, block: Block): this {
    return this.push({ kind: "block", mode: "if", pos, block });
  }
  /** Passes when the block at `pos` does not match. */
  unlessBlock(pos: Pos, block: Block): this {
    return this.push({ kind: "block", mode: "unless", pos, block });
  }
  /** `if items block <pos> <slot> <item>`: tests a container's slots. */
  ifItemsBlock(pos: Pos, slot: ItemSlot, item: ItemLike): this {
    notePlumbing(this.asCaller.fn, "ifItemsBlock", USE_SLOT);
    return this.push({
      kind: "itemsBlock",
      mode: "if",
      pos,
      slot,
      item: asItem(item),
    });
  }
  /** Passes when no container slot matching `slot` holds `item`. */
  unlessItemsBlock(pos: Pos, slot: ItemSlot, item: ItemLike): this {
    notePlumbing(this.asCaller.fn, "unlessItemsBlock", USE_SLOT);
    return this.push({
      kind: "itemsBlock",
      mode: "unless",
      pos,
      slot,
      item: asItem(item),
    });
  }
  /**
   * `if data entity <sel> <path>`: passes when `path` matches anything on the entity. Unlike
   * `data get`, it passes when the path matches several elements.
   */
  ifEntityData(sel: Selector, path: NbtPath): this {
    return this.push({ kind: "entityData", mode: "if", sel, path });
  }
  /** Passes when `path` matches nothing on the entity. */
  unlessEntityData(sel: Selector, path: NbtPath): this {
    return this.push({ kind: "entityData", mode: "unless", sel, path });
  }
  /** `if data storage <id> <path>`: passes when `path` matches anything in the storage. */
  ifStorageData(id: Storage, path: NbtPath): this {
    return this.push({ kind: "storageData", mode: "if", id, path });
  }
  /** Passes when `path` matches nothing in the storage. */
  unlessStorageData(id: Storage, path: NbtPath): this {
    return this.push({ kind: "storageData", mode: "unless", id, path });
  }
  /** `if data block <pos> <path>`: passes when `path` matches anything in the block entity. */
  ifBlockData(pos: Pos, path: NbtPath): this {
    return this.push({ kind: "blockData", mode: "if", pos, path });
  }
  /** Passes when `path` matches nothing in the block entity. */
  unlessBlockData(pos: Pos, path: NbtPath): this {
    return this.push({ kind: "blockData", mode: "unless", pos, path });
  }
  /** `if dimension <dim>` - the execution position is in `dim`. */
  ifDimension(dim: Id): this {
    return this.push({ kind: "dimension", mode: "if", dim });
  }
  /** Passes when the execution position is not in `dim`. */
  unlessDimension(dim: Id): this {
    return this.push({ kind: "dimension", mode: "unless", dim });
  }
  /** Passes when the predicate holds. An inline {@link Predicate} needs 1.20.5+. */
  ifPredicate(ref: PredicateLike): this {
    return this.push({ kind: "predicate", mode: "if", id: predicateId(ref) });
  }
  /** Passes when the predicate fails. */
  unlessPredicate(ref: PredicateLike): this {
    return this.push({ kind: "predicate", mode: "unless", id: predicateId(ref) });
  }
  /** Stores the command's result in `score`, as a raw integer; a scaled score is not rescaled. */
  storeResultScore(score: Score): this {
    return this.push({ kind: "storeScore", mode: "result", score });
  }
  /** Stores 1 in `score` if the command succeeded, else 0. */
  storeSuccessScore(score: Score): this {
    return this.push({ kind: "storeScore", mode: "success", score });
  }
  /**
   * `store <result|success> entity <sel> <path> <type> <scale>`: writes straight into
   * entity NBT.
   * `scale` turns an integer score into the fractional value the field needs.
   */
  storeResultEntity(
    sel: Selector,
    path: NbtPath,
    type: StoreNumType,
    scale: number,
  ): this {
    return this.push({
      kind: "storeEntity",
      mode: "result",
      sel,
      path,
      type,
      scale,
    });
  }
  /** Like {@link storeResultEntity}, but stores 1 or 0 for success. */
  storeSuccessEntity(
    sel: Selector,
    path: NbtPath,
    type: StoreNumType,
    scale: number,
  ): this {
    return this.push({
      kind: "storeEntity",
      mode: "success",
      sel,
      path,
      type,
      scale,
    });
  }
  /** Stores the result in storage `id` at `path`, as `type` times `scale`. */
  storeResultStorage(
    id: Storage,
    path: NbtPath,
    type: StoreNumType,
    scale: number,
  ): this {
    return this.push({
      kind: "storeStorage",
      mode: "result",
      id,
      path,
      type,
      scale,
    });
  }
  /** `store result block <pos> <path> <type> <scale>`: writes into a block entity's NBT. */
  storeResultBlock(
    pos: Pos,
    path: NbtPath,
    type: StoreNumType,
    scale: number,
  ): this {
    return this.push({
      kind: "storeBlock",
      mode: "result",
      pos,
      path,
      type,
      scale,
    });
  }
  /** Like {@link storeResultBlock}, but stores 1 or 0 for success. */
  storeSuccessBlock(
    pos: Pos,
    path: NbtPath,
    type: StoreNumType,
    scale: number,
  ): this {
    return this.push({
      kind: "storeBlock",
      mode: "success",
      pos,
      path,
      type,
      scale,
    });
  }
  /** Stores 1 or 0 for success in storage `id` at `path`. */
  storeSuccessStorage(
    id: Storage,
    path: NbtPath,
    type: StoreNumType,
    scale: number,
  ): this {
    return this.push({
      kind: "storeStorage",
      mode: "success",
      id,
      path,
      type,
      scale,
    });
  }
  /**
   * `store <result|success> bossbar <id> <value|max>`. The only way to drive a bar from a
   * runtime value.
   */
  storeResultBossbar(id: Id, field: BossbarField): this {
    return this.push({ kind: "storeBossbar", mode: "result", id, field });
  }
  /** Stores 1 or 0 for success in bossbar `id`'s value or max. */
  storeSuccessBossbar(id: Id, field: BossbarField): this {
    return this.push({ kind: "storeBossbar", mode: "success", id, field });
  }

  /**
   * Ends the chain with no `run`; the conditions are the command.
   *
   * E.g. `execute store result score <s> if entity <sel>` counts matches; a `run` would
   * change the count.
   */
  done(): void {}

  /** Ends the chain with `run <body>`. One command inlines; more go in a child function. */
  run(build: (asCaller: FunctionContext) => void): void {
    if (this.node.clauses.length === 1 && CONDITIONS.has(this.node.clauses[0].kind))
      notePlumbing(
        this.asCaller.fn,
        "execute",
        "a chain with one condition is ctx.if(...), which also takes .elif/.else",
      );
    const body = this.asCaller.createChildFunction("exec");
    runInContext(new FunctionContext(body), build);
    this.node.runBody = body;
  }

  /** Ends the chain with `run return run <body>`: when the conditions hold, the function ends here. */
  returnRun(build: (asCaller: FunctionContext) => void): void {
    notePlumbing(
      this.asCaller.fn,
      "returnRun",
      'for if/else use ctx.if(...).elif(...).else(...) or ctx.cases; an early exit can ctx.allow("plumbing", why)',
    );
    this.run((asCaller) => asCaller.returnRun(build));
  }

  /**
   * {@link run}, or if no clauses were added, emits `build` directly instead of `execute
   * run ...`.
   */
  runOrInline(build: (asCaller: FunctionContext) => void): void {
    if (this.clauseCount > 0) return this.run(build);
    this.asCaller.retract(this.node);
    build(this.asCaller);
  }
}

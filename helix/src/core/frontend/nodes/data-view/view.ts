import { Storage } from "../../../values/storage";
import type { FunctionContext } from "../../context";
import { NbtHolder } from "../nbt-holder";
import type { Detector } from "../../detect";
import type { DataSourceSpec, NbtTargetSpec } from "../../../commands/data_op";
import { Range } from "../../../ir/node";
import {
  Byte,
  Double,
  Float,
  Long,
  NbtPath,
  NbtValue,
  Nbt,
  Short,
  type NbtInput,
} from "../../../values/nbt";
import { NbtRef } from "../nbt_ref";
import { Score } from "../score";
import type { Selector } from "../selector";
import type { Pos } from "../../../values/pos";
import { emitInto } from "../item-slot";
import type { StoreNumType } from "../../../commands/execute";
import type { Clause } from "../../../commands/execute/types";

/** Part of a string value, from {@link NbtView.slice}; a view can be set to it. */
export class ViewSlice {
  /** @internal */
  constructor(readonly spec: DataSourceSpec) {}
}

/** What a view can be set to: a value, another view, part of a string, or a score. */
export type ViewSource = NbtInput | NbtView | ViewSlice | Score;

/** How a number is scaled when one view or score is stored into another. */
export interface ScaledSet {
  /** Unitless factor on the source value. Default 1. */
  scale?: number;
  /** Steps per unit when reading a view; it passes through an int, so |value × precision| must fit one. Default 1000. */
  precision?: number;
  /** NBT number type to store as. Defaults to the view's own type. */
  type?: StoreNumType;
}

/**
 * One value in NBT (a storage, entity or block, at a path). Verbs emit into the ambient
 * context; checks are detectors for `ctx.if`.
 */
export class NbtView {
  constructor(
    readonly target: NbtTargetSpec,
    readonly path: NbtPath,
    /** The NBT number type at this path, when known. Lets scaled sets pick it. */
    readonly num?: StoreNumType,
  ) {}

  /** The holder the view lives in, in `ctx`. */
  protected holder(asCaller?: FunctionContext): NbtHolder {
    return new NbtHolder(emitInto(asCaller, "NbtView"), this.target);
  }

  /** `data get` of this value times `scale`, as the command's result. @internal */
  emitGet(asCaller: FunctionContext, scale?: number): void {
    this.holder(asCaller).get(this.path, scale);
  }

  /** The field `key` of this compound. */
  child(key: string): NbtView {
    return new NbtView(this.target, this.path.child(key));
  }

  /** Element `i` of this list; negative counts from the end. */
  index(i: number): NbtView {
    return new NbtView(this.target, this.path.index(i), this.num);
  }

  /** Every element of this list. */
  all(): NbtView {
    return new NbtView(this.target, this.path.all(), this.num);
  }

  /** Adds `value` to the end of this list; a view matching several values adds them all. */
  append(value: NbtInput | NbtView): this {
    this.holder().append(this.path, source(value));
    return this;
  }

  /** The elements of this list that match `filter`. */
  where(filter: Parameters<NbtPath["where"]>[0]): NbtView {
    return new NbtView(this.target, this.path.where(filter));
  }

  /** This value, as a copy source or a text part. */
  ref(): NbtRef {
    return new NbtRef(this.target, this.path);
  }

  /** Holds when the path matches anything. */
  exists(): Detector {
    return (chain) => void this.dataCheck(chain, "if");
  }

  /** Holds when the path matches nothing. */
  missing(): Detector {
    return (chain) => void this.dataCheck(chain, "unless");
  }

  private dataCheck(
    chain: Parameters<Detector>[0],
    mode: "if" | "unless",
  ): void {
    const { kind, locator } = this.target;
    if (kind === "storage")
      void (mode === "if"
        ? chain.ifStorageData(locator as Storage, this.path)
        : chain.unlessStorageData(locator as Storage, this.path));
    else if (kind === "entity")
      void (mode === "if"
        ? chain.ifEntityData(locator as Selector, this.path)
        : chain.unlessEntityData(locator as Selector, this.path));
    else
      void (mode === "if"
        ? chain.ifBlockData(locator as Pos, this.path)
        : chain.unlessBlockData(locator as Pos, this.path));
  }

  /**
   * Sets the value. A score is stored in real units, as `type`: the view's own number type,
   * else an int, or a double for a scaled score.
   *
   * With options, the source (a score or another number view) is scaled:
   *
   *   marker.pos.x.set(self.pos.x, { scale: -1 });
   *   self.motion.y.set(speed, { scale: 0.5 });
   */
  set(value: ViewSource, type?: StoreNumType): this;
  set(value: NbtView | Score, opts: ScaledSet): this;
  set(value: ViewSource, opt?: StoreNumType | ScaledSet): this {
    const opts = typeof opt === "object" ? opt : undefined;
    const type = typeof opt === "string" ? opt : opts?.type;
    const asAmbient = emitInto(undefined, "NbtView");
    if (value instanceof Score) {
      const numType =
        type ?? this.num ?? (value.scale === 1 ? "int" : "double");
      this.storeInto(
        asAmbient.execute(),
        numType,
        (opts?.scale ?? 1) / value.scale,
      ).run(() => void value.get());
      return this;
    }
    if (opts && value instanceof NbtView) {
      const numType = type ?? this.num ?? value.num;
      if (numType === undefined)
        throw new Error(
          "NbtView.set: no known number type to store as; pass { type }",
        );
      const precision = opts.precision ?? 1000;
      this.storeInto(
        asAmbient.execute(),
        numType,
        (opts.scale ?? 1) / precision,
      ).run((asCaller) => value.emitGet(asCaller, precision));
      return this;
    }
    this.holder().set(this.path, source(typed(value, this.num)));
    return this;
  }

  /**
   * Stores the result of the command `body` runs, as `type` (the view's own number type, else
   * an int) times `scale`.
   *
   *   points.setResult(() => self.attribute(Attribute.ARMOR).get())
   */
  setResult(
    body: (asStoring: FunctionContext) => void,
    opts: { type?: StoreNumType; scale?: number } = {},
  ): this {
    this.storeInto(
      emitInto(undefined, "NbtView").execute(),
      opts.type ?? this.num ?? "int",
      opts.scale ?? 1,
    ).run(body);
    return this;
  }

  /**
   * Characters `start` up to `end` of this string (negative counts from the end), for `set`:
   *
   *   input.first.set(input.text.slice(0, 1));
   */
  slice(start?: number, end?: number): ViewSlice {
    return new ViewSlice(this.ref().slice(start, end));
  }

  /** Removes the value. */
  remove(): this {
    this.holder().remove(this.path);
    return this;
  }

  /**
   * The value as a number, in a new local score holding `scale` units per real unit; 0 if
   * it's missing.
   *
   *   const y = prey().pos.y.get(Unit.MM);
   */
  get<K extends number = 1>(scale?: K): Score<K> {
    const asAmbient = emitInto(undefined, "NbtView");
    const score = asAmbient.let().scaled((scale ?? 1) as K);
    return score.set(this);
  }

  /** Adds `n` to a number. */
  add(amount: number): this {
    const score = this.get();
    score.add(amount);
    return this.set(score);
  }

  /** Turns a number into its text, e.g. for a lore line that shouldn't show the number colour. */
  toText(): this {
    this.holder().set(this.path, this.ref().slice());
    return this;
  }

  /** The `store result` clause that writes into this value, as `type` times `scale`. @internal */
  storeClause(type: StoreNumType, scale: number): Clause {
    const { kind, locator } = this.target;
    const common = { mode: "result" as const, path: this.path, type, scale };
    if (kind === "storage")
      return { kind: "storeStorage", id: locator as Storage, ...common };
    if (kind === "entity")
      return { kind: "storeEntity", sel: locator as Selector, ...common };
    return { kind: "storeBlock", pos: locator as Pos, ...common };
  }

  /** `execute store result` into this value, as `type` times `factor`. */
  protected storeInto(
    chain: ReturnType<FunctionContext["execute"]>,
    type: StoreNumType = "int",
    factor = 1,
  ) {
    const { kind, locator } = this.target;
    if (kind === "storage")
      return chain.storeResultStorage(
        locator as Storage,
        this.path,
        type,
        factor,
      );
    if (kind === "entity")
      return chain.storeResultEntity(
        locator as Selector,
        this.path,
        type,
        factor,
      );
    return chain.storeResultBlock(locator as Pos, this.path, type, factor);
  }

  /** Runs `body` when the number is at most `n`. */
  protected whenAtMost(score: Score, max: number, body: () => void): void {
    emitInto(undefined, "NbtView")
      .execute()
      .ifScoreMatches(score, Range.atMost(max))
      .run(() => body());
  }
}

/**
 * `view`, where reading a key that isn't one of its members gives the view of that child field.
 * Child fields are made with `Child`, the view's own class by default.
 * @internal
 */
export function fields<V extends NbtView>(
  view: V,
  Child: FieldCtor = view.constructor as FieldCtor,
): V {
  return new Proxy(view, {
    get: (target, key, recv) => {
      // `then` must stay undefined, or awaiting a view would treat it as a promise.
      if (typeof key !== "string" || key in target || key === "then")
        return Reflect.get(target, key, recv);
      return fields(new Child(target.target, target.path.child(key)), Child);
    },
  });
}

/** A view class made from a holder and a path. @internal */
export type FieldCtor = new (target: NbtTargetSpec, path: NbtPath) => NbtView;

const NUMBERS: Partial<Record<StoreNumType, (value: number) => NbtInput>> = {
  byte: Byte,
  short: Short,
  long: Long,
  float: Float,
  double: Double,
};

/** A plain number written as the view's number type, so a float field stays a float. */
function typed<V extends NbtInput | NbtView | ViewSlice>(
  value: V,
  num: StoreNumType | undefined,
): V | NbtInput {
  const wrap = num && NUMBERS[num];
  return typeof value === "number" && wrap ? wrap(value) : value;
}

/** A copy source for `data modify`. */
export function source(
  value: NbtInput | NbtView | ViewSlice,
): Nbt | NbtRef | DataSourceSpec {
  if (value instanceof NbtView) return value.ref();
  if (value instanceof ViewSlice) return value.spec;
  return value instanceof NbtValue ? value : Nbt(value);
}

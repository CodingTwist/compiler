import { Storage } from "../../../values/storage";
import type { FunctionContext } from "../../context";
import type { NbtHolder } from "../../data";
import type { Detector } from "../../detect";
import type { DataSourceSpec, NbtTargetSpec } from "../../../commands/data_op";
import { Range } from "../../../ir/node";
import { NbtPath, NbtValue, Nbt, type NbtInput } from "../../../values/nbt";
import { NbtRef } from "../nbt_ref";
import { Score } from "../score";
import type { Selector } from "../selector";
import type { Pos } from "../../../values/pos";
import { emitInto } from "../item-slot";
import type { StoreNumType } from "../../../commands/execute";

/** What a view can be set to: a value, another view, or a score. */
export type ViewSource = NbtInput | NbtView | Score;

/**
 * One value in NBT (a storage, entity or block, at a path). Verbs emit into the ambient
 * context; checks are detectors for `ctx.if`.
 */
export class NbtView {
  constructor(
    readonly target: NbtTargetSpec,
    readonly path: NbtPath,
  ) {}

  /** The holder the view lives in, in `ctx`. */
  protected holder(ctx?: FunctionContext): NbtHolder {
    const c = emitInto(ctx, "NbtView");
    const { kind, locator } = this.target;
    if (kind === "storage") return c.storage(locator as Storage);
    if (kind === "entity") return c.entity(locator as Selector);
    return c.block(locator as Pos);
  }

  /** The field `key` of this compound. */
  child(key: string): NbtView {
    return new NbtView(this.target, this.path.child(key));
  }

  /** Element `i` of this list; negative counts from the end. */
  index(i: number): NbtView {
    return new NbtView(this.target, this.path.index(i));
  }

  /** Every element of this list. */
  all(): NbtView {
    return new NbtView(this.target, this.path.all());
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
    return (b) => void this.dataCheck(b, "if");
  }

  /** Holds when the path matches nothing. */
  missing(): Detector {
    return (b) => void this.dataCheck(b, "unless");
  }

  private dataCheck(b: Parameters<Detector>[0], mode: "if" | "unless"): void {
    const { kind, locator } = this.target;
    if (kind === "storage")
      void (mode === "if"
        ? b.ifStorageData(locator as Storage, this.path)
        : b.unlessStorageData(locator as Storage, this.path));
    else if (kind === "entity")
      void (mode === "if"
        ? b.ifEntityData(locator as Selector, this.path)
        : b.unlessEntityData(locator as Selector, this.path));
    else
      void (mode === "if"
        ? b.ifBlockData(locator as Pos, this.path)
        : b.unlessBlockData(locator as Pos, this.path));
  }

  /**
   * Sets the value. A score is stored in real units, as `type`: an int by default, or a double
   * for a scaled score.
   */
  set(value: ViewSource, type?: StoreNumType): this {
    if (value instanceof Score) {
      const t = type ?? (value.scale === 1 ? "int" : "double");
      this.storeInto(
        emitInto(undefined, "NbtView").execute(),
        t,
        1 / value.scale,
      ).run(() => void value.get());
      return this;
    }
    this.holder().set(this.path, source(value));
    return this;
  }

  /** Removes the value. */
  remove(): this {
    this.holder().remove(this.path);
    return this;
  }

  /** The value as a number, in a new local score; 0 if it's missing. */
  get(): Score {
    const c = emitInto(undefined, "NbtView");
    const n = c.let();
    c.execute()
      .storeResultScore(n)
      .run((b) => this.holder(b).get(this.path));
    return n;
  }

  /** Adds `n` to a number. */
  add(n: number): this {
    const t = this.get();
    t.add(n);
    return this.set(t);
  }

  /** Turns a number into its text, e.g. for a lore line that shouldn't show the number colour. */
  toText(): this {
    this.holder().set(this.path, this.ref().slice());
    return this;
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
  protected whenAtMost(score: Score, n: number, body: () => void): void {
    emitInto(undefined, "NbtView")
      .execute()
      .ifScoreMatches(score, Range.atMost(n))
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
    get: (t, key, recv) => {
      // `then` must stay undefined, or awaiting a view would treat it as a promise.
      if (typeof key !== "string" || key in t || key === "then")
        return Reflect.get(t, key, recv);
      return fields(new Child(t.target, t.path.child(key)), Child);
    },
  });
}

/** A view class made from a holder and a path. @internal */
export type FieldCtor = new (target: NbtTargetSpec, path: NbtPath) => NbtView;

/** A copy source for `data modify`. */
export function source(
  value: NbtInput | NbtView,
): Nbt | NbtRef | DataSourceSpec {
  if (value instanceof NbtView) return value.ref();
  return value instanceof NbtValue ? value : Nbt(value);
}

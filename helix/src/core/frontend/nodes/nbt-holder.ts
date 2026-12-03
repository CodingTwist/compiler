// `NbtHolder`: the NBT of a storage, entity or block, read and written with `data`.
import {
  DataOpNode,
  DataSourceSpec,
  ModifyAction,
  NbtTargetSpec,
} from "../../commands/data_op";
import type { ArgInput } from "../../values/value";
import { Nbt, NbtValue } from "../../values";
import { NbtPath } from "../../values/nbt/path";
import type { FunctionContext } from "../context";
import { NbtRef } from "./nbt_ref";
import { ItemListView } from "./data-view/items";
import { NbtView } from "./data-view/view";
import { RotationView, Vec3View } from "./data-view/vectors";
import { dataView, schemaView, type DataView } from "./data-view/types";
import type { NbtFactory } from "../../values/entity-nbt/define";
import type { FieldSpec } from "../../values/entity-nbt/fields";
import type { StoreNumType } from "../../commands/execute";
import { emitInto } from "./item-slot";
import { PosValue } from "../../values/pos";

const opt = (x: NbtPath | undefined): ArgInput | undefined =>
  x !== undefined ? x : undefined;

/** A copy/modify source: a literal value, or a reference to other NBT. */
export type DataSource = Nbt | NbtRef | DataSourceSpec;

export function toSource(source: DataSource): DataSourceSpec {
  if (source instanceof NbtRef)
    return { via: "from", target: source.target, path: source.path };
  if (typeof source === "object" && source !== null && "via" in source) return source;
  return { via: "value", value: source };
}

/**
 * A storage, entity or block. Each verb emits a `data` command into the function it came
 * from.
 */
export class NbtHolder {
  /** Without `ctx`, verbs emit into the ambient context. */
  constructor(
    private readonly asCaller: FunctionContext | undefined,
    private readonly target: NbtTargetSpec,
  ) {}

  /**
   * This NBT's fields, named by an entity or block-entity factory:
   *
   *   display.data.as(ItemDisplay).transformation.translation.index(1).set(-2);
   */
  as<F>(factory: NbtFactory<F, unknown>): DataView<F> {
    return schemaView<F>(
      this.target,
      NbtPath(""),
      factory.schema as unknown as Record<string, FieldSpec<never>>,
    );
  }

  /**
   * The fields of this NBT, typed by `T` but not checked against a schema. Prefer
   * {@link as} when an entity or block-entity factory describes it.
   */
  fields<T extends object>(): DataView<T> {
    return dataView<T>(this.target, NbtPath(""));
  }

  /** The whole NBT, as a copy source or macro arguments. */
  at(): NbtRef {
    return new NbtRef(this.target, undefined);
  }

  /**
   * A reference into this holder at `path`.
   * @internal
   */
  atPath(path: NbtPath): NbtRef {
    return new NbtRef(this.target, path);
  }

  /** The container's `Items` list. */
  items(): ItemListView {
    return new ItemListView(this.target, NbtPath("Items"));
  }

  /**
   * The value at `path`, stored as `num` when it's a number.
   * @internal
   */
  view(path: NbtPath, num?: StoreNumType): NbtView {
    return new NbtView(this.target, path, num);
  }

  /**
   * The 3-number list at `path` (like `Pos`), stored as `num`.
   * @internal
   */
  vec3(path: NbtPath, num: StoreNumType): Vec3View {
    return new Vec3View(this.target, path, num);
  }

  /**
   * The yaw/pitch pair at `path` (like `Rotation`), stored as floats.
   * @internal
   */
  rotation(path: NbtPath): RotationView {
    return new RotationView(this.target, path);
  }

  /**
   * `data get` - read a value (optionally scaled).
   * @internal
   */
  get(path?: NbtPath, scale?: number): void {
    emitInto(this.asCaller, "data").emit(
      new DataOpNode({
        op: "get",
        target: this.target,
        path: opt(path),
        scale,
      }),
    );
  }

  /**
   * `data remove` - delete the value at a path.
   * @internal
   */
  remove(path: NbtPath): void {
    emitInto(this.asCaller, "data").emit(
      new DataOpNode({
        op: "remove",
        target: this.target,
        path: path,
      }),
    );
  }

  /** `data merge` - merge a compound, or other NBT (a view or ref), into the whole holder. */
  mergeAll(value: Nbt | NbtRef | NbtView): void {
    if (!(value instanceof NbtValue)) {
      // `{}` is the root compound: the only path `data modify` can merge other NBT into.
      this.modify("merge", NbtPath("{}"), value instanceof NbtView ? value.ref() : value);
      return;
    }
    emitInto(this.asCaller, "data").emit(
      new DataOpNode({
        op: "mergeAll",
        target: this.target,
        value: value,
      }),
    );
  }

  /**
   * `data modify ... set`
   * @internal
   */
  set(path: NbtPath, source: DataSource): void {
    this.modify("set", path, source);
  }
  /**
   * `data modify ... merge`
   * @internal
   */
  merge(path: NbtPath, source: DataSource): void {
    this.modify("merge", path, source);
  }
  /**
   * `data modify ... append`
   * @internal
   */
  append(path: NbtPath, source: DataSource): void {
    this.modify("append", path, source);
  }
  /**
   * `data modify ... prepend`
   * @internal
   */
  prepend(path: NbtPath, source: DataSource): void {
    this.modify("prepend", path, source);
  }
  /**
   * `data modify ... insert <index>`
   * @internal
   */
  insert(index: number, path: NbtPath, source: DataSource): void {
    this.modify("insert", path, source, index);
  }

  private modify(
    action: ModifyAction,
    path: NbtPath,
    source: DataSource,
    index?: number,
  ): void {
    emitInto(this.asCaller, "data").emit(
      new DataOpNode({
        op: "modify",
        action,
        index,
        target: this.target,
        path: path,
        source: toSource(source),
      }),
    );
  }
}

declare module "../../values/pos" {
  interface PosValue {
    /** The block entity's NBT here, read and written with `data`. */
    readonly data: NbtHolder;
  }
}

Object.defineProperty(PosValue.prototype, "data", {
  get(this: PosValue) {
    return new NbtHolder(undefined, { kind: "block", locator: this });
  },
});

// `NbtHolder`: the NBT of a storage, entity or block, read and written with `data`.
import {
  DataOpNode,
  DataSourceSpec,
  ModifyAction,
  NbtTargetSpec,
} from "../../commands/data_op";
import type { ArgInput } from "../../values/value";
import { Nbt, NbtPath } from "../../values";
import type { FunctionContext } from "../context";
import { NbtRef } from "./nbt_ref";
import { ItemListView } from "./data-view/items";
import { NbtView } from "./data-view/view";
import { RotationView, Vec3View } from "./data-view/vectors";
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

  /** A reference into this holder, for use as a copy source. */
  at(path?: NbtPath): NbtRef {
    return new NbtRef(this.target, opt(path));
  }

  /** The item list at `path` (default `Items`), e.g. a container's contents. */
  items(path: NbtPath = NbtPath("Items")): ItemListView {
    return new ItemListView(this.target, path);
  }

  /** The value at `path`, stored as `num` when it's a number. */
  view(path: NbtPath, num?: StoreNumType): NbtView {
    return new NbtView(this.target, path, num);
  }

  /** The 3-number list at `path` (like `Pos`), stored as `num`. */
  vec3(path: NbtPath, num: StoreNumType): Vec3View {
    return new Vec3View(this.target, path, num);
  }

  /** The yaw/pitch pair at `path` (like `Rotation`), stored as floats. */
  rotation(path: NbtPath): RotationView {
    return new RotationView(this.target, path);
  }

  /** `data get` - read a value (optionally scaled). */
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

  /** `data remove` - delete the value at a path. */
  remove(path: NbtPath): void {
    emitInto(this.asCaller, "data").emit(
      new DataOpNode({
        op: "remove",
        target: this.target,
        path: path,
      }),
    );
  }

  /** `data merge` - merge a compound into the whole holder. */
  mergeAll(value: Nbt): void {
    emitInto(this.asCaller, "data").emit(
      new DataOpNode({
        op: "mergeAll",
        target: this.target,
        value: value,
      }),
    );
  }

  /** `data modify ... set` */
  set(path: NbtPath, source: DataSource): void {
    this.modify("set", path, source);
  }
  /** `data modify ... merge` */
  merge(path: NbtPath, source: DataSource): void {
    this.modify("merge", path, source);
  }
  /** `data modify ... append` */
  append(path: NbtPath, source: DataSource): void {
    this.modify("append", path, source);
  }
  /** `data modify ... prepend` */
  prepend(path: NbtPath, source: DataSource): void {
    this.modify("prepend", path, source);
  }
  /** `data modify ... insert <index>` */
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

import { Storage } from "../../../values/storage";
import type { NbtTargetSpec } from "../../../commands/data_op";
import { NbtNum } from "../../../values/nbt";
import { NbtPath } from "../../../values/nbt/path";
import { ItemListView, type StoredStack } from "./items";
import type { ListView } from "./list";
import { fields, type NbtView } from "./view";
import type { SlottedItems } from "../../../values/block-entity-nbt/fields";
import {
  nestedSchema,
  numOf,
  type FieldSpec,
} from "../../../values/entity-nbt/fields";

/**
 * The view a field of type `V` gets: an item list, a typed list, a compound with typed fields,
 * or a plain value.
 *
 * A compound field named like a view method (`set`, `get`, ...) is left off its fields; reach it
 * with `.child(name)`.
 */
export type FieldView<V> = V extends readonly StoredStack[] | SlottedItems
  ? ItemListView
  : V extends readonly (infer E)[]
    ? ListView<NonNullable<E>>
    : V extends NbtNum
      ? NbtView
      : V extends object
        ? NbtView & Omit<DataView<V>, keyof NbtView>
        : NbtView;

/** Typed views over each field of `T`, so a wrong key fails to compile. */
export type DataView<T> = {
  readonly [K in keyof T & string]-?: FieldView<NonNullable<T[K]>>;
};

/**
 * Views over the fields of the compound at `root`. Each top-level key read is added to `touched`.
 * @internal
 */
export function dataView<T>(
  target: NbtTargetSpec,
  root: NbtPath,
  touched?: Set<string>,
): DataView<T> {
  return new Proxy({} as DataView<T>, {
    get: (_, key) => {
      if (typeof key !== "string") return undefined;
      touched?.add(key);
      // One class for every field: the type decides which of its methods a field shows.
      return fields(new ItemListView(target, root.child(key)));
    },
  });
}

/**
 * Views over a compound whose fields a schema names, so each key renders as its NBT key on the
 * target version.
 * @internal
 */
export function schemaView<T>(
  target: NbtTargetSpec,
  root: NbtPath,
  schema: Record<string, FieldSpec<never>>,
): DataView<T> {
  return new Proxy({} as DataView<T>, {
    get: (_, key) => {
      if (typeof key !== "string" || key === "then") return undefined;
      const spec = schema[key];
      if (!spec) throw new Error(`No NBT field "${key}" in this schema`);
      return fieldView(target, root.childField(spec), spec);
    },
  });
}

/** One schema field's view: a typed compound when it nests a schema, else a plain field. */
function fieldView(
  target: NbtTargetSpec,
  path: NbtPath,
  spec: FieldSpec<never>,
): unknown {
  const inner = nestedSchema(spec);
  if (!inner) return fields(new ItemListView(target, path, numOf(spec)));
  // A nested compound is a view itself (`set`, `exists`) with its schema's fields on top.
  const view = new ItemListView(target, path);
  const children = schemaView<Record<string, unknown>>(target, path, inner);
  return new Proxy(view, {
    get: (self, key, recv) =>
      typeof key !== "string" || key in self || key === "then"
        ? Reflect.get(self, key, recv)
        : (children as Record<string, unknown>)[key],
  });
}

/**
 * Command storage `id`, its fields typed by `T`.
 *
 *   const game = StorageData<{ round: number; boss: { hp: number } }>(dp.storage("game"));
 *   game.boss.hp.set(count);
 */
export const StorageData = <T extends object>(id: Storage): DataView<T> =>
  dataView<T>({ kind: "storage", locator: id }, NbtPath(""));

import { Storage } from "../../../values/storage";
import type { NbtTargetSpec } from "../../../commands/data_op";
import { NbtNum, NbtPath } from "../../../values/nbt";
import { ItemListView, type StoredStack } from "./items";
import type { ListView } from "./list";
import { fields, type NbtView } from "./view";

/**
 * The view a field of type `V` gets: an item list, a typed list, a compound with typed fields,
 * or a plain value.
 *
 * A compound field named like a view method (`set`, `get`, ...) is left off its fields; reach it
 * with `.child(name)`.
 */
export type FieldView<V> = V extends readonly StoredStack[]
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
 * Command storage `id`, its fields typed by `T`.
 *
 *   const game = StorageData<{ round: number; boss: { hp: number } }>(dp.storage("game"));
 *   game.boss.hp.set(count);
 */
export const StorageData = <T extends object>(id: Storage): DataView<T> =>
  dataView<T>({ kind: "storage", locator: id }, NbtPath(""));

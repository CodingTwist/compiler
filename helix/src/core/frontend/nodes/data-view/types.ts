import { Storage } from "../../../values/storage";
import type { NbtTargetSpec } from "../../../commands/data_op";
import { NbtPath } from "../../../values/nbt";
import { ItemListView, type StoredStack } from "./items";
import type { NbtView } from "./view";

/** The view a field of type `V` gets: an item list for `StoredStack[]`, otherwise a plain value. */
export type FieldView<V> = V extends readonly StoredStack[] ? ItemListView : NbtView;

/** Typed views over each field of `T`, so a wrong key fails to compile. */
export type DataView<T> = { readonly [K in keyof T & string]-?: FieldView<NonNullable<T[K]>> };

/**
 * Views over the fields of the compound at `root`. Each key read is added to `touched`.
 * @internal
 */
export function dataView<T>(target: NbtTargetSpec, root: NbtPath, touched?: Set<string>): DataView<T> {
  return new Proxy({} as DataView<T>, {
    get: (_, key) => {
      if (typeof key !== "string") return undefined;
      touched?.add(key);
      // One class for every field: the type decides which of its methods a field shows.
      return new ItemListView(target, root.child(key));
    },
  });
}

/**
 * Command storage `id`, its fields typed by `T`.
 *
 *   const tip = StorageData<{ mode: string; fire: number }>(dp.storage("tip"));
 *   tip.fire.set(count);
 */
export const StorageData = <T extends object>(id: Storage): DataView<T> => dataView<T>({ kind: "storage", locator: id }, NbtPath(""));

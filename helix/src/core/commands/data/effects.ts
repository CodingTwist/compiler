// What a `data` command reads and writes, for output passes such as execute grouping.
import { nbtKeys } from "../../ir/lower/nbt/values";
import {
  Effect,
  entityMergeEffect,
  entityWriteEffect,
  onlySelf,
} from "../../ir/line-info";
import type { VersionProfile } from "../../../versions/profile";
import type { DataArgs } from "./args";

/** Whether a `data` command only reads and writes `@s`. */
export function dataLocal(args: DataArgs): boolean {
  switch (args.sub) {
    case "getEntity":
    case "removeEntity":
    case "mergeEntity":
      return onlySelf([args.target]);
    case "modifyEntitySetFromEntity":
      return onlySelf([args.target, args.source]);
    default:
      return false;
  }
}

/** What a `data` command does to entities. */
export function dataEffect(args: DataArgs, version: VersionProfile): Effect {
  switch (args.sub) {
    case "getBlock":
    case "getEntity":
    case "getStorage":
    case "removeStorage":
    case "mergeStorage":
    case "modifyStorageMergeFromEntity":
      return Effect.NONE;
    case "removeBlock":
    case "removeEntity":
    case "mergeBlock":
    case "modifyBlockSetFromEntity":
    case "modifyBlockSetValue":
      return Effect.EDITS;
    case "modifyEntitySetFromEntity":
    case "modifyEntitySetFromBlock":
      return entityWriteEffect(args.targetPath);
    case "mergeEntity":
      return entityMergeEffect(nbtKeys(args.value, version));
    default:
      return Effect.MOVES;
  }
}

// The empty sound, which 26.4 replaced with "leave the sound out".
import type { VersionProfile } from "../../../versions/profile";
import { ResourceId } from "../../values/resource";

const EMPTY = "minecraft:intentionally_empty";

/** Whether `x` is the empty sound on a version without it, so its field must be left out. */
export function dropsSound(x: unknown, version: VersionProfile): boolean {
  const id =
    x instanceof ResourceId
      ? x.render()
      : typeof x === "string"
        ? x.replace(/^(?!.*:)/, "minecraft:")
        : undefined;
  return id === EMPTY && !version.registries.sounds.has(EMPTY);
}

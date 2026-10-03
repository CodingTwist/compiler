// Version gates for the schemas' `since`/`until`/`was` versions.
import type { VersionProfile } from "../../../versions/profile";
import { DV } from "../../values/entity-versions.generated";
import type { McVersion } from "../../values/entity-nbt";

/**
 * Whether `version` is `at` or newer, counting `at`'s pre-releases.
 * Unreleased versions have a placeholder dataVersion in DV, so pre-releases match by id.
 */
export const atLeast = (version: VersionProfile, at: McVersion): boolean =>
  // ponytail: early snapshots of `at` match too; gate by dataVersion once one needs the old format
  version.dataVersion >= DV[at] || version.id.startsWith(`${at}-`);

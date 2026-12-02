import fs from "fs";
import { VersionProfile } from "./profile";
import { profileFromRaw, RawProfile } from "./raw-profile";

/**
 * Loads a VersionProfile from `@helix-mc/data/versions/<file>`. Node-only; browsers use `profileFromRaw`.
 */
export function loadProfile(file: string): VersionProfile {
  const full = require.resolve(`@helix-mc/data/versions/${file}`);
  return profileFromRaw(
    JSON.parse(fs.readFileSync(full, "utf-8")) as RawProfile,
  );
}

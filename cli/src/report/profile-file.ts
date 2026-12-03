// Finds the profile dump the helix-profiler mod wrote. Node-only.
import fs from "fs";
import path from "path";
import type { ProfileDump } from "@helix-mc/helix";

/** Folder, under the world root, the mod's `/helixprof stop` writes into. */
export const PROFILE_DIR = "helix-profile";

/** Every `profile-<ms>.json` path in `worldDir`, newest first. */
export function listProfiles(worldDir: string): string[] {
  const dir = path.join(worldDir, PROFILE_DIR);
  if (!fs.existsSync(dir)) return [];
  const stamp = (file: string) =>
    Number(/^profile-(\d+)\.json$/.exec(file)?.[1] ?? -1);
  return fs
    .readdirSync(dir)
    .filter((file) => stamp(file) >= 0)
    .sort((left, right) => stamp(right) - stamp(left))
    .map((file) => path.join(dir, file));
}

/** The newest `profile-<ms>.json` for `worldDir`, or `undefined` if none. */
export function latestProfile(
  worldDir: string,
): { file: string; dump: ProfileDump } | undefined {
  const file = listProfiles(worldDir)[0];
  if (!file) return undefined;
  return {
    file,
    dump: JSON.parse(fs.readFileSync(file, "utf8")) as ProfileDump,
  };
}

/** When the mod wrote `file`, read from its `profile-<ms>.json` name, e.g. `Sun 18 Oct 06:55:24 (3 min ago)`. */
export function dumpTime(file: string, now = Date.now()): string {
  const ms = Number(/profile-(\d+)\.json$/.exec(file)?.[1]);
  if (!ms) return path.basename(file);
  const at = new Date(ms)
    .toLocaleString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
    .replace(",", "");
  const mins = Math.round((now - ms) / 60_000);
  const ago =
    mins < 1
      ? "just now"
      : mins < 60
        ? `${mins} min ago`
        : mins < 1440
          ? `${Math.round(mins / 60)} h ago`
          : `${Math.round(mins / 1440)} d ago`;
  return `${at} (${ago})`;
}

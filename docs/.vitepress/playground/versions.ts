// Versions the playground offers. Bump LATEST when helix gains a newer stable profile.

/** Version identifier (as written in code) -> data file under public/versions/, oldest first. */
export const VERSION_FILES = {
  v1_20_1: "1_20_1.json",
  v1_20_4: "1_20_4.json",
  v1_21_4: "1_21_4.json",
  v26_2: "26_2.json",
  v26_3: "26_3.json",
} as const;

export type VersionId = keyof typeof VERSION_FILES;

/** Newest stable version; the starter code and new playgrounds target it. */
export const LATEST: VersionId = "v26_3";

export const VERSIONS = Object.keys(VERSION_FILES) as VersionId[];

/** `v26_3` -> `26.3`. */
export const versionLabel = (v: string) => v.slice(1).replace(/_/g, ".");
